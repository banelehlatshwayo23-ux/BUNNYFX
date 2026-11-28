import { SUPPORTED_INSTRUMENTS } from './riskEngine.ts';
import type { ChartSlotValidation, TimeframeKey } from '../types/trading.ts';

export const REQUIRED_TIMEFRAMES: TimeframeKey[] = ['4H', '1H', '15M', '5M'];

export const TIMEFRAME_ROLES: Record<TimeframeKey, { label: string; purpose: string }> = {
  '4H': { label: '4H Chart', purpose: 'Overall market direction' },
  '1H': { label: '1H Chart', purpose: 'Market structure' },
  '15M': { label: '15M Chart', purpose: 'Setup identification' },
  '5M': { label: '5M Chart', purpose: 'Entry precision' },
};

const INSTRUMENT_ALIASES: Record<string, string> = {
  XAUUSD: 'XAUUSD',
  XAU: 'XAUUSD',
  GOLD: 'XAUUSD',
  NAS100: 'NAS100',
  US100: 'NAS100',
  USTEC: 'NAS100',
  NDX: 'NAS100',
  NASDAQ: 'NAS100',
  NASDAQ100: 'NAS100',
  EURUSD: 'EURUSD',
  GBPUSD: 'GBPUSD',
  USDJPY: 'USDJPY',
  USDCAD: 'USDCAD',
  AUDUSD: 'AUDUSD',
  NZDUSD: 'NZDUSD',
  USDCHF: 'USDCHF',
  EURJPY: 'EURJPY',
  GBPJPY: 'GBPJPY',
  EURGBP: 'EURGBP',
};

const KNOWN_UNSUPPORTED_INSTRUMENTS = [
  'US30',
  'DJI',
  'DJ30',
  'WS30',
  'SPX500',
  'SP500',
  'US500',
  'GER40',
  'DE40',
  'DAX',
  'UK100',
  'BTCUSD',
  'ETHUSD',
  'SOLUSD',
  'XRPUSD',
  'XAGUSD',
  'SILVER',
  'USOIL',
  'WTI',
  'UKOIL',
  'BRENT',
  'CHFJPY',
  'CADJPY',
  'AUDJPY',
  'NZDJPY',
  'AUDCAD',
  'EURCAD',
  'GBPCAD',
  'EURAUD',
  'GBPAUD',
  'EURCHF',
  'GBPCHF',
  'AUDNZD',
];

const SUPPORTED_SET = new Set(SUPPORTED_INSTRUMENTS.map((i) => i.symbol));

export function normalizeInstrumentSymbol(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned || cleaned === 'AUTO' || cleaned === 'UNKNOWN' || cleaned === 'UNCERTAIN') {
    return null;
  }
  const mapped = INSTRUMENT_ALIASES[cleaned] || cleaned;
  return SUPPORTED_SET.has(mapped) ? mapped : null;
}

export function detectUnsupportedInstrumentFromText(text?: string | null): string | null {
  if (!text || typeof text !== 'string') return null;
  const compact = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (const sym of KNOWN_UNSUPPORTED_INSTRUMENTS) {
    if (compact.includes(sym)) return sym;
  }
  return null;
}

export function detectInstrumentFromText(text?: string | null): string | null {
  if (!text || typeof text !== 'string') return null;
  const upper = text.toUpperCase().replace(/[^A-Z0-9]/g, ' ');
  const tokens = upper.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    const normalized = normalizeInstrumentSymbol(token);
    if (normalized) return normalized;
  }
  const compact = upper.replace(/\s+/g, '');
  for (const [alias, canonical] of Object.entries(INSTRUMENT_ALIASES)) {
    if (compact.includes(alias)) {
      return canonical;
    }
  }
  return null;
}

