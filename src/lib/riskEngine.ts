import type {
  AccountCurrency,
  BrokerAccountType,
  FxConversionRate,
  InstrumentSpecification,
  MarketCategory,
  RiskCalculationInput,
  RiskCalculationResult,
  UserProfile,
} from '../types/trading.ts';

export const SUPPORTED_INSTRUMENTS: Array<{
  symbol: string;
  label: string;
  category: MarketCategory;
  decimals: number;
  profitCurrency: string;
  marginCurrency: string;
}> = [
  { symbol: 'XAUUSD', label: 'XAUUSD · Gold Spot', category: 'XAUUSD', decimals: 2, profitCurrency: 'USD', marginCurrency: 'XAU' },
  { symbol: 'NAS100', label: 'NAS100 · US100 Tech Index', category: 'NAS100', decimals: 1, profitCurrency: 'USD', marginCurrency: 'USD' },
  { symbol: 'EURUSD', label: 'EURUSD · Euro / US Dollar', category: 'FOREX', decimals: 5, profitCurrency: 'USD', marginCurrency: 'EUR' },
  { symbol: 'GBPUSD', label: 'GBPUSD · British Pound / USD', category: 'FOREX', decimals: 5, profitCurrency: 'USD', marginCurrency: 'GBP' },
  { symbol: 'USDJPY', label: 'USDJPY · US Dollar / Yen', category: 'FOREX', decimals: 3, profitCurrency: 'JPY', marginCurrency: 'USD' },
  { symbol: 'USDCAD', label: 'USDCAD · US Dollar / Canadian', category: 'FOREX', decimals: 5, profitCurrency: 'CAD', marginCurrency: 'USD' },
  { symbol: 'AUDUSD', label: 'AUDUSD · Australian / USD', category: 'FOREX', decimals: 5, profitCurrency: 'USD', marginCurrency: 'AUD' },
  { symbol: 'NZDUSD', label: 'NZDUSD · New Zealand / USD', category: 'FOREX', decimals: 5, profitCurrency: 'USD', marginCurrency: 'NZD' },
  { symbol: 'USDCHF', label: 'USDCHF · US Dollar / Franc', category: 'FOREX', decimals: 5, profitCurrency: 'CHF', marginCurrency: 'USD' },
  { symbol: 'EURJPY', label: 'EURJPY · Euro / Japanese Yen', category: 'FOREX', decimals: 3, profitCurrency: 'JPY', marginCurrency: 'EUR' },
  { symbol: 'GBPJPY', label: 'GBPJPY · Pound / Japanese Yen', category: 'FOREX', decimals: 3, profitCurrency: 'JPY', marginCurrency: 'GBP' },
  { symbol: 'EURGBP', label: 'EURGBP · Euro / British Pound', category: 'FOREX', decimals: 5, profitCurrency: 'GBP', marginCurrency: 'EUR' },
];

export const RCG_VERIFIED_INSTRUMENT_SPECS: Record<string, InstrumentSpecification> = {
  XAUUSD: {
    symbol: 'XAUUSD',
    category: 'XAUUSD',
    contractSize: 100,
    minVolume: 0.01,
    maxVolume: 50,
    volumeStep: 0.01,
    profitCurrency: 'USD',
    marginCurrency: 'XAU',
    verifiedSource: 'Verified RCG Markets MT5 Symbol Properties (100 oz/lot)',
  },
  NAS100: {
    symbol: 'NAS100',
    category: 'NAS100',
    contractSize: 1,
    minVolume: 0.01,
    maxVolume: 50,
    volumeStep: 0.01,
    profitCurrency: 'USD',
    marginCurrency: 'USD',
    verifiedSource: 'Standard Index CFD Specification (verify on your RCG MT5 terminal)',
  },
  FOREX_DEFAULT: {
    symbol: 'FOREX',
    category: 'FOREX',
    contractSize: 100000,
    minVolume: 0.01,
    maxVolume: 50,
    volumeStep: 0.01,
    profitCurrency: 'QUOTE',
    marginCurrency: 'BASE',
    verifiedSource: 'Standard Forex Contract Specification (100,000 units/lot)',
  },
};

export const BROKER_PRESETS: Record<
  BrokerAccountType,
  {
    label: string;
    description: string;
    minLotSize: number;
    maxLotSize: number;
    lotStep: number;
    xauContractSize: number;
    forexContractSize: number;
    nas100ContractSize: number;
  }
