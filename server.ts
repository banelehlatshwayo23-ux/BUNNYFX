import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import {
  evaluateSlotValidations,
  normalizeInstrumentSymbol,
  REQUIRED_TIMEFRAMES,
  runDeterministicChartPrecheck,
} from './src/lib/instrumentValidation.ts';
import { getVerifiedConversionRate } from './src/lib/fxRates.ts';
import {
  calculatePositionSize,
  getInstrumentSpecification,
  inferMarketCategory,
} from './src/lib/riskEngine.ts';
import type {
  AccountCurrency,
  AnalyzeChartsResponse,
  ChartSlotValidation,
  ChartValidationResponse,
  MarketCategory,
  OrderType,
  TimeframeKey,
} from './src/types/trading.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Ephemeral HMAC key fallback for short-lived validation tokens when no env secret is supplied
const VALIDATION_HMAC_SECRET =
  process.env.VALIDATION_TOKEN_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

// Load Firebase projectId from firebase-applet-config.json for ID token verification (requires no IAM)
let firebaseProjectId = '';
try {
  const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (raw.projectId && raw.projectId !== 'remixed-project-id') {
      firebaseProjectId = raw.projectId;
    }
  }
} catch (err) {
  console.warn('Could not read firebase-applet-config.json:', err);
}

const adminApp = firebaseProjectId
  ? getApps().length
    ? getApp()
    : initializeApp({ projectId: firebaseProjectId })
  : null;

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthenticatedRequest extends Request {
  uid?: string;
}

async function requireFirebaseAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!adminApp) {
    res.status(503).json({ error: 'Authentication service is not configured on the server.' });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in required before running chart validation or analysis.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Missing authentication token.' });
    return;
  }
  try {
    const decoded = await getAdminAuth(adminApp).verifyIdToken(token);
    req.uid = decoded.uid;
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
  }
}

function computeChartSetHash(
  charts: Record<TimeframeKey, { mimeType: string; base64Data: string }>
): string {
  const hash = crypto.createHash('sha256');
  for (const tf of REQUIRED_TIMEFRAMES) {
    hash.update(tf);
    hash.update(':');
    hash.update(charts[tf].mimeType);
    hash.update(':');
    hash.update(charts[tf].base64Data);
    hash.update('|');
  }
  return hash.digest('hex');
}

function signValidationToken(uid: string, instrument: string, chartHash: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      instrument,
      chartHash,
      exp: Date.now() + 15 * 60 * 1000, // 15 minutes
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', VALIDATION_HMAC_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyValidationToken(
  token: string,
  expectedUid: string,
  expectedInstrument: string,
  expectedChartHash: string
): { valid: boolean; reason?: string } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, reason: 'Malformed validation token.' };
  const [payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', VALIDATION_HMAC_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, reason: 'Invalid validation signature.' };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid: string;
      instrument: string;
      chartHash: string;
      exp: number;
    };
    if (parsed.uid !== expectedUid) return { valid: false, reason: 'Validation token belongs to a different user.' };
    if (parsed.instrument !== expectedInstrument) {
      return { valid: false, reason: `Validation token was issued for ${parsed.instrument}, not ${expectedInstrument}.` };
    }
    if (parsed.chartHash !== expectedChartHash) {
      return { valid: false, reason: 'Screenshots changed after validation. Re-validate before analyzing.' };
    }
    if (Date.now() > parsed.exp) {
      return { valid: false, reason: 'Validation expired. Please re-validate your screenshots.' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'Corrupted validation token.' };
  }
}