export function detectTimeframeFromText(text?: string | null): TimeframeKey | null {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();
  if (/(^|[^a-z0-9])(4h|h4|240)([^a-z0-9]|$)/.test(lower)) return '4H';
  if (/(^|[^a-z0-9])(1h|h1|60)([^a-z0-9]|$)/.test(lower)) return '1H';
  if (/(^|[^a-z0-9])(15m|m15)([^a-z0-9]|$)/.test(lower)) return '15M';
  if (/(^|[^a-z0-9])(5m|m5)([^a-z0-9]|$)/.test(lower)) return '5M';
  return null;
}

export function detectDisallowedTimeframeFromText(text?: string | null): string | null {
  if (!text || typeof text !== 'string') return null;
  const lower = text.toLowerCase();
  const match = lower.match(
    /(^|[^a-z0-9])(1m|m1|2m|m2|3m|m3|10m|m10|30m|m30|45m|m45|2h|h2|3h|h3|6h|h6|8h|h8|12h|h12|1d|d1|1w|w1|mn|1mo)([^a-z0-9]|$)/
  );
  return match ? match[2].toUpperCase() : null;
}

export interface ChartPayloadSlot {
  mimeType: string;
  base64Data: string;
  fileName?: string;
}

export interface DeterministicPrecheckResult {
  ok: boolean;
  canonicalInstrument: string | null;
  errors: Array<{
    timeframe?: TimeframeKey;
    message: string;
  }>;
}

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function runDeterministicChartPrecheck(
  selectedInstrument: string | undefined | null,
  charts: Partial<Record<TimeframeKey, ChartPayloadSlot>> | undefined | null
): DeterministicPrecheckResult {
  const errors: Array<{ timeframe?: TimeframeKey; message: string }> = [];
  const canonical = normalizeInstrumentSymbol(selectedInstrument);

  if (!canonical) {
    errors.push({
      message:
        'Select one supported instrument (XAUUSD, NAS100/US100, or a supported Forex pair) before uploading or analyzing charts.',
    });
    return { ok: false, canonicalInstrument: null, errors };
  }

  if (!charts || typeof charts !== 'object') {
    errors.push({ message: 'All four timeframe screenshots (4H, 1H, 15M, 5M) are required.' });
    return { ok: false, canonicalInstrument: canonical, errors };
  }

  const keys = Object.keys(charts);
  if (keys.some((k) => !REQUIRED_TIMEFRAMES.includes(k as TimeframeKey))) {
    errors.push({
      message: 'Only the four required timeframes (4H, 1H, 15M, 5M) may be submitted per analysis.',
    });
  }

  const seenHashes = new Map<string, TimeframeKey>();

  for (const tf of REQUIRED_TIMEFRAMES) {
    const slot = charts[tf];
    if (!slot || typeof slot.base64Data !== 'string' || !slot.base64Data.trim()) {
      errors.push({
        timeframe: tf,
        message: `Missing ${tf} screenshot (${TIMEFRAME_ROLES[tf].purpose}). Upload one ${canonical} ${tf} chart.`,
      });
      continue;
    }

    if (!ALLOWED_MIME_TYPES.has(slot.mimeType)) {
      errors.push({
        timeframe: tf,
        message: `Unsupported file type on ${tf} slot. Replace with a PNG, JPEG, or WebP screenshot.`,
      });
      continue;
    }

    if (slot.base64Data.length < 200) {
      errors.push({
        timeframe: tf,
        message: `${tf} screenshot appears empty or corrupted. Please replace it.`,
      });
      continue;
    }

    if (slot.base64Data.length > 7_500_000) {
      errors.push({
        timeframe: tf,
        message: `${tf} screenshot exceeds the maximum upload size. Please upload a smaller image.`,
      });
      continue;
    }

    // Detect identical duplicate images across two slots
    const existingTf = seenHashes.get(slot.base64Data);
    if (existingTf) {
      errors.push({
        timeframe: tf,
        message: `${tf} screenshot is identical to the ${existingTf} screenshot. Each timeframe (4H, 1H, 15M, 5M) must appear once with its own chart.`,
      });
    } else {
      seenHashes.set(slot.base64Data, tf);
    }

    // Filename deterministic guard: catch wrong-instrument, unsupported-instrument, or wrong-timeframe uploads immediately
    if (slot.fileName) {
      const nameInstrument = detectInstrumentFromText(slot.fileName);
      const unsupportedInst = detectUnsupportedInstrumentFromText(slot.fileName);
      if (nameInstrument && nameInstrument !== canonical) {
        errors.push({
          timeframe: tf,
          message: `${tf} file "${slot.fileName}" appears to be ${nameInstrument}, not ${canonical}. Replace the ${tf} screenshot with a ${canonical} chart.`,
        });
      } else if (!nameInstrument && unsupportedInst) {
        errors.push({
          timeframe: tf,
          message: `${tf} file "${slot.fileName}" references ${unsupportedInst} instead of ${canonical}. Replace the ${tf} screenshot with a ${canonical} chart.`,
        });
      }

      const nameTf = detectTimeframeFromText(slot.fileName);
      const disallowedTf = detectDisallowedTimeframeFromText(slot.fileName);
      if (nameTf && nameTf !== tf) {
        errors.push({
          timeframe: tf,
          message: `${tf} file "${slot.fileName}" appears labeled ${nameTf} instead of ${tf}. Move or replace the ${tf} screenshot.`,
        });
      } else if (!nameTf && disallowedTf) {
        errors.push({
          timeframe: tf,
          message: `${tf} file "${slot.fileName}" appears labeled ${disallowedTf}, which is not ${tf}. Replace with a ${tf} chart.`,
        });
      }
    }
  }

  return {
    ok: errors.length === 0,
    canonicalInstrument: canonical,
    errors,
  };
}