> = {
  'RCG Markets': {
    label: 'RCG Markets (MT5 Verified XAUUSD)',
    description: '100 oz XAUUSD · 100,000 Forex · 1.0 NAS100 · 0.01–50 lots (0.01 step)',
    minLotSize: 0.01,
    maxLotSize: 50,
    lotStep: 0.01,
    xauContractSize: 100,
    forexContractSize: 100000,
    nas100ContractSize: 1,
  },
  Standard: {
    label: 'Standard ECN / Raw',
    description: '100,000 Forex · 100 oz XAU · 1.0 NAS100 · 0.01 min lot',
    minLotSize: 0.01,
    maxLotSize: 50,
    lotStep: 0.01,
    xauContractSize: 100,
    forexContractSize: 100000,
    nas100ContractSize: 1,
  },
  Mini: {
    label: 'Mini Contract Account',
    description: '10,000 Forex · 10 oz XAU · 0.5 NAS100 · 0.01 min lot',
    minLotSize: 0.01,
    maxLotSize: 50,
    lotStep: 0.01,
    xauContractSize: 10,
    forexContractSize: 10000,
    nas100ContractSize: 0.5,
  },
  Micro: {
    label: 'Micro Small-Account',
    description: '1,000 Forex · 1 oz XAU · 0.1 NAS100 · 0.01 min lot',
    minLotSize: 0.01,
    maxLotSize: 50,
    lotStep: 0.01,
    xauContractSize: 1,
    forexContractSize: 1000,
    nas100ContractSize: 0.1,
  },
  Cent: {
    label: 'Cent Account',
    description: '1,000 Forex · 1 oz XAU · 0.1 NAS100 · 0.01 min lot',
    minLotSize: 0.01,
    maxLotSize: 50,
    lotStep: 0.01,
    xauContractSize: 1,
    forexContractSize: 1000,
    nas100ContractSize: 0.1,
  },
};

export const MAX_FX_RATE_AGE_MS = 72 * 60 * 60 * 1000; // 72h covers weekends when FX markets are closed

export function inferMarketCategory(instrument: string): MarketCategory {
  const clean = instrument.trim().toUpperCase();
  if (clean.includes('XAU') || clean.includes('GOLD')) return 'XAUUSD';
  if (clean.includes('NAS') || clean.includes('US100') || clean.includes('NDX') || clean.includes('USTEC')) {
    return 'NAS100';
  }
  return 'FOREX';
}

export function getInstrumentSpecification(
  instrument: string,
  profile?: Pick<
    UserProfile,
    'xauContractSize' | 'forexContractSize' | 'nas100ContractSize' | 'defaultMinLotSize' | 'defaultMaxLotSize' | 'defaultLotStep'
  >
): InstrumentSpecification {
  const upper = instrument.trim().toUpperCase();
  const category = inferMarketCategory(upper);
  const meta = SUPPORTED_INSTRUMENTS.find((i) => i.symbol === upper);

  if (category === 'XAUUSD') {
    const base = RCG_VERIFIED_INSTRUMENT_SPECS.XAUUSD;
    return {
      ...base,
      contractSize: profile?.xauContractSize && profile.xauContractSize > 0 ? profile.xauContractSize : base.contractSize,
      minVolume: profile?.defaultMinLotSize && profile.defaultMinLotSize > 0 ? profile.defaultMinLotSize : base.minVolume,
      maxVolume: profile?.defaultMaxLotSize && profile.defaultMaxLotSize > 0 ? profile.defaultMaxLotSize : base.maxVolume,
      volumeStep: profile?.defaultLotStep && profile.defaultLotStep > 0 ? profile.defaultLotStep : base.volumeStep,
    };
  }

  if (category === 'NAS100') {
    const base = RCG_VERIFIED_INSTRUMENT_SPECS.NAS100;
    return {
      ...base,
      contractSize: profile?.nas100ContractSize && profile.nas100ContractSize > 0 ? profile.nas100ContractSize : base.contractSize,
      minVolume: profile?.defaultMinLotSize && profile.defaultMinLotSize > 0 ? profile.defaultMinLotSize : base.minVolume,
      maxVolume: profile?.defaultMaxLotSize && profile.defaultMaxLotSize > 0 ? profile.defaultMaxLotSize : base.maxVolume,
      volumeStep: profile?.defaultLotStep && profile.defaultLotStep > 0 ? profile.defaultLotStep : base.volumeStep,
    };
  }

  const forexBase = RCG_VERIFIED_INSTRUMENT_SPECS.FOREX_DEFAULT;
  return {
    symbol: upper,
    category: 'FOREX',
    contractSize: profile?.forexContractSize && profile.forexContractSize > 0 ? profile.forexContractSize : forexBase.contractSize,
    minVolume: profile?.defaultMinLotSize && profile.defaultMinLotSize > 0 ? profile.defaultMinLotSize : forexBase.minVolume,
    maxVolume: profile?.defaultMaxLotSize && profile.defaultMaxLotSize > 0 ? profile.defaultMaxLotSize : forexBase.maxVolume,
    volumeStep: profile?.defaultLotStep && profile.defaultLotStep > 0 ? profile.defaultLotStep : forexBase.volumeStep,
    profitCurrency: meta?.profitCurrency || (upper.length === 6 ? upper.slice(3) : 'USD'),
    marginCurrency: meta?.marginCurrency || (upper.length === 6 ? upper.slice(0, 3) : 'USD'),
    verifiedSource: forexBase.verifiedSource,
  };
}

