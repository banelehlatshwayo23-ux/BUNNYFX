export type MarketCategory = 'XAUUSD' | 'FOREX' | 'NAS100';

export type OrderType = 'BUY STOP' | 'SELL STOP' | 'BUY LIMIT' | 'SELL LIMIT';

export type AccountCurrency = 'USD' | 'EUR' | 'GBP' | 'ZAR' | 'JPY';

export type BrokerAccountType = 'RCG Markets' | 'Standard' | 'Mini' | 'Micro' | 'Cent';

export type TimeframeKey = '4H' | '1H' | '15M' | '5M';

export type OverallBias = 'BULLISH' | 'BEARISH' | 'NEUTRAL' | 'CONFLICTING';

export type ConsistencyStatus = 'VALID' | 'WARNING' | 'MISMATCH';

export type SetupQuality = 'A+' | 'A' | 'B';

export type OpportunityStatus = 'ACTIVE' | 'EXECUTED' | 'DISMISSED' | 'EXPIRED';

export type JournalStatus = 'OPEN' | 'WIN' | 'LOSS' | 'BREAKEVEN' | 'CANCELLED';

export interface InstrumentSpecification {
  symbol: string;
  category: MarketCategory;
  contractSize: number;
  minVolume: number;
  maxVolume: number;
  volumeStep: number;
  profitCurrency: string;
  marginCurrency: string;
  verifiedSource?: string;
}

export interface FxConversionRate {
  available: boolean;
  base: string;
  quote: string;
  pair: string;
  rate: number;
  source: string;
  timestamp: string;
  error?: string;
}