const VALIDATION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    slots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          timeframe: { type: Type.STRING, enum: ['4H', '1H', '15M', '5M'] },
          detectedInstrument: {
            type: Type.STRING,
            description: 'Exact ticker/symbol read from the chart (e.g. XAUUSD, EURUSD, NAS100, US100), or UNCERTAIN if illegible/absent.',
          },
          instrumentMatch: {
            type: Type.STRING,
            enum: ['MATCH', 'MISMATCH', 'UNCERTAIN'],
          },
          detectedTimeframe: {
            type: Type.STRING,
            description: 'Exact timeframe label read from the chart (e.g. 4H, 1H, 15m, 5m, H4, M15), or UNCERTAIN if illegible/absent.',
          },
          timeframeMatch: {
            type: Type.STRING,
            enum: ['MATCH', 'MISMATCH', 'UNCERTAIN'],
          },
          labelsReadable: {
            type: Type.BOOLEAN,
            description: 'True if ticker and timeframe labels on the chart are reasonably readable.',
          },
          priceAndStructureVisible: {
            type: Type.BOOLEAN,
            description: 'True if candles/price bars and numeric price scale are clearly visible and usable for analysis.',
          },
          approxPrice: {
            type: Type.NUMBER,
            description: 'Current or latest visible price on the right-hand price axis (0 if unreadable).',
          },
          visibleTimestamp: {
            type: Type.STRING,
            description: 'Latest visible date/time on the horizontal axis or header, or UNREADABLE.',
          },
          recencyStatus: {
            type: Type.STRING,
            enum: ['RECENT', 'STALE', 'UNCERTAIN'],
            description: 'RECENT if chart shows current/active candles or aligned dates with the other charts; STALE if clearly old historical archive or mismatched date across charts; UNCERTAIN if time axis is cut off.',
          },
          suitableForCombinedAnalysis: {
            type: Type.BOOLEAN,
            description: 'True only if this image is a clear trading chart suitable for combined multi-timeframe SMC analysis.',
          },
          issueReason: {
            type: Type.STRING,
            description: 'Specific issue if MISMATCH, UNCERTAIN, unreadable, or unsuitable. Empty string if clean.',
          },
        },
        required: [
          'timeframe',
          'detectedInstrument',
          'instrumentMatch',
          'detectedTimeframe',
          'timeframeMatch',
          'labelsReadable',
          'priceAndStructureVisible',
          'approxPrice',
          'visibleTimestamp',
          'recencyStatus',
          'suitableForCombinedAnalysis',
          'issueReason',
        ],
      },
    },
  },
  required: ['slots'],
};

const VALIDATION_SYSTEM_INSTRUCTION = `You are the strict Gate 1 Chart Validator for BUNNY FX.
Your ONLY job is to inspect the 4 uploaded screenshots (assigned to 4H, 1H, 15M, and 5M) against the user's selected instrument BEFORE any trading analysis runs.

CRITICAL RULES:
1. Never guess silently. If the ticker/instrument label is cropped out, blurry, or ambiguous, set instrumentMatch = "UNCERTAIN" and detectedInstrument = "UNCERTAIN".
2. If the screenshot clearly belongs to a DIFFERENT instrument than the selected instrument (for example, selected XAUUSD but chart shows EURUSD or US30/NAS100), set instrumentMatch = "MISMATCH" and state the detected instrument.
   Note: XAUUSD / GOLD / XAU/USD are equivalent. NAS100 / US100 / USTEC / NDX are equivalent.
3. Verify each slot's timeframe:
   - Slot 4H must be a 4-hour chart (4H / H4 / 240).
   - Slot 1H must be a 1-hour chart (1H / H1 / 60).
   - Slot 15M must be a 15-minute chart (15m / M15 / 15).
   - Slot 5M must be a 5-minute chart (5m / M5 / 5).
   If a slot contains a different timeframe (e.g., 1D or 15M in the 1H slot), set timeframeMatch = "MISMATCH". If the timeframe label is cropped or illegible, set timeframeMatch = "UNCERTAIN".
4. Verify price axis numbers and candlestick structure are sufficiently visible (priceAndStructureVisible). If it is not a trading chart, is blank, or price scale is missing, set priceAndStructureVisible = false and suitableForCombinedAnalysis = false.
5. Check visible dates/timestamps across the 4 screenshots (visibleTimestamp & recencyStatus). If one chart is from a noticeably different month/year compared to the other screenshots or looks archived/stale, set recencyStatus = "STALE". If the time axis is unreadable, set recencyStatus = "UNCERTAIN".
6. Return exactly 4 items in slots, one for each of 4H, 1H, 15M, 5M.`;