export function getContractSizeForMarket(
  profile: Pick<UserProfile, 'xauContractSize' | 'forexContractSize' | 'nas100ContractSize'>,
  category: MarketCategory
): number {
  if (category === 'XAUUSD') return profile.xauContractSize || 100;
  if (category === 'NAS100') return profile.nas100ContractSize || 1;
  return profile.forexContractSize || 100000;
}

export function getInstrumentDecimals(instrument: string, category: MarketCategory): number {
  const upper = instrument.trim().toUpperCase();
  if (category === 'XAUUSD') return 2;
  if (category === 'NAS100') return 1;
  if (upper.includes('JPY')) return 3;
  return 5;
}

export function isFxRateFreshAndValid(
  fx: FxConversionRate | null | undefined,
  nowMs: number = Date.now(),
  maxAgeMs: number = MAX_FX_RATE_AGE_MS
): boolean {
  if (!fx || !fx.available) return false;
  if (!Number.isFinite(fx.rate) || fx.rate <= 0) return false;
  if (!fx.timestamp || typeof fx.timestamp !== 'string') return false;
  const parsedMs = Date.parse(fx.timestamp);
  if (!Number.isFinite(parsedMs)) return false;
  if (nowMs - parsedMs > maxAgeMs) return false;
  if (parsedMs - nowMs > 24 * 60 * 60 * 1000) return false;
  return true;
}

export function estimateVolumeRisk(params: {
  entryPrice: number;
  stopLoss: number;
  volume: number;
  contractSize: number;
  profitToAccountRate?: number;
  profitToUsdRate?: number;
}): {
  stopDistancePrice: number;
  riskInProfitCurrency: number;
  riskInUsd: number;
  riskInAccountCurrency: number;
} {
  const stopDistancePrice = Math.abs(params.entryPrice - params.stopLoss);
  const riskInProfitCurrency = stopDistancePrice * params.contractSize * params.volume;
  const riskInUsd =
    params.profitToUsdRate && Number.isFinite(params.profitToUsdRate)
      ? riskInProfitCurrency * params.profitToUsdRate
      : riskInProfitCurrency;
  const riskInAccountCurrency =
    params.profitToAccountRate && Number.isFinite(params.profitToAccountRate)
      ? riskInProfitCurrency * params.profitToAccountRate
      : 0;
  return {
    stopDistancePrice,
    riskInProfitCurrency,
    riskInUsd,
    riskInAccountCurrency,
  };
}

