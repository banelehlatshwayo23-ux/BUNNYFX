import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  AnalyzeChartsResponse,
  ChartAnalysis,
  JournalEntry,
  JournalStatus,
  OpportunityStatus,
  TradeOpportunity,
  UserProfile,
} from '../types/trading.ts';

function clampString(val: string | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export const DEFAULT_USER_PROFILE = (uid: string, displayName: string, email?: string): Omit<UserProfile, 'createdAt' | 'updatedAt'> => ({
  uid,
  ...(email ? { email: clampString(email, 200) } : {}),
  displayName: clampString(displayName || 'BUNNY FX Trader', 120),
  accountBalance: 1500,
  accountCurrency: 'ZAR',
  defaultRiskPercent: 1.0,
  brokerName: 'RCG Markets',
  brokerAccountType: 'RCG Markets',
  defaultMinLotSize: 0.01,
  defaultMaxLotSize: 50,
  defaultLotStep: 0.01,
  xauContractSize: 100,
  forexContractSize: 100000,
  nas100ContractSize: 1,
});

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email?: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const payload = {
      ...DEFAULT_USER_PROFILE(uid, displayName, email),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    const createdSnap = await getDoc(ref);
    return (createdSnap.data() as UserProfile) ?? (payload as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      onData(snap.exists() ? (snap.data() as UserProfile) : null);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (err) {
        if (onError && err instanceof Error) onError(err);
      }
    }
  );
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'email'
      | 'accountBalance'
      | 'accountCurrency'
      | 'defaultRiskPercent'
      | 'brokerName'
      | 'brokerAccountType'
      | 'defaultMinLotSize'
      | 'defaultMaxLotSize'
      | 'defaultLotStep'
      | 'xauContractSize'
      | 'forexContractSize'
      | 'nas100ContractSize'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const sanitized: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.displayName !== undefined) sanitized.displayName = clampString(updates.displayName, 120) || 'Trader';
    if (updates.email !== undefined) sanitized.email = clampString(updates.email, 200);
    if (updates.accountBalance !== undefined) {
      const val = Number(updates.accountBalance);
      sanitized.accountBalance = Math.max(1, Math.min(100_000_000, Number.isFinite(val) ? val : 1500));
    }
    if (updates.accountCurrency !== undefined) sanitized.accountCurrency = updates.accountCurrency;
    if (updates.defaultRiskPercent !== undefined) {
      const val = Number(updates.defaultRiskPercent);
      sanitized.defaultRiskPercent = Math.max(0.1, Math.min(10, Number.isFinite(val) ? val : 1.0));
    }
    if (updates.brokerName !== undefined) sanitized.brokerName = clampString(updates.brokerName, 80) || 'RCG Markets';
    if (updates.brokerAccountType !== undefined) sanitized.brokerAccountType = updates.brokerAccountType;
    if (updates.defaultMinLotSize !== undefined) {
      const val = Number(updates.defaultMinLotSize);
      sanitized.defaultMinLotSize = Math.max(0.001, Math.min(10, Number.isFinite(val) ? val : 0.01));
    }
    if (updates.defaultMaxLotSize !== undefined) {
      const val = Number(updates.defaultMaxLotSize);
      sanitized.defaultMaxLotSize = Math.max(0.01, Math.min(500, Number.isFinite(val) ? val : 50));
    }
    if (updates.defaultLotStep !== undefined) {
      const val = Number(updates.defaultLotStep);
      sanitized.defaultLotStep = Math.max(0.001, Math.min(10, Number.isFinite(val) ? val : 0.01));
    }
    if (updates.xauContractSize !== undefined) {
      const val = Number(updates.xauContractSize);
      sanitized.xauContractSize = Math.max(1, Math.min(1000, Number.isFinite(val) ? val : 100));
    }
    if (updates.forexContractSize !== undefined) {
      const val = Number(updates.forexContractSize);
      sanitized.forexContractSize = Math.max(100, Math.min(1_000_000, Number.isFinite(val) ? val : 100000));
    }
    if (updates.nas100ContractSize !== undefined) {
      const val = Number(updates.nas100ContractSize);
      sanitized.nas100ContractSize = Math.max(0.1, Math.min(1000, Number.isFinite(val) ? val : 1));
    }

    await updateDoc(doc(db, 'users', uid), sanitized);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveAnalysisAndOpportunities(
  userId: string,
  result: AnalyzeChartsResponse
): Promise<{ analysisId: string; opportunityIds: string[] }> {
  const analysisId = makeId('an');
  const analysisPath = `analyses/${analysisId}`;

  const analysisPayload = {
    userId,
    instrument: clampString(result.instrument, 24) || 'UNKNOWN',
    marketCategory: result.marketCategory,
    overallBias: result.overallBias,
    consistencyStatus: result.consistencyStatus,
    consistencyNotes: clampString(result.consistencyNotes, 1000),
    currentPrice: Math.max(0, Number(result.currentPrice) || 0),
    ...(result.noTradeReason ? { noTradeReason: clampString(result.noTradeReason, 1000) } : {}),
    executiveSummary: clampString(result.executiveSummary, 2000) || 'Analysis completed.',
    timeframeReports: result.timeframeReports.slice(0, 4).map((r) => ({
      timeframe: r.timeframe,
      detectedInstrument: clampString(r.detectedInstrument, 24),
      detectedTimeframe: clampString(r.detectedTimeframe, 20),
      timeframeMatchesSlot: Boolean(r.timeframeMatchesSlot),
      structure: clampString(r.structure, 300),
      bias: r.bias,
      keyLevels: (r.keyLevels || []).slice(0, 8).map((l) => clampString(l, 80)),
      smcObservations: (r.smcObservations || []).slice(0, 8).map((o) => clampString(o, 180)),
      summary: clampString(r.summary, 600),
    })),
    opportunityCount: Math.min(2, result.opportunities.length),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'analyses', analysisId), analysisPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, analysisPath);
  }

  const opportunityIds: string[] = [];
  for (const opp of result.opportunities.slice(0, 2)) {
    const oppId = makeId('op');
    const oppPath = `opportunities/${oppId}`;
    const oppPayload = {
      userId,
      analysisId,
      rank: opp.rank,
      instrument: clampString(opp.instrument, 24),
      marketCategory: opp.marketCategory,
      orderType: opp.orderType,
      entryPrice: Number(opp.entryPrice),
      stopLoss: Number(opp.stopLoss),
      tp1: Number(opp.tp1),
      tp2: Number(opp.tp2),
      tp3: Number(opp.tp3),
      riskToReward: Math.max(0, Math.min(100, Number(opp.riskToReward) || 0)),
      setupQuality: opp.setupQuality,
      conditionalTrigger: clampString(opp.conditionalTrigger, 600) || 'Trigger on zone confirmation.',
      invalidationCriteria: clampString(opp.invalidationCriteria, 600) || 'Invalidated beyond stop level.',
      smcFactors: (opp.smcFactors.length ? opp.smcFactors : ['Multi-timeframe structure']).slice(0, 10).map((f) => clampString(f, 160)),
      recommendedLots: Math.max(0, Number(opp.recommendedLots) || 0),
      riskAmount: Math.max(0, Number(opp.riskAmount) || 0),
      riskPercent: Math.max(0, Math.min(10, Number(opp.riskPercent) || 0)),
      estimatedRiskUsd: Math.max(0, Number(opp.estimatedRiskUsd) || 0),
      estimatedRiskAccount: Math.max(0, Number(opp.estimatedRiskAccount) || 0),
      accountCurrency: opp.accountCurrency,
      riskUsdAtMinLot: Math.max(0, Number(opp.riskUsdAtMinLot) || 0),
      riskAccountAtMinLot: Math.max(0, Number(opp.riskAccountAtMinLot) || 0),
      ...(opp.fxRateUsed !== undefined ? { fxRateUsed: Math.max(0, Number(opp.fxRateUsed) || 0) } : {}),
      ...(opp.fxRatePair ? { fxRatePair: clampString(opp.fxRatePair, 16) } : {}),
      ...(opp.fxRateSource ? { fxRateSource: clampString(opp.fxRateSource, 120) } : {}),
      ...(opp.fxRateTimestamp ? { fxRateTimestamp: clampString(opp.fxRateTimestamp, 40) } : {}),
      conversionAvailable: Boolean(opp.conversionAvailable),
      contractSizeUsed: Math.max(0.1, Number(opp.contractSizeUsed) || 100),
      minLotSizeUsed: Math.max(0.001, Number(opp.minLotSizeUsed) || 0.01),
      minLotCheckPassed: Boolean(opp.minLotCheckPassed),
      ...(opp.minLotWarning ? { minLotWarning: clampString(opp.minLotWarning, 400) } : {}),
      status: 'ACTIVE' as OpportunityStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'opportunities', oppId), oppPayload);
      opportunityIds.push(oppId);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, oppPath);
    }
  }

  return { analysisId, opportunityIds };
}

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function subscribeAnalyses(
  userId: string,
  onData: (items: ChartAnalysis[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'analyses';
  const q = query(collection(db, 'analyses'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: ChartAnalysis[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ChartAnalysis, 'id'>),
        }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError && err instanceof Error) onError(err);
      }
    }
  );
}