const ANALYSIS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    instrument: {
      type: Type.STRING,
      description: 'Normalized trading symbol locked for this analysis.',
    },
    marketCategory: {
      type: Type.STRING,
      enum: ['XAUUSD', 'FOREX', 'NAS100'],
      description: 'Market category classification.',
    },
    overallBias: {
      type: Type.STRING,
      enum: ['BULLISH', 'BEARISH', 'NEUTRAL', 'CONFLICTING'],
    },
    consistencyStatus: {
      type: Type.STRING,
      enum: ['VALID', 'WARNING', 'MISMATCH'],
    },
    consistencyNotes: {
      type: Type.STRING,
      description: 'Explanation of cross-timeframe alignment across 4H, 1H, 15M, and 5M.',
    },
    currentPrice: {
      type: Type.NUMBER,
      description: 'Visible current/last market price extracted from the 5M/15M chart.',
    },
    noTradeReason: {
      type: Type.STRING,
      description: 'If fewer than 2 opportunities (or 0) are returned, explain clearly why no high-probability setup exists or why a second slot was not filled.',
    },
    executiveSummary: {
      type: Type.STRING,
      description: 'Concise institutional Smart Money Concepts synthesis across 4H, 1H, 15M, and 5M.',
    },
    timeframeReports: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          timeframe: { type: Type.STRING, enum: ['4H', '1H', '15M', '5M'] },
          detectedInstrument: { type: Type.STRING },
          detectedTimeframe: { type: Type.STRING },
          timeframeMatchesSlot: { type: Type.BOOLEAN },
          structure: { type: Type.STRING, description: 'Market structure state e.g. Bullish BOS above 2642.50, CHoCH, Range.' },
          bias: { type: Type.STRING, enum: ['BULLISH', 'BEARISH', 'NEUTRAL'] },
          keyLevels: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          smcObservations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          summary: { type: Type.STRING },
        },
        required: [
          'timeframe',
          'detectedInstrument',
          'detectedTimeframe',
          'timeframeMatchesSlot',
          'structure',
          'bias',
          'keyLevels',
          'smcObservations',
          'summary',
        ],
      },
    },
    opportunities: {
      type: Type.ARRAY,
      description: 'AT MOST 2 ranked conditional trade setups for the locked instrument. NEVER fabricate setups to fill 2 slots.',
      items: {
        type: Type.OBJECT,
        properties: {
          rank: { type: Type.INTEGER },
          instrument: { type: Type.STRING },
          marketCategory: { type: Type.STRING, enum: ['XAUUSD', 'FOREX', 'NAS100'] },
          orderType: { type: Type.STRING, enum: ['BUY STOP', 'SELL STOP', 'BUY LIMIT', 'SELL LIMIT'] },
          entryPrice: { type: Type.NUMBER },
          stopLoss: { type: Type.NUMBER },
          tp1: { type: Type.NUMBER },
          tp2: { type: Type.NUMBER },
          tp3: { type: Type.NUMBER },
          riskToReward: { type: Type.NUMBER },
          setupQuality: { type: Type.STRING, enum: ['A+', 'A', 'B'] },
          conditionalTrigger: { type: Type.STRING },
          invalidationCriteria: { type: Type.STRING },
          smcFactors: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'rank',
          'instrument',
          'marketCategory',
          'orderType',
          'entryPrice',
          'stopLoss',
          'tp1',
          'tp2',
          'tp3',
          'riskToReward',
          'setupQuality',
          'conditionalTrigger',
          'invalidationCriteria',
          'smcFactors',
        ],
      },
    },
  },
  required: [
    'instrument',
    'marketCategory',
    'overallBias',
    'consistencyStatus',
    'consistencyNotes',
    'currentPrice',
    'executiveSummary',
    'timeframeReports',
    'opportunities',
  ],
};

const BUNNY_SYSTEM_INSTRUCTION = `You are the Bunny Intelligence Engine for BUNNY FX, an institutional Smart Money Concepts (SMC) multi-timeframe chart analysis engine.

All four screenshots (4H, 1H, 15M, 5M) have already been locked and validated to ONE single selected instrument. Never mix instruments.

TIMEFRAME ROLES:
- 4H: Overall market direction (macro bias, external liquidity, major supply/demand, macro BOS/CHoCH).
- 1H: Market structure (intermediate structural shifts, Order Blocks, Fair Value Gaps, BSL/SSL pools).
- 15M: Setup identification (execution POI, inducement sweeps, refined OB/FVG).
- 5M: Entry precision (micro-structure shift, entry trigger zone, precise stop-loss anchor).

TRADE OPPORTUNITIES & STRICT NON-FABRICATION MANDATE:
- Supported order types ONLY: "BUY STOP", "SELL STOP", "BUY LIMIT", "SELL LIMIT".
- Rank at most the TOP TWO strongest opportunities (rank 1 and optionally rank 2).
- CRITICAL RULE: NEVER manufacture or force trades to fill two positions. If only 1 quality setup exists, return 1 opportunity and explain in noTradeReason why no second setup meets criteria. If structure is choppy, conflicted, or extended away from valid POIs, return opportunities = [] and explain clearly in noTradeReason.
- Strict price geometry:
  * BUY LIMIT / BUY STOP: stopLoss < entryPrice < tp1 < tp2 < tp3
  * SELL LIMIT / SELL STOP: tp3 < tp2 < tp1 < entryPrice < stopLoss
- All prices MUST be grounded in the visible price scales of the uploaded charts.`;