export function calculatePositionSize(
  input: RiskCalculationInput,
  nowMs: number = Date.now()
): RiskCalculationResult {
  const spec = getInstrumentSpecification(input.instrument);
  const profitCurrency = (input.profitCurrency || spec.profitCurrency || 'USD').toUpperCase();
  const marginCurrency = (input.marginCurrency || spec.marginCurrency || 'USD').toUpperCase();

  const contractSize = Number(input.contractSize);
  const minLotSize = Number(input.minLotSize);
  const maxLotSize = Number(input.maxLotSize ?? spec.maxVolume);
  const lotStep = Number(input.lotStep);

  const upper = input.instrument.trim().toUpperCase();
  const isJpy = input.marketCategory === 'FOREX' && upper.endsWith('JPY');
  const unitSize = input.marketCategory === 'FOREX' ? (isJpy ? 0.01 : 0.0001) : 1;
  const unitLabel: 'pips' | 'points' | 'USD move' =
    input.marketCategory === 'XAUUSD'
      ? 'USD move'
      : input.marketCategory === 'NAS100'
        ? 'points'
        : 'pips';

  const balance = Number(input.accountBalance);
  const riskPct = Number(input.riskPercent);
  const entry = Number(input.entryPrice);
  const sl = Number(input.stopLoss);

  const inputsValid =
    Number.isFinite(balance) &&
    balance > 0 &&
    Number.isFinite(riskPct) &&
    riskPct > 0 &&
    riskPct <= 100 &&
    Number.isFinite(entry) &&
    entry > 0 &&
    Number.isFinite(sl) &&
    sl > 0 &&
    Math.abs(entry - sl) > 0 &&
    Number.isFinite(contractSize) &&
    contractSize > 0 &&
    Number.isFinite(minLotSize) &&
    minLotSize > 0 &&
    Number.isFinite(maxLotSize) &&
    maxLotSize >= minLotSize &&
    Number.isFinite(lotStep) &&
    lotStep > 0;

  if (!inputsValid) {
    return {
      validInputs: false,
      conversionAvailable: false,
      maxAllowedRiskAmount: Number.isFinite(balance) && balance > 0 && Number.isFinite(riskPct) ? (balance * riskPct) / 100 : 0,
      maxAllowedRiskUsd: 0,
      stopDistancePrice: Number.isFinite(entry) && Number.isFinite(sl) ? Math.abs(entry - sl) : 0,
      stopDistanceUnits: 0,
      unitLabel,
      valuePerUnitPerLot: 0,
      rawLots: 0,
      recommendedLots: 0,
      actualRiskUsd: 0,
      actualRiskAmount: 0,
      actualRiskPercent: 0,
      riskUsdAtMinLot: 0,
      riskAtMinLot: 0,
      riskPercentAtMinLot: 0,
      minLotCheckPassed: false,
      noTradeStatus: 'NO TRADE — INVALID TRADE OR ACCOUNT PARAMETERS.',
      minLotWarning: 'Entry price, stop loss, account balance, risk percentage, and contract specs must be valid positive numbers with Entry ≠ Stop Loss.',
      profitCurrency,
      marginCurrency,
      contractSizeUsed: Number.isFinite(contractSize) ? contractSize : 0,
      minLotSizeUsed: Number.isFinite(minLotSize) ? minLotSize : 0,
      maxLotSizeUsed: Number.isFinite(maxLotSize) ? maxLotSize : 0,
      volumeStepUsed: Number.isFinite(lotStep) ? lotStep : 0,
    };
  }

  const maxAllowedRiskAmount = (balance * riskPct) / 100;
  const stopDistancePrice = Math.abs(entry - sl);
  const stopDistanceUnits = unitSize > 0 ? stopDistancePrice / unitSize : stopDistancePrice;

  // Risk in profit currency before FX conversion: |Entry - SL| * contractSize * volume
  const profitRiskPer1Lot = stopDistancePrice * contractSize;
  const profitRiskAtMinLot = profitRiskPer1Lot * minLotSize;

  // Resolve verified profitCurrency -> accountCurrency conversion rate
  const needsFxConversion = profitCurrency !== input.accountCurrency;
  let fxConversion: FxConversionRate | null = null;

  if (!needsFxConversion) {
    fxConversion = {
      available: true,
      base: profitCurrency,
      quote: input.accountCurrency,
      pair: `${profitCurrency}/${input.accountCurrency}`,
      rate: 1,
      source: `Direct ${input.accountCurrency} Account (1:1)`,
      timestamp: new Date(nowMs).toISOString(),
    };
  } else if (input.fxConversion && isFxRateFreshAndValid(input.fxConversion, nowMs)) {
    fxConversion = input.fxConversion;
  }

  // Also resolve profitCurrency -> USD rate for displaying Risk in USD accurately
  let profitToUsdRate = 0;
  if (profitCurrency === 'USD') {
    profitToUsdRate = 1;
  } else if (input.usdToAccountFx && profitCurrency === input.accountCurrency && isFxRateFreshAndValid(input.usdToAccountFx, nowMs)) {
    profitToUsdRate = 1 / input.usdToAccountFx.rate;
  } else if (
    input.accountCurrency === 'USD' &&
    fxConversion &&
    isFxRateFreshAndValid(fxConversion, nowMs)
  ) {
    profitToUsdRate = fxConversion.rate;
  } else if (
    fxConversion &&
    isFxRateFreshAndValid(fxConversion, nowMs) &&
    input.usdToAccountFx &&
    isFxRateFreshAndValid(input.usdToAccountFx, nowMs)
  ) {
    // profit -> account / usd -> account = profit -> usd
    profitToUsdRate = fxConversion.rate / input.usdToAccountFx.rate;
  }

  const riskUsdAtMinLot = profitToUsdRate > 0 ? profitRiskAtMinLot * profitToUsdRate : 0;

  if (!fxConversion || !isFxRateFreshAndValid(fxConversion, nowMs)) {
    const reason =
      input.fxConversion?.error ||
      `Verified ${profitCurrency}/${input.accountCurrency} conversion rate is unavailable or stale. Position sizing is blocked to prevent inaccurate risk exposure.`;
    return {
      validInputs: true,
      conversionAvailable: false,
      maxAllowedRiskAmount,
      maxAllowedRiskUsd:
        input.accountCurrency === 'USD'
          ? maxAllowedRiskAmount
          : input.usdToAccountFx && isFxRateFreshAndValid(input.usdToAccountFx, nowMs)
            ? maxAllowedRiskAmount / input.usdToAccountFx.rate
            : 0,
      stopDistancePrice,
      stopDistanceUnits,
      unitLabel,
      valuePerUnitPerLot: 0,
      rawLots: 0,
      recommendedLots: 0,
      actualRiskUsd: 0,
      actualRiskAmount: 0,
      actualRiskPercent: 0,
      riskUsdAtMinLot,
      riskAtMinLot: 0,
      riskPercentAtMinLot: 0,
      minLotCheckPassed: false,
      noTradeStatus: 'NO TRADE — VERIFIED CURRENCY CONVERSION UNAVAILABLE.',
      minLotWarning: reason,
      fxRateSource: input.fxConversion?.source,
      fxRateTimestamp: input.fxConversion?.timestamp,
      fxRatePair: `${profitCurrency}/${input.accountCurrency}`,
      profitCurrency,
      marginCurrency,
      contractSizeUsed: contractSize,
      minLotSizeUsed: minLotSize,
      maxLotSizeUsed: maxLotSize,
      volumeStepUsed: lotStep,
      currencyConversionNote: reason,
    };
  }

  const rate = fxConversion.rate;
  const maxAllowedRiskUsd =
    input.accountCurrency === 'USD'
      ? maxAllowedRiskAmount
      : input.usdToAccountFx && isFxRateFreshAndValid(input.usdToAccountFx, nowMs)
        ? maxAllowedRiskAmount / input.usdToAccountFx.rate
        : profitCurrency === 'USD'
          ? maxAllowedRiskAmount / rate
          : 0;

  const accountRiskPer1Lot = profitRiskPer1Lot * rate;
  const riskAtMinLot = accountRiskPer1Lot * minLotSize;
  const riskPercentAtMinLot = (riskAtMinLot / balance) * 100;
  const valuePerUnitPerLot = contractSize * unitSize * rate;

  const rawLots = maxAllowedRiskAmount / accountRiskPer1Lot;

  // Strictly round DOWN to permitted broker volume step — NEVER round upward
  let steppedLots = Math.floor((rawLots + 1e-12) / lotStep) * lotStep;
  steppedLots = Number(steppedLots.toFixed(4));

  if (steppedLots > maxLotSize) {
    steppedLots = Number((Math.floor((maxLotSize + 1e-12) / lotStep) * lotStep).toFixed(4));
  }

  // Guard against floating-point epsilon pushing risk above the allowed limit
  while (steppedLots >= lotStep && steppedLots * accountRiskPer1Lot > maxAllowedRiskAmount + 1e-9) {
    steppedLots = Number((steppedLots - lotStep).toFixed(4));
  }

  const minLotCheckPassed =
    steppedLots >= minLotSize - 1e-9 &&
    riskAtMinLot <= maxAllowedRiskAmount + 1e-9;

  const recommendedLots = minLotCheckPassed ? Number(steppedLots.toFixed(3)) : 0;
  const actualRiskUsd = minLotCheckPassed && profitToUsdRate > 0 ? profitRiskPer1Lot * recommendedLots * profitToUsdRate : 0;
  const actualRiskAmount = minLotCheckPassed ? accountRiskPer1Lot * recommendedLots : 0;
  const actualRiskPercent = minLotCheckPassed ? (actualRiskAmount / balance) * 100 : 0;

  let noTradeStatus: string | undefined;
  let minLotWarning: string | undefined;
  if (!minLotCheckPassed) {
    noTradeStatus = 'NO TRADE — MINIMUM LOT EXCEEDS YOUR RISK LIMIT.';
    const usdSnippet = riskUsdAtMinLot > 0 ? `$${riskUsdAtMinLot.toFixed(2)} USD (` : '';
    const usdClose = riskUsdAtMinLot > 0 ? ')' : '';
    minLotWarning = `NO TRADE — MINIMUM LOT EXCEEDS YOUR RISK LIMIT. Minimum volume (${minLotSize} lots @ ${contractSize} contract size) risks ${usdSnippet}${formatCurrency(
      riskAtMinLot,
      input.accountCurrency
    )}${usdClose} (${riskPercentAtMinLot.toFixed(2)}% of ${formatCurrency(balance, input.accountCurrency)}), exceeding your ${riskPct.toFixed(
      2
    )}% limit (${formatCurrency(maxAllowedRiskAmount, input.accountCurrency)}).`;
  }

  const isLong = entry > sl;
  const calcTpPnL = (tp?: number) => {
    if (!tp || !Number.isFinite(tp) || tp <= 0) return undefined;
    const rewardDelta = isLong ? tp - entry : entry - tp;
    const lotsForProj = minLotCheckPassed ? recommendedLots : minLotSize;
    return rewardDelta * contractSize * lotsForProj * rate;
  };

  const projectedTp1PnL = calcTpPnL(input.tp1);
  const projectedTp2PnL = calcTpPnL(input.tp2);
  const projectedTp3PnL = calcTpPnL(input.tp3);
  const riskToRewardTp2 =
    input.tp2 && stopDistancePrice > 0
      ? Number((Math.abs(input.tp2 - entry) / stopDistancePrice).toFixed(2))
      : undefined;

  const currencyConversionNote = needsFxConversion
    ? `Converted ${profitCurrency} → ${input.accountCurrency} at verified rate ${rate.toFixed(4)} (${fxConversion.pair}, source: ${fxConversion.source}, timestamp: ${fxConversion.timestamp}).`
    : `Account currency matches ${profitCurrency} profit currency (1:1, no FX conversion needed).`;

  return {
    validInputs: true,
    conversionAvailable: true,
    maxAllowedRiskAmount,
    maxAllowedRiskUsd,
    stopDistancePrice,
    stopDistanceUnits,
    unitLabel,
    valuePerUnitPerLot,
    rawLots,
    recommendedLots,
    actualRiskUsd,
    actualRiskAmount,
    actualRiskPercent,
    riskUsdAtMinLot,
    riskAtMinLot,
    riskPercentAtMinLot,
    minLotCheckPassed,
    noTradeStatus,
    minLotWarning,
    projectedTp1PnL,
    projectedTp2PnL,
    projectedTp3PnL,
    riskToRewardTp2,
    fxRateUsed: rate,
    fxRatePair: fxConversion.pair,
    fxRateSource: fxConversion.source,
    fxRateTimestamp: fxConversion.timestamp,
    profitCurrency,
    marginCurrency,
    contractSizeUsed: contractSize,
    minLotSizeUsed: minLotSize,
    maxLotSizeUsed: maxLotSize,
    volumeStepUsed: lotStep,
    currencyConversionNote,
  };
}

export function formatCurrency(amount: number, currency: AccountCurrency = 'USD'): string {
  const symbols: Record<AccountCurrency, string> = {
    USD: '$',
    EUR: '€',
    GBP: '£',
    ZAR: 'R',
    JPY: '¥',
  };
  const prefix = symbols[currency] ?? '$';
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safeAmount);
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: currency === 'JPY' ? 0 : 2,
    maximumFractionDigits: currency === 'JPY' ? 0 : 2,
  });
  return safeAmount < 0 ? `-${prefix}${formatted}` : `${prefix}${formatted}`;
}
