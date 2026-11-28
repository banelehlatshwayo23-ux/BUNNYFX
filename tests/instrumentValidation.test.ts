import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateSlotValidations,
  normalizeInstrumentSymbol,
  runDeterministicChartPrecheck,
} from '../src/lib/instrumentValidation.ts';
import { calculatePositionSize } from '../src/lib/riskEngine.ts';
import type { ChartSlotValidation, TimeframeKey } from '../src/types/trading.ts';

function fakeBase64(tag: string): string {
  return Buffer.from(`${tag}_${'A'.repeat(240)}`).toString('base64');
}

function makeValidCharts(instrumentPrefix: string) {
  return {
    '4H': { mimeType: 'image/png', base64Data: fakeBase64(`${instrumentPrefix}_4H`), fileName: `${instrumentPrefix}_4H.png` },
    '1H': { mimeType: 'image/png', base64Data: fakeBase64(`${instrumentPrefix}_1H`), fileName: `${instrumentPrefix}_1H.png` },
    '15M': { mimeType: 'image/png', base64Data: fakeBase64(`${instrumentPrefix}_15M`), fileName: `${instrumentPrefix}_15M.png` },
    '5M': { mimeType: 'image/png', base64Data: fakeBase64(`${instrumentPrefix}_5M`), fileName: `${instrumentPrefix}_5M.png` },
  };
}

function makeCleanSlotEval(
  tf: TimeframeKey,
  instrument: string,
  approxPrice = 2645
): Omit<ChartSlotValidation, 'actionRequired'> {
  return {
    timeframe: tf,
    detectedInstrument: instrument,
    instrumentMatch: 'MATCH',
    detectedTimeframe: tf,
    timeframeMatch: 'MATCH',
    labelsReadable: true,
    priceAndStructureVisible: true,
    approxPrice,
    visibleTimestamp: '2026-11-27 14:00',
    recencyStatus: 'RECENT',
    suitableForCombinedAnalysis: true,
    issueReason: '',
  };
}

test('normalizeInstrumentSymbol enforces supported single instruments and aliases without AUTO', () => {
  assert.equal(normalizeInstrumentSymbol('XAUUSD'), 'XAUUSD');
  assert.equal(normalizeInstrumentSymbol('gold'), 'XAUUSD');
  assert.equal(normalizeInstrumentSymbol('US100'), 'NAS100');
  assert.equal(normalizeInstrumentSymbol('NAS100'), 'NAS100');
  assert.equal(normalizeInstrumentSymbol('EUR/USD'), 'EURUSD');

  assert.equal(normalizeInstrumentSymbol('AUTO'), null);
  assert.equal(normalizeInstrumentSymbol(''), null);
  assert.equal(normalizeInstrumentSymbol('UNKNOWN'), null);
  assert.equal(normalizeInstrumentSymbol('US30'), null);
  assert.equal(normalizeInstrumentSymbol('BTCUSD'), null);
});

test('runDeterministicChartPrecheck enforces 1 instrument and 4 unique timeframe charts', () => {
  const validXau = makeValidCharts('XAUUSD');
  const okRes = runDeterministicChartPrecheck('XAUUSD', validXau);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.canonicalInstrument, 'XAUUSD');
  assert.equal(okRes.errors.length, 0);

  // Alias normalization check (US100 -> NAS100)
  const us100Res = runDeterministicChartPrecheck('US100', makeValidCharts('US100'));
  assert.equal(us100Res.ok, true);
  assert.equal(us100Res.canonicalInstrument, 'NAS100');

  // Missing instrument or AUTO rejected
  const autoRes = runDeterministicChartPrecheck('AUTO', validXau);
  assert.equal(autoRes.ok, false);

  // Missing 15M slot rejected with timeframe attribution
  const { '15M': _omit, ...incomplete } = validXau;
  const missingRes = runDeterministicChartPrecheck('XAUUSD', incomplete);
  assert.equal(missingRes.ok, false);
  assert.ok(missingRes.errors.some((e) => e.timeframe === '15M'));

  // Duplicate identical chart across 1H and 5M rejected
  const dupCharts = {
    ...validXau,
    '5M': { ...validXau['1H'], fileName: 'XAUUSD_5M.png' },
  };
  const dupRes = runDeterministicChartPrecheck('XAUUSD', dupCharts);
  assert.equal(dupRes.ok, false);
  assert.ok(dupRes.errors.some((e) => e.timeframe === '5M' && e.message.includes('identical')));

  // Wrong instrument in filename rejected on exact slot
  const mixedInstrument = {
    ...validXau,
    '1H': { mimeType: 'image/png', base64Data: fakeBase64('EURUSD_1H'), fileName: 'EURUSD_1H.png' },
  };
  const mixedRes = runDeterministicChartPrecheck('XAUUSD', mixedInstrument);
  assert.equal(mixedRes.ok, false);
  assert.ok(mixedRes.errors.some((e) => e.timeframe === '1H' && e.message.includes('EURUSD')));

  // Unsupported instrument in filename rejected on exact slot
  const unsupportedUpload = {
    ...validXau,
    '4H': { mimeType: 'image/png', base64Data: fakeBase64('US30_4H'), fileName: 'US30_4H.png' },
  };
  const unsupportedRes = runDeterministicChartPrecheck('XAUUSD', unsupportedUpload);
  assert.equal(unsupportedRes.ok, false);
  assert.ok(unsupportedRes.errors.some((e) => e.timeframe === '4H' && e.message.includes('US30')));

  // Wrong timeframe in filename rejected on exact slot
  const wrongTf = {
    ...validXau,
    '4H': { mimeType: 'image/png', base64Data: fakeBase64('XAUUSD_1D'), fileName: 'XAUUSD_1D.png' },
  };
  const wrongTfRes = runDeterministicChartPrecheck('XAUUSD', wrongTf);
  assert.equal(wrongTfRes.ok, false);
  assert.ok(wrongTfRes.errors.some((e) => e.timeframe === '4H' && e.message.includes('1D')));
});