function isValidGeometry(orderType: OrderType, entry: number, sl: number, tp1: number, tp2: number, tp3: number): boolean {
  if ([entry, sl, tp1, tp2, tp3].some((v) => !Number.isFinite(v) || v <= 0)) return false;
  if (orderType === 'BUY LIMIT' || orderType === 'BUY STOP') {
    return sl < entry && entry < tp1 && tp1 <= tp2 && tp2 <= tp3;
  }
  return tp3 <= tp2 && tp2 <= tp1 && tp1 < entry && entry < sl;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'BUNNY FX API' });
  });

  app.get('/api/integrations', async (_req: Request, res: Response) => {
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
    );
    const fxProbe = await getVerifiedConversionRate('USD', 'ZAR');
    res.json({
      geminiVision: {
        configured: geminiConfigured,
        label: 'Gemini Vision AI (4-Timeframe Chart Analysis)',
        status: geminiConfigured ? 'Connected (Server-Side)' : 'Missing GEMINI_API_KEY Secret',
      },
      firebase: {
        configured: Boolean(firebaseProjectId),
        label: 'Firebase Auth & Firestore Persistence',
        status: firebaseProjectId ? 'Connected' : 'Not Provisioned',
      },
      fxConversion: {
        configured: fxProbe.available,
        label: 'Verified FX Conversion Feed (USD/ZAR & Account Currencies)',
        status: fxProbe.available
          ? `Connected (${fxProbe.pair} = ${fxProbe.rate} · ${fxProbe.source})`
          : fxProbe.error || 'FX Conversion Feed Unavailable',
      },
      liveMarketFeed: {
        configured: false,
        label: 'Live Market Data Feed (Quotes & WebSocket Ticks)',
        status: 'Not Connected — Requires External Market Data Provider Credentials',
      },
      brokerExecution: {
        configured: false,
        label: 'Broker Order Execution (RCG Markets MT5 / FIX)',
        status: 'Not Connected — Manual Broker Execution Mode (Specs Verified)',
      },
    });
  });

  app.get('/api/fx-rate', async (req: Request, res: Response) => {
    const base = String(req.query.base || 'USD').trim().toUpperCase().slice(0, 6);
    const quote = String(req.query.quote || 'ZAR').trim().toUpperCase().slice(0, 6);
    const allowed = new Set(['USD', 'EUR', 'GBP', 'ZAR', 'JPY', 'CAD', 'CHF', 'AUD', 'NZD']);
    if (!allowed.has(base) || !allowed.has(quote)) {
      res.status(400).json({ error: 'Unsupported currency code requested for FX lookup.' });
      return;
    }
    const rate = await getVerifiedConversionRate(base, quote);
    res.status(rate.available ? 200 : 503).json(rate);
  });

  app.post('/api/risk/calculate', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as {
        instrument?: string;
        accountBalance?: number;
        accountCurrency?: AccountCurrency;
        riskPercent?: number;
        entryPrice?: number;
        stopLoss?: number;
        tp1?: number;
        tp2?: number;
        tp3?: number;
        contractSize?: number;
        minLotSize?: number;
        maxLotSize?: number;
        lotStep?: number;
      };

      const canonicalInstrument = normalizeInstrumentSymbol(body?.instrument || 'XAUUSD');
      if (!canonicalInstrument) {
        res.status(400).json({ error: 'Unsupported trading instrument for risk calculation.' });
        return;
      }

      const allowedCurrencies = new Set<AccountCurrency>(['USD', 'EUR', 'GBP', 'ZAR', 'JPY']);
      const accountCurrency: AccountCurrency =
        body?.accountCurrency && allowedCurrencies.has(body.accountCurrency) ? body.accountCurrency : 'ZAR';

      const defaultSpec = getInstrumentSpecification(canonicalInstrument);
      const contractSize =
        Number(body?.contractSize) > 0 ? Number(body.contractSize) : defaultSpec.contractSize;
      const minLotSize =
        Number(body?.minLotSize) > 0 ? Number(body.minLotSize) : defaultSpec.minVolume;
      const maxLotSize =
        Number(body?.maxLotSize) >= minLotSize ? Number(body.maxLotSize) : defaultSpec.maxVolume;
      const lotStep =
        Number(body?.lotStep) > 0 ? Number(body.lotStep) : defaultSpec.volumeStep;

      const [fxConversion, usdToAccountFx] = await Promise.all([
        getVerifiedConversionRate(defaultSpec.profitCurrency, accountCurrency),
        defaultSpec.profitCurrency === 'USD'
          ? Promise.resolve(null)
          : getVerifiedConversionRate('USD', accountCurrency),
      ]);

      const result = calculatePositionSize({
        instrument: canonicalInstrument,
        marketCategory: defaultSpec.category,
        accountBalance: Number(body?.accountBalance),
        accountCurrency,
        riskPercent: Number(body?.riskPercent),
        entryPrice: Number(body?.entryPrice),
        stopLoss: Number(body?.stopLoss),
        tp1: body?.tp1 ? Number(body.tp1) : undefined,
        tp2: body?.tp2 ? Number(body.tp2) : undefined,
        tp3: body?.tp3 ? Number(body.tp3) : undefined,
        contractSize,
        minLotSize,
        maxLotSize,
        lotStep,
        profitCurrency: defaultSpec.profitCurrency,
        marginCurrency: defaultSpec.marginCurrency,
        fxConversion,
        usdToAccountFx: defaultSpec.profitCurrency === 'USD' ? fxConversion : usdToAccountFx,
      });

      res.json(result);
    } catch (error) {
      console.error('Risk calculation error:', error);
      res.status(500).json({ error: 'Server risk calculation failed.' });
    }
  });

  // GATE 1: Mandatory Single-Instrument & 4-Timeframe Validation Endpoint
  app.post('/api/validate-charts', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body as {
        selectedInstrument?: string;
        charts?: Partial<Record<TimeframeKey, { mimeType: string; base64Data: string; fileName?: string }>>;
        confirmedUncertainSlots?: Partial<Record<TimeframeKey, boolean>>;
      };

      const precheck = runDeterministicChartPrecheck(body?.selectedInstrument, body?.charts);
      if (!precheck.ok || !precheck.canonicalInstrument) {
        const canonical = precheck.canonicalInstrument || String(body?.selectedInstrument || 'UNKNOWN');
        const slotResults: ChartSlotValidation[] = REQUIRED_TIMEFRAMES.map((tf) => {
          const tfErr = precheck.errors.find((e) => e.timeframe === tf);
          return {
            timeframe: tf,
            detectedInstrument: 'UNCHECKED',
            instrumentMatch: tfErr ? 'MISMATCH' : 'UNCERTAIN',
            detectedTimeframe: 'UNCHECKED',
            timeframeMatch: tfErr ? 'MISMATCH' : 'UNCERTAIN',
            labelsReadable: false,
            priceAndStructureVisible: false,
            visibleTimestamp: 'UNCHECKED',
            recencyStatus: 'UNCERTAIN',
            suitableForCombinedAnalysis: false,
            actionRequired: tfErr ? 'REPLACE' : 'CONFIRM_UNCERTAIN',
            issueReason: tfErr?.message || precheck.errors[0]?.message || 'Precheck failed.',
          };
        });
        const responsePayload: ChartValidationResponse = {
          status: 'REJECTED',
          selectedInstrument: canonical,
          marketCategory: inferMarketCategory(canonical),
          overallMessage: precheck.errors.map((e) => e.message).join(' '),
          slots: slotResults,
        };
        res.status(422).json(responsePayload);
        return;
      }

      const ai = createGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Gemini AI validation is unavailable. Please verify GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const canonicalInstrument = precheck.canonicalInstrument;
      const marketCategory = inferMarketCategory(canonicalInstrument);
      const charts = body.charts as Record<TimeframeKey, { mimeType: string; base64Data: string; fileName?: string }>;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        {
          text: `Selected Single Instrument: ${canonicalInstrument} (${marketCategory}).\nInspect the four uploaded screenshots assigned to slots 4H, 1H, 15M, and 5M. Check all 6 validation criteria strictly.`,
        },
      ];

      for (const tf of REQUIRED_TIMEFRAMES) {
        const slot = charts[tf];
        parts.push({ text: `Assigned Slot: ${tf}` });
        parts.push({
          inlineData: {
            mimeType: slot.mimeType,
            data: slot.base64Data,
          },
        });
      }

      const aiRes = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction: VALIDATION_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: VALIDATION_RESPONSE_SCHEMA,
        },
      });

      const rawText = aiRes.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Chart validator returned an empty response. Please retry.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        slots: Array<Omit<ChartSlotValidation, 'actionRequired'>>;
      };

      const confirmedMap = body.confirmedUncertainSlots || {};
      const evaluation = evaluateSlotValidations(canonicalInstrument, parsed.slots || [], confirmedMap);
      const evaluatedSlots = evaluation.slots;
      const hasReplace = evaluation.status === 'REJECTED';
      const hasUncertain = evaluation.status === 'NEEDS_CONFIRMATION';

      if (hasReplace) {
        const replaceList = evaluatedSlots
          .filter((s) => s.actionRequired === 'REPLACE')
          .map((s) => `${s.timeframe} (${s.issueReason || 'mismatch'})`)
          .join('; ');
        const payload: ChartValidationResponse = {
          status: 'REJECTED',
          selectedInstrument: canonicalInstrument,
          marketCategory,
          overallMessage: `Validation rejected. Replace the following screenshot(s): ${replaceList}`,
          slots: evaluatedSlots,
        };
        res.status(422).json(payload);
        return;
      }

      if (hasUncertain) {
        const uncertainList = evaluatedSlots
          .filter((s) => s.actionRequired === 'CONFIRM_UNCERTAIN')
          .map((s) => s.timeframe)
          .join(', ');
        const payload: ChartValidationResponse = {
          status: 'NEEDS_CONFIRMATION',
          selectedInstrument: canonicalInstrument,
          marketCategory,
          overallMessage: `Uncertain label or recency detected on ${uncertainList}. Confirm each unclear screenshot belongs to ${canonicalInstrument} with the correct timeframe, or replace it.`,
          slots: evaluatedSlots,
        };
        res.status(200).json(payload);
        return;
      }

      const chartHash = computeChartSetHash(charts);
      const validationToken = signValidationToken(req.uid!, canonicalInstrument, chartHash);

      const approvedPayload: ChartValidationResponse = {
        status: 'APPROVED',
        selectedInstrument: canonicalInstrument,
        marketCategory,
        validationToken,
        overallMessage: `All 4 screenshots verified for ${canonicalInstrument} (4H, 1H, 15M, 5M). Ready for Bunny Intelligence Engine analysis.`,
        slots: evaluatedSlots,
      };
      res.json(approvedPayload);
    } catch (error) {
      console.error('Chart validation error:', error);
      const message = error instanceof Error ? error.message : 'Unexpected validation error.';
      res.status(500).json({ error: `Validation failed: ${message}` });
    }
  });

  // GATE 2: Protected Analysis Endpoint (Refuses to call AI trading engine without valid validationToken)
  app.post('/api/analyze', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI analysis is unavailable. Please verify GEMINI_API_KEY in the Settings > Secrets panel.',
      });
      return;
    }

    try {
      const body = req.body as {
        selectedInstrument?: string;
        validationToken?: string;
        charts?: Record<TimeframeKey, { mimeType: string; base64Data: string; fileName?: string }>;
        riskConfig?: {
          accountBalance?: number;
          accountCurrency?: AccountCurrency;
          riskPercent?: number;
          minLotSize?: number;
          maxLotSize?: number;
          lotStep?: number;
          xauContractSize?: number;
          forexContractSize?: number;
          nas100ContractSize?: number;
        };
      };

      const precheck = runDeterministicChartPrecheck(body?.selectedInstrument, body?.charts);
      if (!precheck.ok || !precheck.canonicalInstrument) {
        res.status(422).json({
          error: precheck.errors.map((e) => e.message).join(' '),
        });
        return;
      }

      const canonicalInstrument = precheck.canonicalInstrument;
      const charts = body.charts!;
      const chartHash = computeChartSetHash(charts);

      if (!body.validationToken || typeof body.validationToken !== 'string') {
        res.status(422).json({
          error: 'Pre-analysis validation is required before running the Bunny Intelligence Engine.',
        });
        return;
      }

      const tokenCheck = verifyValidationToken(
        body.validationToken,
        req.uid!,
        canonicalInstrument,
        chartHash
      );
      if (!tokenCheck.valid) {
        res.status(422).json({
          error: tokenCheck.reason || 'Validation check did not pass. Please validate your 4 screenshots again.',
        });
        return;
      }

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      for (const tf of REQUIRED_TIMEFRAMES) {
        const slot = charts[tf];
        parts.push({ text: `Chart Slot ${tf} for ${canonicalInstrument}:` });
        parts.push({
          inlineData: {
            mimeType: slot.mimeType,
            data: slot.base64Data,
          },
        });
      }

      parts.push({
        text: `Locked Single Instrument: ${canonicalInstrument}.\nPerform full Bunny Intelligence Engine analysis strictly for ${canonicalInstrument} across 4H (overall market direction), 1H (market structure), 15M (setup identification), and 5M (entry precision) and return structured JSON.`,
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          systemInstruction: BUNNY_SYSTEM_INSTRUCTION,
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: ANALYSIS_RESPONSE_SCHEMA,
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI engine returned an empty analysis response. Please retry.' });
        return;
      }

      const parsed = JSON.parse(rawText) as Omit<AnalyzeChartsResponse, 'opportunities'> & {
        opportunities: Array<{
          rank: 1 | 2;
          instrument: string;
          marketCategory: MarketCategory;
          orderType: OrderType;
          entryPrice: number;
          stopLoss: number;
          tp1: number;
          tp2: number;
          tp3: number;
          riskToReward: number;
          setupQuality: 'A+' | 'A' | 'B';
          conditionalTrigger: string;
          invalidationCriteria: string;
          smcFactors: string[];
        }>;
      };

      const lockedCategory = inferMarketCategory(canonicalInstrument);
      const allowedCurrencies = new Set<AccountCurrency>(['USD', 'EUR', 'GBP', 'ZAR', 'JPY']);
      const accountBalance = Number(body.riskConfig?.accountBalance) > 0 ? Number(body.riskConfig?.accountBalance) : 1500;
      const accountCurrency: AccountCurrency =
        body.riskConfig?.accountCurrency && allowedCurrencies.has(body.riskConfig.accountCurrency)
          ? body.riskConfig.accountCurrency
          : 'ZAR';
      const riskPercent =
        Number(body.riskConfig?.riskPercent) >= 0.1 && Number(body.riskConfig?.riskPercent) <= 10
          ? Number(body.riskConfig?.riskPercent)
          : 1.0;

      const profileSpecs = {
        defaultMinLotSize: Number(body.riskConfig?.minLotSize) > 0 ? Number(body.riskConfig?.minLotSize) : 0.01,
        defaultMaxLotSize: Number(body.riskConfig?.maxLotSize) > 0 ? Number(body.riskConfig?.maxLotSize) : 50,
        defaultLotStep: Number(body.riskConfig?.lotStep) > 0 ? Number(body.riskConfig?.lotStep) : 0.01,
        xauContractSize: Number(body.riskConfig?.xauContractSize) > 0 ? Number(body.riskConfig?.xauContractSize) : 100,
        forexContractSize: Number(body.riskConfig?.forexContractSize) > 0 ? Number(body.riskConfig?.forexContractSize) : 100000,
        nas100ContractSize: Number(body.riskConfig?.nas100ContractSize) > 0 ? Number(body.riskConfig?.nas100ContractSize) : 1,
      };
      const instrumentSpec = getInstrumentSpecification(canonicalInstrument, profileSpecs);

      // Server-authoritative FX rate fetch (never trusts client or assumes 1:1)
      const [fxConversion, usdToAccountFx] = await Promise.all([
        getVerifiedConversionRate(instrumentSpec.profitCurrency, accountCurrency),
        instrumentSpec.profitCurrency === 'USD'
          ? Promise.resolve(null)
          : getVerifiedConversionRate('USD', accountCurrency),
      ]);

      const validOpps = (parsed.opportunities || [])
        .slice(0, 2)
        .filter((opp) => {
          const oppInst = normalizeInstrumentSymbol(opp.instrument);
          if (!oppInst || oppInst !== canonicalInstrument) return false;
          return isValidGeometry(opp.orderType, opp.entryPrice, opp.stopLoss, opp.tp1, opp.tp2, opp.tp3);
        })
        .map((opp, idx) => {
          const sizing = calculatePositionSize({
            instrument: canonicalInstrument,
            marketCategory: lockedCategory,
            accountBalance,
            accountCurrency,
            riskPercent,
            entryPrice: opp.entryPrice,
            stopLoss: opp.stopLoss,
            tp1: opp.tp1,
            tp2: opp.tp2,
            tp3: opp.tp3,
            contractSize: instrumentSpec.contractSize,
            minLotSize: instrumentSpec.minVolume,
            maxLotSize: instrumentSpec.maxVolume,
            lotStep: instrumentSpec.volumeStep,
            profitCurrency: instrumentSpec.profitCurrency,
            marginCurrency: instrumentSpec.marginCurrency,
            fxConversion,
            usdToAccountFx: instrumentSpec.profitCurrency === 'USD' ? fxConversion : usdToAccountFx,
          });

          return {
            rank: (idx === 0 ? 1 : 2) as 1 | 2,
            instrument: canonicalInstrument,
            marketCategory: lockedCategory,
            orderType: opp.orderType,
            entryPrice: opp.entryPrice,
            stopLoss: opp.stopLoss,
            tp1: opp.tp1,
            tp2: opp.tp2,
            tp3: opp.tp3,
            riskToReward: sizing.riskToRewardTp2 ?? opp.riskToReward,
            setupQuality: opp.setupQuality,
            conditionalTrigger: opp.conditionalTrigger,
            invalidationCriteria: opp.invalidationCriteria,
            smcFactors: (opp.smcFactors || []).slice(0, 10),
            recommendedLots: sizing.recommendedLots,
            riskAmount: Number(sizing.actualRiskAmount.toFixed(2)),
            riskPercent: Number(sizing.actualRiskPercent.toFixed(2)),
            estimatedRiskUsd: Number(sizing.actualRiskUsd.toFixed(2)),
            estimatedRiskAccount: Number(sizing.actualRiskAmount.toFixed(2)),
            accountCurrency,
            riskUsdAtMinLot: Number(sizing.riskUsdAtMinLot.toFixed(2)),
            riskAccountAtMinLot: Number(sizing.riskAtMinLot.toFixed(2)),
            fxRateUsed: sizing.fxRateUsed,
            fxRatePair: sizing.fxRatePair,
            fxRateSource: sizing.fxRateSource,
            fxRateTimestamp: sizing.fxRateTimestamp,
            conversionAvailable: sizing.conversionAvailable,
            contractSizeUsed: sizing.contractSizeUsed,
            minLotSizeUsed: sizing.minLotSizeUsed,
            minLotCheckPassed: sizing.minLotCheckPassed,
            minLotWarning: sizing.minLotWarning,
          };
        });

      const normalizedReports = (parsed.timeframeReports || []).slice(0, 4).map((r) => ({
        ...r,
        detectedInstrument: canonicalInstrument,
      }));
      if (normalizedReports.length === 0) {
        normalizedReports.push({
          timeframe: '4H',
          detectedInstrument: canonicalInstrument,
          detectedTimeframe: '4H',
          timeframeMatchesSlot: true,
          structure: 'Summary extracted',
          bias: parsed.overallBias === 'BULLISH' || parsed.overallBias === 'BEARISH' ? parsed.overallBias : 'NEUTRAL',
          keyLevels: [],
          smcObservations: [],
          summary: parsed.executiveSummary || 'Analysis completed.',
        });
      }

      const finalPayload: AnalyzeChartsResponse = {
        instrument: canonicalInstrument,
        marketCategory: lockedCategory,
        overallBias: parsed.overallBias || 'NEUTRAL',
        consistencyStatus: parsed.consistencyStatus === 'MISMATCH' ? 'WARNING' : parsed.consistencyStatus || 'VALID',
        consistencyNotes: parsed.consistencyNotes || '',
        currentPrice: Number.isFinite(parsed.currentPrice) ? parsed.currentPrice : 0,
        noTradeReason:
          validOpps.length === 0 && !parsed.noTradeReason
            ? `No high-probability ${canonicalInstrument} setup met Bunny Intelligence Engine structure and risk-geometry criteria.`
            : parsed.noTradeReason,
        executiveSummary: parsed.executiveSummary || 'Analysis completed.',
        timeframeReports: normalizedReports,
        opportunities: validOpps,
      };

      res.json(finalPayload);
    } catch (error) {
      console.error('Chart analysis error:', error);
      const message = error instanceof Error ? error.message : 'Unexpected server error during chart analysis.';
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(502).json({
          error: 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'AI analysis quota temporarily exceeded. Please wait a moment and try again.',
        });
        return;
      }
      res.status(500).json({ error: `Analysis failed: ${message}` });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BUNNY FX server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BUNNY FX server:', err);
  process.exit(1);
});