export interface UserProfile {
  uid: string;
  email?: string;
  displayName: string;
  accountBalance: number;
  accountCurrency: AccountCurrency;
  defaultRiskPercent: number;
  brokerName: string;
  brokerAccountType: BrokerAccountType;
  defaultMinLotSize: number;
  defaultMaxLotSize?: number;
  defaultLotStep: number;
  xauContractSize: number;
  forexContractSize: number;
  nas100ContractSize: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TimeframeReport {
  timeframe: TimeframeKey;
  detectedInstrument: string;
  detectedTimeframe: string;
  timeframeMatchesSlot: boolean;
  structure: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  keyLevels: string[];
  smcObservations: string[];
  summary: string;
}

export interface ChartAnalysis {
  id: string;
  userId: string;
  instrument: string;
  marketCategory: MarketCategory;
  overallBias: OverallBias;
  consistencyStatus: ConsistencyStatus;
  consistencyNotes: string;
  currentPrice: number;
  noTradeReason?: string;
  executiveSummary: string;
  timeframeReports: TimeframeReport[];
  opportunityCount: number;
  createdAt: unknown;
}

export interface TradeOpportunity {
  id: string;
  userId: string;
  analysisId: string;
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
  setupQuality: SetupQuality;
  conditionalTrigger: string;
  invalidationCriteria: string;
  smcFactors: string[];
  recommendedLots: number;
  riskAmount: number;
  riskPercent: number;
  estimatedRiskUsd?: number;
  estimatedRiskAccount?: number;
  accountCurrency?: AccountCurrency;
  riskUsdAtMinLot?: number;
  riskAccountAtMinLot?: number;
  fxRateUsed?: number;
  fxRatePair?: string;
  fxRateSource?: string;
  fxRateTimestamp?: string;
  conversionAvailable?: boolean;
  contractSizeUsed?: number;
  minLotSizeUsed?: number;
  minLotCheckPassed: boolean;
  minLotWarning?: string;
  status: OpportunityStatus;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface JournalEntry {
  id: string;
  userId: string;
  opportunityId?: string;
  analysisId?: string;
  instrument: string;
  marketCategory: MarketCategory;
  orderType: OrderType | 'MARKET';
  direction: 'LONG' | 'SHORT';
  plannedEntry: number;
  actualEntry: number;
  stopLoss: number;
  tp1?: number;
  tp2?: number;
  tp3?: number;
  actualExit?: number;
  lotSize: number;
  riskPercent: number;
  riskAmount: number;
  status: JournalStatus;
  realizedPnL: number;
  rMultiple: number;
  setupQuality: SetupQuality | 'MANUAL';
  notes: string;
  lessonsLearned: string;
  executedAt: string;
  closedAt?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface RiskCalculationInput {
  instrument: string;
  marketCategory: MarketCategory;
  accountBalance: number;
  accountCurrency: AccountCurrency;
  riskPercent: number;
  entryPrice: number;
  stopLoss: number;
  tp1?: number;
  tp2?: number;
  tp3?: number;
  contractSize: number;
  minLotSize: number;
  maxLotSize?: number;
  lotStep: number;
  profitCurrency?: string;
  marginCurrency?: string;
  fxConversion?: FxConversionRate | null;
  usdToAccountFx?: FxConversionRate | null;
}

export interface RiskCalculationResult {
  validInputs: boolean;
  conversionAvailable: boolean;
  maxAllowedRiskAmount: number;
  maxAllowedRiskUsd: number;
  stopDistancePrice: number;
  stopDistanceUnits: number;
  unitLabel: 'pips' | 'points' | 'USD move';
  valuePerUnitPerLot: number;
  rawLots: number;
  recommendedLots: number;
  actualRiskUsd: number;
  actualRiskAmount: number;
  actualRiskPercent: number;
  riskUsdAtMinLot: number;
  riskAtMinLot: number;
  riskPercentAtMinLot: number;
  minLotCheckPassed: boolean;
  noTradeStatus?: string;
  minLotWarning?: string;
  projectedTp1PnL?: number;
  projectedTp2PnL?: number;
  projectedTp3PnL?: number;
  riskToRewardTp2?: number;
  fxRateUsed?: number;
  fxRatePair?: string;
  fxRateSource?: string;
  fxRateTimestamp?: string;
  profitCurrency: string;
  marginCurrency: string;
  contractSizeUsed: number;
  minLotSizeUsed: number;
  maxLotSizeUsed: number;
  volumeStepUsed: number;
  currencyConversionNote?: string;
}

export interface UploadedChartSlot {
  timeframe: TimeframeKey;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  base64Data: string;
}

export interface AnalyzeChartsResponse {
  instrument: string;
  marketCategory: MarketCategory;
  overallBias: OverallBias;
  consistencyStatus: ConsistencyStatus;
  consistencyNotes: string;
  currentPrice: number;
  noTradeReason?: string;
  executiveSummary: string;
  timeframeReports: TimeframeReport[];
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
    setupQuality: SetupQuality;
    conditionalTrigger: string;
    invalidationCriteria: string;
    smcFactors: string[];
    recommendedLots: number;
    riskAmount: number;
    riskPercent: number;
    estimatedRiskUsd: number;
    estimatedRiskAccount: number;
    accountCurrency: AccountCurrency;
    riskUsdAtMinLot: number;
    riskAccountAtMinLot: number;
    fxRateUsed?: number;
    fxRatePair?: string;
    fxRateSource?: string;
    fxRateTimestamp?: string;
    conversionAvailable: boolean;
    contractSizeUsed: number;
    minLotSizeUsed: number;
    minLotCheckPassed: boolean;
    minLotWarning?: string;
  }>;
}

export type ValidationMatchState = 'MATCH' | 'MISMATCH' | 'UNCERTAIN';
export type RecencyState = 'RECENT' | 'STALE' | 'UNCERTAIN';
export type ValidationStatus = 'APPROVED' | 'NEEDS_CONFIRMATION' | 'REJECTED';

export interface ChartSlotValidation {
  timeframe: TimeframeKey;
  detectedInstrument: string;
  instrumentMatch: ValidationMatchState;
  detectedTimeframe: string;
  timeframeMatch: ValidationMatchState;
  labelsReadable: boolean;
  priceAndStructureVisible: boolean;
  approxPrice?: number;
  visibleTimestamp: string;
  recencyStatus: RecencyState;
  suitableForCombinedAnalysis: boolean;
  actionRequired: 'OK' | 'CONFIRM_UNCERTAIN' | 'REPLACE';
  issueReason?: string;
}

export interface ChartValidationResponse {
  status: ValidationStatus;
  selectedInstrument: string;
  marketCategory: MarketCategory;
  validationToken?: string;
  overallMessage: string;
  slots: ChartSlotValidation[];
}
