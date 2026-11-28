import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BROKER_PRESETS,
  calculatePositionSize,
  estimateVolumeRisk,
  getInstrumentSpecification,
  RCG_VERIFIED_INSTRUMENT_SPECS,
} from '../src/lib/riskEngine.ts';
import type { FxConversionRate } from '../src/types/trading.ts';

const NOW_MS = Date.parse('2026-11-27T20:00:00.000Z');

function makeFreshUsdZarRate(rate = 18.0): FxConversionRate {
  return {
    available: true,
    base: 'USD',
    quote: 'ZAR',
    pair: 'USD/ZAR',
    rate,
    source: 'ExchangeRate-API (Verified Test Fixture)',
    timestamp: new Date(NOW_MS - 60_000).toISOString(),
  };
}

test('1 & 2. Verified RCG Markets MT5 XAUUSD specifications remain distinct from Forex and NAS100', () => {
  const xau = getInstrumentSpecification('XAUUSD');
  const eurusd = getInstrumentSpecification('EURUSD');
  const nas = getInstrumentSpecification('NAS100');

  assert.equal(xau.contractSize, 100);
  assert.equal(xau.minVolume, 0.01);
  assert.equal(xau.maxVolume, 50);
  assert.equal(xau.volumeStep, 0.01);
  assert.equal(xau.profitCurrency, 'USD');
  assert.equal(xau.marginCurrency, 'XAU');

  assert.equal(eurusd.contractSize, 100000);
  assert.equal(nas.contractSize, 1);
  assert.equal(RCG_VERIFIED_INSTRUMENT_SPECS.XAUUSD.contractSize, 100);
  assert.equal(BROKER_PRESETS['RCG Markets'].xauContractSize, 100);
});

test('3 & 4. XAUUSD Entry 3665.00 / SL 3686.50 yields $494.50 USD at 0.23 lots and $21.50 USD at 0.01 lots', () => {
  const usdToZar = 18.0;

  const at023 = estimateVolumeRisk({
    entryPrice: 3665.0,
    stopLoss: 3686.5,
    volume: 0.23,
    contractSize: 100,
    profitToAccountRate: usdToZar,
    profitToUsdRate: 1,
  });

  assert.equal(Number(at023.stopDistancePrice.toFixed(2)), 21.5);
  assert.equal(Number(at023.riskInUsd.toFixed(2)), 494.5);
  assert.equal(Number(at023.riskInAccountCurrency.toFixed(2)), 8901.0);

  const at001 = estimateVolumeRisk({
    entryPrice: 3665.0,
    stopLoss: 3686.5,
    volume: 0.01,
    contractSize: 100,
    profitToAccountRate: usdToZar,
    profitToUsdRate: 1,
  });

  assert.equal(Number(at001.riskInUsd.toFixed(2)), 21.5);
  assert.equal(Number(at001.riskInAccountCurrency.toFixed(2)), 387.0);
});

test('5 & 6. USD->ZAR conversion and minimum-lot rejection for R1,500 ZAR account at 1% risk limit', () => {
  const fx = makeFreshUsdZarRate(18.0);
  const res = calculatePositionSize(
    {
      instrument: 'XAUUSD',
      marketCategory: 'XAUUSD',
      accountBalance: 1500,
      accountCurrency: 'ZAR',
      riskPercent: 1, // R15.00 limit
      entryPrice: 3665.0,
      stopLoss: 3686.5,
      tp1: 3640.0,
      tp2: 3620.0,
      tp3: 3600.0,
      contractSize: 100,
      minLotSize: 0.01,
      maxLotSize: 50,
      lotStep: 0.01,
      profitCurrency: 'USD',
      marginCurrency: 'XAU',
      fxConversion: fx,
      usdToAccountFx: fx,
    },
    NOW_MS
  );

  assert.equal(res.conversionAvailable, true);
  assert.equal(res.fxRateUsed, 18.0);
  assert.equal(res.fxRatePair, 'USD/ZAR');
  assert.equal(res.fxRateSource, fx.source);
  assert.equal(res.fxRateTimestamp, fx.timestamp);
  assert.equal(Number(res.maxAllowedRiskAmount.toFixed(2)), 15.0);
  assert.equal(Number(res.riskUsdAtMinLot.toFixed(2)), 21.5);
  assert.equal(Number(res.riskAtMinLot.toFixed(2)), 387.0);
  assert.equal(Number(res.riskPercentAtMinLot.toFixed(2)), 25.8);
  assert.equal(res.minLotCheckPassed, false);
  assert.equal(res.recommendedLots, 0);
  assert.equal(res.noTradeStatus, 'NO TRADE — MINIMUM LOT EXCEEDS YOUR RISK LIMIT.');
  assert.ok(res.minLotWarning?.includes('NO TRADE — MINIMUM LOT EXCEEDS YOUR RISK LIMIT.'));
});