test('evaluateSlotValidations rejects mismatches, stale timestamps, unreadable charts, and never guesses silently', () => {
  const cleanSlots = [
    makeCleanSlotEval('4H', 'XAUUSD', 2642),
    makeCleanSlotEval('1H', 'XAUUSD', 2644),
    makeCleanSlotEval('15M', 'XAUUSD', 2645),
    makeCleanSlotEval('5M', 'XAUUSD', 2645.5),
  ];

  // 1. Clean set approves
  const approved = evaluateSlotValidations('XAUUSD', cleanSlots);
  assert.equal(approved.status, 'APPROVED');
  assert.ok(approved.slots.every((s) => s.actionRequired === 'OK'));

  // 2. Price deviation > 20% in one slot triggers hard REJECTED even if AI flagged MATCH
  const badPrice = cleanSlots.map((s) =>
    s.timeframe === '15M' ? { ...s, approxPrice: 1.085 } : s
  );
  const priceRejected = evaluateSlotValidations('XAUUSD', badPrice, { '15M': true });
  assert.equal(priceRejected.status, 'REJECTED');
  assert.equal(priceRejected.slots.find((s) => s.timeframe === '15M')?.actionRequired, 'REPLACE');

  // 3. Stale chart timestamp cannot be bypassed by confirmation
  const stale = cleanSlots.map((s) =>
    s.timeframe === '4H' ? { ...s, recencyStatus: 'STALE' as const, visibleTimestamp: '2024-02-01' } : s
  );
  const staleRes = evaluateSlotValidations('XAUUSD', stale, { '4H': true });
  assert.equal(staleRes.status, 'REJECTED');
  assert.equal(staleRes.slots.find((s) => s.timeframe === '4H')?.actionRequired, 'REPLACE');

  // 4. Uncertain label triggers NEEDS_CONFIRMATION (never silently guesses), then approves once confirmed
  const uncertain = cleanSlots.map((s) =>
    s.timeframe === '5M'
      ? {
          ...s,
          detectedInstrument: 'UNCERTAIN',
          instrumentMatch: 'UNCERTAIN' as const,
          labelsReadable: false,
        }
      : s
  );
  const needsConfirm = evaluateSlotValidations('XAUUSD', uncertain);
  assert.equal(needsConfirm.status, 'NEEDS_CONFIRMATION');
  assert.equal(needsConfirm.slots.find((s) => s.timeframe === '5M')?.actionRequired, 'CONFIRM_UNCERTAIN');

  const afterConfirm = evaluateSlotValidations('XAUUSD', uncertain, { '5M': true });
  assert.equal(afterConfirm.status, 'APPROVED');
});

test('calculatePositionSize blocks trades whose minimum lot exceeds user risk limit', () => {
  const blocked = calculatePositionSize({
    instrument: 'XAUUSD',
    marketCategory: 'XAUUSD',
    accountBalance: 200,
    accountCurrency: 'USD',
    riskPercent: 1, // $2.00 max risk
    entryPrice: 2650,
    stopLoss: 2640, // $10 stop distance
    tp1: 2660,
    tp2: 2670,
    tp3: 2685,
    contractSize: 100, // Standard lot (0.01 min = $1/pt => $10 risk > $2 limit)
    minLotSize: 0.01,
    lotStep: 0.01,
  });

  assert.equal(blocked.minLotCheckPassed, false);
  assert.equal(blocked.recommendedLots, 0);
  assert.ok(blocked.minLotWarning && blocked.minLotWarning.includes('exceeding'));
});