export function evaluateSlotValidations(
  canonicalInstrument: string,
  rawSlots: Array<Omit<ChartSlotValidation, 'actionRequired'>>,
  confirmedMap: Partial<Record<TimeframeKey, boolean>> = {}
): {
  status: 'APPROVED' | 'REJECTED' | 'NEEDS_CONFIRMATION';
  slots: ChartSlotValidation[];
} {
  const slotMap = new Map<TimeframeKey, Omit<ChartSlotValidation, 'actionRequired'>>();
  for (const s of rawSlots || []) {
    if (REQUIRED_TIMEFRAMES.includes(s.timeframe) && !slotMap.has(s.timeframe)) {
      slotMap.set(s.timeframe, s);
    }
  }

  // Deterministic price coherence check across readable charts
  const validPrices = Array.from(slotMap.values())
    .map((s) => s.approxPrice || 0)
    .filter((p) => Number.isFinite(p) && p > 0);
  let medianPrice = 0;
  if (validPrices.length >= 2) {
    const sorted = [...validPrices].sort((a, b) => a - b);
    medianPrice = sorted[Math.floor(sorted.length / 2)];
  }

  const evaluatedSlots: ChartSlotValidation[] = REQUIRED_TIMEFRAMES.map((tf) => {
    const s = slotMap.get(tf);
    if (!s) {
      return {
        timeframe: tf,
        detectedInstrument: 'UNCERTAIN',
        instrumentMatch: 'UNCERTAIN',
        detectedTimeframe: 'UNCERTAIN',
        timeframeMatch: 'UNCERTAIN',
        labelsReadable: false,
        priceAndStructureVisible: false,
        visibleTimestamp: 'UNREADABLE',
        recencyStatus: 'UNCERTAIN',
        suitableForCombinedAnalysis: false,
        actionRequired: 'REPLACE',
        issueReason: `Validator could not inspect the ${tf} screenshot. Replace the ${tf} chart.`,
      };
    }

    let instrumentMatch = s.instrumentMatch;
    let timeframeMatch = s.timeframeMatch;
    let suitable = s.suitableForCombinedAnalysis;
    const reasons: string[] = [];

    if (s.issueReason?.trim()) {
      reasons.push(s.issueReason.trim());
    }

    // Deterministic symbol check on AI's detectedInstrument string
    const normDetected =
      detectInstrumentFromText(s.detectedInstrument) || normalizeInstrumentSymbol(s.detectedInstrument);
    const unsupportedDetected = detectUnsupportedInstrumentFromText(s.detectedInstrument);
    if (normDetected && normDetected !== canonicalInstrument) {
      instrumentMatch = 'MISMATCH';
      suitable = false;
      reasons.push(`Detected ${normDetected} instead of ${canonicalInstrument}.`);
    } else if (!normDetected && unsupportedDetected) {
      instrumentMatch = 'MISMATCH';
      suitable = false;
      reasons.push(`Detected unsupported instrument ${unsupportedDetected} instead of ${canonicalInstrument}.`);
    }

    // Deterministic timeframe check on AI's detectedTimeframe string
    const normTf = detectTimeframeFromText(s.detectedTimeframe);
    const disallowedTf = detectDisallowedTimeframeFromText(s.detectedTimeframe);
    if (normTf && normTf !== tf) {
      timeframeMatch = 'MISMATCH';
      suitable = false;
      reasons.push(`Detected timeframe ${normTf} in ${tf} slot.`);
    } else if (!normTf && disallowedTf) {
      timeframeMatch = 'MISMATCH';
      suitable = false;
      reasons.push(`Detected timeframe ${disallowedTf} in ${tf} slot (expected ${tf}).`);
    }

    // Price coherence check across the 4 charts (> 20% deviation from median indicates wrong instrument or stale chart)
    if (medianPrice > 0 && s.approxPrice && s.approxPrice > 0) {
      const deviation = Math.abs(s.approxPrice - medianPrice) / medianPrice;
      if (deviation > 0.2) {
        instrumentMatch = 'MISMATCH';
        suitable = false;
        reasons.push(
          `Price scale (${s.approxPrice}) conflicts with the other screenshots (median ~${medianPrice.toFixed(2)}).`
        );
      }
    }

    if (!s.priceAndStructureVisible) {
      suitable = false;
      reasons.push('Price scale or candlestick structure is not sufficiently visible.');
    }

    if (s.recencyStatus === 'STALE') {
      suitable = false;
      reasons.push(`Chart timestamp (${s.visibleTimestamp}) appears stale or mismatched with the rest of the set.`);
    }

    const isHardReject =
      instrumentMatch === 'MISMATCH' ||
      timeframeMatch === 'MISMATCH' ||
      !s.priceAndStructureVisible ||
      s.recencyStatus === 'STALE' ||
      !suitable;

    const isUncertain =
      !isHardReject &&
      (instrumentMatch === 'UNCERTAIN' ||
        timeframeMatch === 'UNCERTAIN' ||
        !s.labelsReadable ||
        s.recencyStatus === 'UNCERTAIN');

    let actionRequired: ChartSlotValidation['actionRequired'] = 'OK';
    if (isHardReject) {
      actionRequired = 'REPLACE';
    } else if (isUncertain && !confirmedMap[tf]) {
      actionRequired = 'CONFIRM_UNCERTAIN';
      if (reasons.length === 0) {
        reasons.push(
          `Could not conclusively verify ${tf} labels or timestamp (${s.detectedInstrument} / ${s.detectedTimeframe}). Confirm this screenshot belongs to ${canonicalInstrument} (${tf}) and is recent, or replace it.`
        );
      }
    }

    return {
      ...s,
      timeframe: tf,
      instrumentMatch,
      timeframeMatch,
      suitableForCombinedAnalysis: suitable,
      actionRequired,
      issueReason: reasons.join(' '),
    };
  });

  const hasReplace = evaluatedSlots.some((s) => s.actionRequired === 'REPLACE');
  const hasUncertain = evaluatedSlots.some((s) => s.actionRequired === 'CONFIRM_UNCERTAIN');

  return {
    status: hasReplace ? 'REJECTED' : hasUncertain ? 'NEEDS_CONFIRMATION' : 'APPROVED',
    slots: evaluatedSlots,
  };
}