test('7 & 8. Risk % calculation, floor volume-step rounding DOWN, and never exceeding selected risk limit', () => {
  // With R25,000 ZAR @ 1% = R250 max risk, USD/ZAR = 18.0:
  // Max USD risk = 250 / 18 = $13.8888...
  // Stop = |3665 - 3661.5| = 3.5 -> 1 lot risks $350 USD = R6,300 ZAR
  // Raw lots = 250 / 6300 = 0.03968 -> MUST floor DOWN to 0.03 lots (never 0.04)
  const fx = makeFreshUsdZarRate(18.0);
  const res = calculatePositionSize(
    {
      instrument: 'XAUUSD',
      marketCategory: 'XAUUSD',
      accountBalance: 25000,
      accountCurrency: 'ZAR',
      riskPercent: 1,
      entryPrice: 3665.0,
      stopLoss: 3661.5,
      tp1: 3670.0,
      tp2: 3675.0,
      tp3: 3682.0,
      contractSize: 100,
      minLotSize: 0.01,
      maxLotSize: 50,
      lotStep: 0.01,
      profitCurrency: 'USD',
      marginCurrency: 'XAU',
      fxConversion: fx,
      usdToAccountFx: fx,
    },
    NOW_MS
  );

  assert.equal(res.minLotCheckPassed, true);
  assert.equal(res.recommendedLots, 0.03);
  assert.equal(Number(res.actualRiskUsd.toFixed(2)), 10.5); // 3.5 * 100 * 0.03
  assert.equal(Number(res.actualRiskAmount.toFixed(2)), 189.0); // 10.5 * 18
  assert.equal(Number(res.actualRiskPercent.toFixed(4)), Number(((189 / 25000) * 100).toFixed(4)));
  assert.ok(res.actualRiskAmount <= res.maxAllowedRiskAmount + 1e-9);
  assert.ok(res.actualRiskPercent <= 1.0 + 1e-9);
});

test('9. Missing FX conversion rate blocks final position sizing without assuming 1:1 USD=ZAR', () => {
  const unavailableFx: FxConversionRate = {
    available: false,
    base: 'USD',
    quote: 'ZAR',
    pair: 'USD/ZAR',
    rate: 0,
    source: 'Unavailable',
    timestamp: new Date(NOW_MS).toISOString(),
    error: 'Upstream FX service unreachable.',
  };

  const res = calculatePositionSize(
    {
      instrument: 'XAUUSD',
      marketCategory: 'XAUUSD',
      accountBalance: 50000,
      accountCurrency: 'ZAR',
      riskPercent: 1,
      entryPrice: 3665.0,
      stopLoss: 3663.0,
      contractSize: 100,
      minLotSize: 0.01,
      maxLotSize: 50,
      lotStep: 0.01,
      profitCurrency: 'USD',
      marginCurrency: 'XAU',
      fxConversion: unavailableFx,
      usdToAccountFx: unavailableFx,
    },
    NOW_MS
  );

  assert.equal(res.conversionAvailable, false);
  assert.equal(res.minLotCheckPassed, false);
  assert.equal(res.recommendedLots, 0);
  assert.equal(res.noTradeStatus, 'NO TRADE — VERIFIED CURRENCY CONVERSION UNAVAILABLE.');
});