export function subscribeOpportunities(
  userId: string,
  onData: (items: TradeOpportunity[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'opportunities';
  const q = query(collection(db, 'opportunities'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: TradeOpportunity[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TradeOpportunity, 'id'>),
        }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError && err instanceof Error) onError(err);
      }
    }
  );
}

export async function updateOpportunityStatus(
  opportunityId: string,
  status: Exclude<OpportunityStatus, 'ACTIVE'>
): Promise<void> {
  const path = `opportunities/${opportunityId}`;
  try {
    await updateDoc(doc(db, 'opportunities', opportunityId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAnalysisRecord(analysisId: string): Promise<void> {
  const path = `analyses/${analysisId}`;
  try {
    await deleteDoc(doc(db, 'analyses', analysisId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeJournalEntries(
  userId: string,
  onData: (items: JournalEntry[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'journalEntries';
  const q = query(collection(db, 'journalEntries'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      const items: JournalEntry[] = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<JournalEntry, 'id'>),
        }))
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        if (onError && err instanceof Error) onError(err);
      }
    }
  );
}

export async function createJournalEntry(
  userId: string,
  entry: Omit<JournalEntry, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const entryId = makeId('jr');
  const path = `journalEntries/${entryId}`;
  const payload = {
    userId,
    ...(entry.opportunityId ? { opportunityId: clampString(entry.opportunityId, 128) } : {}),
    ...(entry.analysisId ? { analysisId: clampString(entry.analysisId, 128) } : {}),
    instrument: clampString(entry.instrument, 24),
    marketCategory: entry.marketCategory,
    orderType: entry.orderType,
    direction: entry.direction,
    plannedEntry: Number(entry.plannedEntry),
    actualEntry: Number(entry.actualEntry),
    stopLoss: Number(entry.stopLoss),
    ...(entry.tp1 && entry.tp1 > 0 ? { tp1: Number(entry.tp1) } : {}),
    ...(entry.tp2 && entry.tp2 > 0 ? { tp2: Number(entry.tp2) } : {}),
    ...(entry.tp3 && entry.tp3 > 0 ? { tp3: Number(entry.tp3) } : {}),
    ...(entry.actualExit && entry.actualExit > 0 ? { actualExit: Number(entry.actualExit) } : {}),
    lotSize: Math.max(0.001, Number(entry.lotSize)),
    riskPercent: Math.max(0.05, Math.min(25, Number(entry.riskPercent))),
    riskAmount: Math.max(0, Number(entry.riskAmount)),
    status: entry.status,
    realizedPnL: Number(entry.realizedPnL) || 0,
    rMultiple: Number(entry.rMultiple) || 0,
    setupQuality: entry.setupQuality,
    notes: clampString(entry.notes, 2000),
    lessonsLearned: clampString(entry.lessonsLearned, 2000),
    executedAt: clampString(entry.executedAt, 40) || new Date().toISOString(),
    ...(entry.closedAt ? { closedAt: clampString(entry.closedAt, 40) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'journalEntries', entryId), payload);
    if (entry.opportunityId) {
      await updateOpportunityStatus(entry.opportunityId, 'EXECUTED');
    }
    return entryId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOpenJournalEntry(
  entryId: string,
  updates: {
    actualEntry?: number;
    actualExit?: number;
    stopLoss?: number;
    lotSize?: number;
    riskPercent?: number;
    riskAmount?: number;
    status?: JournalStatus;
    realizedPnL?: number;
    rMultiple?: number;
    notes?: string;
    lessonsLearned?: string;
    closedAt?: string;
  }
): Promise<void> {
  const path = `journalEntries/${entryId}`;
  try {
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.actualEntry !== undefined) payload.actualEntry = Number(updates.actualEntry);
    if (updates.actualExit !== undefined && updates.actualExit > 0) payload.actualExit = Number(updates.actualExit);
    if (updates.stopLoss !== undefined) payload.stopLoss = Number(updates.stopLoss);
    if (updates.lotSize !== undefined) payload.lotSize = Math.max(0.001, Number(updates.lotSize));
    if (updates.riskPercent !== undefined) payload.riskPercent = Math.max(0.05, Math.min(25, Number(updates.riskPercent)));
    if (updates.riskAmount !== undefined) payload.riskAmount = Math.max(0, Number(updates.riskAmount));
    if (updates.status !== undefined) payload.status = updates.status;
    if (updates.realizedPnL !== undefined) payload.realizedPnL = Number(updates.realizedPnL);
    if (updates.rMultiple !== undefined) payload.rMultiple = Number(updates.rMultiple);
    if (updates.notes !== undefined) payload.notes = clampString(updates.notes, 2000);
    if (updates.lessonsLearned !== undefined) payload.lessonsLearned = clampString(updates.lessonsLearned, 2000);
    if (updates.closedAt !== undefined) payload.closedAt = clampString(updates.closedAt, 40);

    await updateDoc(doc(db, 'journalEntries', entryId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateClosedJournalNotes(
  entryId: string,
  notes: string,
  lessonsLearned: string
): Promise<void> {
  const path = `journalEntries/${entryId}`;
  try {
    await updateDoc(doc(db, 'journalEntries', entryId), {
      notes: clampString(notes, 2000),
      lessonsLearned: clampString(lessonsLearned, 2000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteJournalEntry(entryId: string): Promise<void> {
  const path = `journalEntries/${entryId}`;
  try {
    await deleteDoc(doc(db, 'journalEntries', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