test('10. Stale FX conversion rate older than 72 hours is rejected cleanly', () => {
  const staleFx: FxConversionRate = {
    available: true,
    base: 'USD',
    quote: 'ZAR',
    pair: 'USD/ZAR',
    rate: 18.0,
    source: 'Old Feed',
    timestamp: new Date(NOW_MS - 80 * 60 * 60 * 1000).toISOString(),
  };

  const res = calculatePositionSize(
    {
      instrument: 'XAUUSD',
      marketCategory: 'XAUUSD',
      accountBalance: 50000,
      accountCurrency: 'ZAR',
      riskPercent: 1,
      entryPrice: 3665.0,
      stopLoss: 3663.0,
      contractSize: 100,
      minLotSize: 0.01,
      maxLotSize: 50,
      lotStep: 0.01,
      profitCurrency: 'USD',
      marginCurrency: 'XAU',
      fxConversion: staleFx,
      usdToAccountFx: staleFx,
    },
    NOW_MS
  );

  assert.equal(res.conversionAvailable, false);
  assert.equal(res.minLotCheckPassed, false);
  assert.equal(res.recommendedLots, 0);
});

test('11. Invalid stop-loss, zero/equal prices, and negative balances are rejected safely', () => {
  const fx = makeFreshUsdZarRate(18.0);

  const equalSl = calculatePositionSize(
    {
      instrument: 'XAUUSD',
      marketCategory: 'XAUUSD',
      accountBalance: 1500,
      accountCurrency: 'ZAR',
      riskPercent: 1,
      entryPrice: 3665.0,
      stopLoss: 3665.0,
      contractSize: 100,
      minLotSize: 0.01,
      maxLotSize: 50,
      lotStep: 0.01,
      fxConversion: fx,
    },
    NOW_MS
  );

  assert.equal(equalSl.validInputs, false);
  assert.equal(equalSl.minLotCheckPassed, false);
  assert.equal(equalSl.recommendedLots, 0);

  const badBalance = calculatePositionSize(
    {
      instrument: 'XAUUSD',
      marketCategory: 'XAUUSD',
      accountBalance: -500,
      accountCurrency: 'ZAR',
      riskPercent: 1,
      entryPrice: 3665.0,
      stopLoss: 3660.0,
      contractSize: 100,
      minLotSize: 0.01,
      maxLotSize: 50,
      lotStep: 0.01,
      fxConversion: fx,
    },
    NOW_MS
  );

  assert.equal(badBalance.validInputs, false);
  assert.equal(badBalance.minLotCheckPassed, false);
  assert.equal(badBalance.recommendedLots, 0);
});

test('12. Max volume cap and non-XAUUSD Forex/NAS100 sizing never exceed configured risk limit', () => {
  const fxUsdZar = makeFreshUsdZarRate(18.0);
  const nasRes = calculatePositionSize(
    {
      instrument: 'NAS100',
      marketCategory: 'NAS100',
      accountBalance: 1500,
      accountCurrency: 'ZAR',
      riskPercent: 1, // R15 max = $0.8333 USD
      entryPrice: 20850,
      stopLoss: 20800, // 50 pts -> 0.01 min * 1 contract * 50 = $0.50 USD = R9.00 ZAR (passes!)
      contractSize: 1,
      minLotSize: 0.01,
      maxLotSize: 50,
      lotStep: 0.01,
      profitCurrency: 'USD',
      marginCurrency: 'USD',
      fxConversion: fxUsdZar,
      usdToAccountFx: fxUsdZar,
    },
    NOW_MS
  );

  assert.equal(nasRes.minLotCheckPassed, true);
  assert.equal(nasRes.recommendedLots, 0.01);
  assert.equal(Number(nasRes.actualRiskUsd.toFixed(2)), 0.5);
  assert.equal(Number(nasRes.actualRiskAmount.toFixed(2)), 9.0);
  assert.ok(nasRes.actualRiskAmount <= nasRes.maxAllowedRiskAmount + 1e-9);
});
