import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, Save, ShieldAlert } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import {
  BROKER_PRESETS,
  calculatePositionSize,
  formatCurrency,
  getInstrumentSpecification,
  SUPPORTED_INSTRUMENTS,
} from '../lib/riskEngine.ts';
import { updateUserProfile } from '../services/firestoreService.ts';
import type {
  AccountCurrency,
  BrokerAccountType,
  FxConversionRate,
  RiskCalculationResult,
  UserProfile,
} from '../types/trading.ts';

interface RiskCalculatorViewProps {
  profile: UserProfile;
}

export const RiskCalculatorView: React.FC<RiskCalculatorViewProps> = ({ profile }) => {
  const [instrument, setInstrument] = useState('XAUUSD');
  const [accountBalance, setAccountBalance] = useState(String(profile.accountBalance));
  const [accountCurrency, setAccountCurrency] = useState<AccountCurrency>(profile.accountCurrency);
  const [riskPercent, setRiskPercent] = useState(String(profile.defaultRiskPercent));
  const [brokerType, setBrokerType] = useState<BrokerAccountType>(profile.brokerAccountType);
  const [minLotSize, setMinLotSize] = useState(String(profile.defaultMinLotSize));
  const [maxLotSize, setMaxLotSize] = useState(String(profile.defaultMaxLotSize ?? 50));
  const [lotStep, setLotStep] = useState(String(profile.defaultLotStep));
  const [contractSize, setContractSize] = useState(() =>
    String(getInstrumentSpecification('XAUUSD', profile).contractSize)
  );

  const [entryPrice, setEntryPrice] = useState('3665.00');
  const [stopLoss, setStopLoss] = useState('3686.50');
  const [tp1, setTp1] = useState('3640.00');
  const [tp2, setTp2] = useState('3620.00');
  const [tp3, setTp3] = useState('3600.00');

  const [fxRate, setFxRate] = useState<FxConversionRate | null>(null);
  const [usdFxRate, setUsdFxRate] = useState<FxConversionRate | null>(null);
  const [serverResult, setServerResult] = useState<RiskCalculationResult | null>(null);
  const [verifyingServer, setVerifyingServer] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const [savingDefaults, setSavingDefaults] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const selectedSpec = useMemo(
    () => getInstrumentSpecification(instrument, profile),
    [instrument, profile]
  );

  useEffect(() => {
    setAccountBalance(String(profile.accountBalance));
    setAccountCurrency(profile.accountCurrency);
    setRiskPercent(String(profile.defaultRiskPercent));
    setBrokerType(profile.brokerAccountType);
    setMinLotSize(String(profile.defaultMinLotSize));
    setMaxLotSize(String(profile.defaultMaxLotSize ?? 50));
    setLotStep(String(profile.defaultLotStep));
    setContractSize(String(getInstrumentSpecification(instrument, profile).contractSize));
  }, [
    profile.uid,
    profile.updatedAt,
    profile.accountBalance,
    profile.accountCurrency,
    profile.defaultRiskPercent,
    profile.brokerAccountType,
    profile.defaultMinLotSize,
    profile.defaultMaxLotSize,
    profile.defaultLotStep,
    profile.xauContractSize,
    profile.forexContractSize,
    profile.nas100ContractSize,
    instrument,
  ]);

  // Fetch verified FX rate & compute server-verified risk calculation whenever inputs change
  const refreshServerCalculation = async () => {
    const user = auth.currentUser;
    setVerifyingServer(true);
    setServerError(null);

    try {
      const fxUrl = `/api/fx-rate?base=${encodeURIComponent(selectedSpec.profitCurrency)}&quote=${encodeURIComponent(accountCurrency)}`;
      const usdUrl = `/api/fx-rate?base=USD&quote=${encodeURIComponent(accountCurrency)}`;
      const [fxRes, usdRes] = await Promise.all([fetch(fxUrl), fetch(usdUrl)]);

      const fxPayload = (await fxRes.json()) as FxConversionRate;
      const usdPayload = (await usdRes.json()) as FxConversionRate;
      setFxRate(fxPayload);
      setUsdFxRate(usdPayload);

      if (user) {
        const idToken = await user.getIdToken();
        const calcRes = await fetch('/api/risk/calculate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            instrument,
            accountBalance: Number(accountBalance),
            accountCurrency,
            riskPercent: Number(riskPercent),
            entryPrice: Number(entryPrice),
            stopLoss: Number(stopLoss),
            tp1: Number(tp1) || undefined,
            tp2: Number(tp2) || undefined,
            tp3: Number(tp3) || undefined,
            contractSize: Number(contractSize),
            minLotSize: Number(minLotSize),
            maxLotSize: Number(maxLotSize),
            lotStep: Number(lotStep),
          }),
        });
        if (calcRes.ok) {
          const verified = (await calcRes.json()) as RiskCalculationResult;
          setServerResult(verified);
        }
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Could not fetch verified FX rate.');
    } finally {
      setVerifyingServer(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshServerCalculation();
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    instrument,
    selectedSpec.profitCurrency,
    accountBalance,
    accountCurrency,
    riskPercent,
    entryPrice,
    stopLoss,
    tp1,
    tp2,
    tp3,
    contractSize,
    minLotSize,
    maxLotSize,
    lotStep,
  ]);

  const handleInstrumentChange = (sym: string) => {
    setInstrument(sym);
    const meta = SUPPORTED_INSTRUMENTS.find((i) => i.symbol === sym);
    if (!meta) return;

    const preset = BROKER_PRESETS[brokerType];
    if (meta.category === 'XAUUSD') {
      setContractSize(String(preset.xauContractSize));
      setEntryPrice('3665.00');
      setStopLoss('3686.50');
      setTp1('3640.00');
      setTp2('3620.00');
      setTp3('3600.00');
    } else if (meta.category === 'NAS100') {
      setContractSize(String(preset.nas100ContractSize));
      setEntryPrice('20850.0');
      setStopLoss('20810.0');
      setTp1('20910.0');
      setTp2('20970.0');
      setTp3('21050.0');
    } else if (sym.includes('JPY')) {
      setContractSize(String(preset.forexContractSize));
      setEntryPrice('152.400');
      setStopLoss('152.100');
      setTp1('152.850');
      setTp2('153.300');
      setTp3('153.900');
    } else {
      setContractSize(String(preset.forexContractSize));
      setEntryPrice('1.08500');
      setStopLoss('1.08300');
      setTp1('1.08800');
      setTp2('1.09100');
      setTp3('1.09500');
    }
  };

  const handleBrokerPresetChange = (type: BrokerAccountType) => {
    setBrokerType(type);
    const preset = BROKER_PRESETS[type];
    setMinLotSize(String(preset.minLotSize));
    setMaxLotSize(String(preset.maxLotSize));
    setLotStep(String(preset.lotStep));
    if (selectedSpec.category === 'XAUUSD') setContractSize(String(preset.xauContractSize));
    else if (selectedSpec.category === 'NAS100') setContractSize(String(preset.nas100ContractSize));
    else setContractSize(String(preset.forexContractSize));
  };

  // Immediate deterministic local mirror while server check runs, overridden cleanly by serverResult
  const localPreview = useMemo(() => {
    return calculatePositionSize({
      instrument,
      marketCategory: selectedSpec.category,
      accountBalance: Number(accountBalance),
      accountCurrency,
      riskPercent: Number(riskPercent),
      entryPrice: Number(entryPrice),
      stopLoss: Number(stopLoss),
      tp1: Number(tp1) || undefined,
      tp2: Number(tp2) || undefined,
      tp3: Number(tp3) || undefined,
      contractSize: Number(contractSize),
      minLotSize: Number(minLotSize),
      maxLotSize: Number(maxLotSize),
      lotStep: Number(lotStep),
      profitCurrency: selectedSpec.profitCurrency,
      marginCurrency: selectedSpec.marginCurrency,
      fxConversion: fxRate,
      usdToAccountFx: usdFxRate,
    });
  }, [
    instrument,
    selectedSpec,
    accountBalance,
    accountCurrency,
    riskPercent,
    entryPrice,
    stopLoss,
    tp1,
    tp2,
    tp3,
    contractSize,
    minLotSize,
    maxLotSize,
    lotStep,
    fxRate,
    usdFxRate,
  ]);

  const calc = serverResult || localPreview;

  const sensitivityRows = useMemo(() => {
    return [0.25, 0.5, 1.0, 2.0, 5.0].map((pct) => ({
      pct,
      res: calculatePositionSize({
        instrument,
        marketCategory: selectedSpec.category,
        accountBalance: Number(accountBalance),
        accountCurrency,
        riskPercent: pct,
        entryPrice: Number(entryPrice),
        stopLoss: Number(stopLoss),
        contractSize: Number(contractSize),
        minLotSize: Number(minLotSize),
        maxLotSize: Number(maxLotSize),
        lotStep: Number(lotStep),
        profitCurrency: selectedSpec.profitCurrency,
        marginCurrency: selectedSpec.marginCurrency,
        fxConversion: fxRate,
        usdToAccountFx: usdFxRate,
      }),
    }));
  }, [
    instrument,
    selectedSpec,
    accountBalance,
    accountCurrency,
    entryPrice,
    stopLoss,
    contractSize,
    minLotSize,
    maxLotSize,
    lotStep,
    fxRate,
    usdFxRate,
  ]);

  const handleSaveProfileDefaults = async () => {
    setSavingDefaults(true);
    setSaveNotice(null);
    try {
      const preset = BROKER_PRESETS[brokerType];
      await updateUserProfile(profile.uid, {
        accountBalance: Math.max(1, Number(accountBalance) || 1500),
        accountCurrency,
        defaultRiskPercent: Math.max(0.1, Math.min(10, Number(riskPercent) || 1)),
        brokerName: brokerType === 'RCG Markets' ? 'RCG Markets' : profile.brokerName,
        brokerAccountType: brokerType,
        defaultMinLotSize: Math.max(0.001, Number(minLotSize) || 0.01),
        defaultMaxLotSize: Math.max(0.01, Number(maxLotSize) || 50),
        defaultLotStep: Math.max(0.001, Number(lotStep) || 0.01),
        xauContractSize:
          selectedSpec.category === 'XAUUSD' ? Number(contractSize) || preset.xauContractSize : profile.xauContractSize,
        forexContractSize:
          selectedSpec.category === 'FOREX' ? Number(contractSize) || preset.forexContractSize : profile.forexContractSize,
        nas100ContractSize:
          selectedSpec.category === 'NAS100' ? Number(contractSize) || preset.nas100ContractSize : profile.nas100ContractSize,
      });
      setSaveNotice('Saved risk defaults and broker specs to your profile.');
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : 'Failed to save defaults.');
    } finally {
      setSavingDefaults(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Input Controls */}
        <section className="lg:col-span-7 bunny-surface rounded-2xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Server-Verified Position Sizing Engine
              </h2>
              <p className="text-xs text-slate-400">
                Uses verified instrument contracts, live FX rates, floor volume rounding, and strict minimum-lot protection.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveProfileDefaults()}
              disabled={savingDefaults}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-blue-500/35 bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingDefaults ? 'Saving...' : 'Save as Account Default'}</span>
            </button>
          </div>

          {saveNotice && (
            <div className="text-xs text-teal-300 bg-teal-500/10 border border-teal-500/25 rounded-xl px-3.5 py-2.5">
              {saveNotice}
            </div>
          )}

          {/* Account & Risk Limit */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Account Balance</span>
              <input
                type="number"
                step="any"
                min="1"
                value={accountBalance}
                onChange={(e) => setAccountBalance(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2.5 font-mono text-white focus:outline-none focus:border-blue-500"
              />
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Account Currency</span>
              <select
                value={accountCurrency}
                onChange={(e) => setAccountCurrency(e.target.value as AccountCurrency)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-blue-500"
              >
                {(['ZAR', 'USD', 'EUR', 'GBP', 'JPY'] as AccountCurrency[]).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Max Risk Limit (%)</span>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="10"
                value={riskPercent}
                onChange={(e) => setRiskPercent(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2.5 font-mono text-teal-300 focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>

          <div className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
            Note: The 1.0% default is a configurable risk limit, not a recommendation to risk 1% on every trade.
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Market Instrument</span>
              <select
                value={instrument}
                onChange={(e) => handleInstrumentChange(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-blue-500"
              >
                {SUPPORTED_INSTRUMENTS.map((i) => (
                  <option key={i.symbol} value={i.symbol}>
                    {i.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Broker Specification Preset</span>
              <select
                value={brokerType}
                onChange={(e) => handleBrokerPresetChange(e.target.value as BrokerAccountType)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-blue-500"
              >
                {(Object.keys(BROKER_PRESETS) as BrokerAccountType[]).map((key) => (
                  <option key={key} value={key}>
                    {BROKER_PRESETS[key].label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Contract Size (1.0 lot)</span>
              <input
                type="number"
                step="any"
                value={contractSize}
                onChange={(e) => setContractSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Min Volume</span>
              <input
                type="number"
                step="0.001"
                value={minLotSize}
                onChange={(e) => setMinLotSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Max Volume</span>
              <input
                type="number"
                step="1"
                value={maxLotSize}
                onChange={(e) => setMaxLotSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Volume Step</span>
              <input
                type="number"
                step="0.001"
                value={lotStep}
                onChange={(e) => setLotStep(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>

          <div className="text-[11px] text-slate-400 font-mono">
            Symbol Specs: Profit Currency {calc.profitCurrency} · Margin Currency {calc.marginCurrency} · {selectedSpec.verifiedSource}
          </div>

          {/* Trade Prices */}
          <div className="pt-3 border-t border-white/[0.06] grid grid-cols-2 sm:grid-cols-5 gap-3">
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Entry Price</span>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-blue-300 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">Stop Loss</span>
              <input
                type="number"
                step="any"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-rose-400 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">TP 1</span>
              <input
                type="number"
                step="any"
                value={tp1}
                onChange={(e) => setTp1(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-teal-300 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">TP 2</span>
              <input
                type="number"
                step="any"
                value={tp2}
                onChange={(e) => setTp2(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-teal-300 focus:outline-none focus:border-blue-500"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="text-slate-300 block">TP 3</span>
              <input
                type="number"
                step="any"
                value={tp3}
                onChange={(e) => setTp3(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-violet-300 focus:outline-none focus:border-blue-500"
              />
            </label>
          </div>
        </section>

        {/* Live Server-Verified Position Output */}
        <section className="lg:col-span-5 bunny-surface-elevated rounded-2xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.07]">
              <div>
                <div className="text-xs text-slate-400 flex items-center gap-2">
                  <span>Permissible Position Size</span>
                  <button
                    type="button"
                    onClick={() => void refreshServerCalculation()}
                    title="Refresh verified FX rate & server risk calculation"
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${verifyingServer ? 'animate-spin text-blue-400' : ''}`} />
                  </button>
                </div>
                <div className="font-mono text-4xl font-bold text-white mt-1">
                  {calc.minLotCheckPassed ? `${calc.recommendedLots.toFixed(2)} lots` : '0.00 lots'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Max Risk Budget</div>
                <div className="font-mono text-lg font-semibold text-teal-300 mt-1">
                  {formatCurrency(calc.maxAllowedRiskAmount, accountCurrency)}
                </div>
                {calc.maxAllowedRiskUsd > 0 && accountCurrency !== 'USD' && (
                  <div className="font-mono text-[11px] text-slate-400">
                    (${calc.maxAllowedRiskUsd.toFixed(2)} USD)
                  </div>
                )}
              </div>
            </div>

            {serverError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
                {serverError}
              </div>
            )}

            {calc.minLotCheckPassed ? (
              <div className="rounded-xl bg-teal-500/10 border border-teal-500/25 p-4 text-xs text-teal-200 flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0 mt-0.5" />
                <span>
                  Risk Limit Passed: {calc.recommendedLots.toFixed(2)} lots risks{' '}
                  <strong className="font-mono">${calc.actualRiskUsd.toFixed(2)} USD</strong> /{' '}
                  <strong className="font-mono">{formatCurrency(calc.actualRiskAmount, accountCurrency)}</strong> (
                  <strong className="font-mono">{calc.actualRiskPercent.toFixed(2)}%</strong> of balance).
                </span>
              </div>
            ) : (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs text-rose-200 flex items-start gap-2.5">
                {calc.conversionAvailable ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="font-semibold text-rose-100">{calc.noTradeStatus || 'NO TRADE'}</div>
                  <p>{calc.minLotWarning}</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-[#070B16] border border-white/[0.06] rounded-xl p-3.5">
                <div className="text-slate-400">Risk in USD ({calc.minLotCheckPassed ? `${calc.recommendedLots.toFixed(2)} lots` : `at ${minLotSize} min`})</div>
                <div className="font-mono text-base font-semibold text-white mt-1">
                  ${(calc.minLotCheckPassed ? calc.actualRiskUsd : calc.riskUsdAtMinLot).toFixed(2)} USD
                </div>
              </div>
              <div className="bg-[#070B16] border border-white/[0.06] rounded-xl p-3.5">
                <div className="text-slate-400">Risk in {accountCurrency} ({calc.minLotCheckPassed ? `${calc.recommendedLots.toFixed(2)} lots` : `at ${minLotSize} min`})</div>
                <div className="font-mono text-base font-semibold text-white mt-1">
                  {calc.conversionAvailable
                    ? formatCurrency(calc.minLotCheckPassed ? calc.actualRiskAmount : calc.riskAtMinLot, accountCurrency)
                    : 'Blocked'}
                </div>
                <div className="font-mono text-[11px] text-slate-400">
                  {calc.conversionAvailable
                    ? `${(calc.minLotCheckPassed ? calc.actualRiskPercent : calc.riskPercentAtMinLot).toFixed(2)}% of balance`
                    : 'No verified FX'}
                </div>
              </div>
              <div className="bg-[#070B16] border border-white/[0.06] rounded-xl p-3.5">
                <div className="text-slate-400">Stop Distance</div>
                <div className="font-mono text-base font-semibold text-white mt-1">
                  {calc.stopDistanceUnits.toFixed(2)} {calc.unitLabel}
                </div>
              </div>
              <div className="bg-[#070B16] border border-white/[0.06] rounded-xl p-3.5">
                <div className="text-slate-400">TP1 / TP2 / TP3 R:R</div>
                <div className="font-mono text-sm font-semibold text-teal-300 mt-1">
                  {calc.projectedTp1PnL !== undefined ? formatCurrency(calc.projectedTp1PnL, accountCurrency) : '—'} ·{' '}
                  {calc.riskToRewardTp2 ? `1:${calc.riskToRewardTp2}` : '—'}
                </div>
              </div>
            </div>

            {/* Verified Exchange Rate Metadata */}
            <div className="rounded-xl bg-[#070B16] border border-white/[0.06] p-3.5 text-[11px] space-y-1 text-slate-300">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Exchange Rate</span>
                <span className="font-mono text-white">
                  {calc.conversionAvailable && calc.fxRateUsed
                    ? `${calc.fxRatePair} = ${calc.fxRateUsed.toFixed(4)}`
                    : 'Unavailable'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">FX Source</span>
                <span className="text-slate-200 truncate max-w-[220px]">{calc.fxRateSource || 'Unavailable'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Rate Timestamp</span>
                <span className="font-mono text-slate-300">{calc.fxRateTimestamp ? calc.fxRateTimestamp.replace('T', ' ').slice(0, 19) + ' UTC' : '—'}</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Risk Percentage Sensitivity Table */}
      <section className="bunny-surface rounded-2xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Risk Allocation Comparison ({instrument} · {contractSize} contract)
          </h3>
          <p className="text-xs text-slate-400">
            Compare exact floor-rounded lot sizes and compliance across risk tiers (before trading costs)
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Risk Cap</th>
                <th className="py-2.5 pr-4 font-medium text-right">Max Budget</th>
                <th className="py-2.5 pr-4 font-medium text-right">Permissible Lots</th>
                <th className="py-2.5 pr-4 font-medium text-right">Risk (USD)</th>
                <th className="py-2.5 pr-4 font-medium text-right">Risk ({accountCurrency})</th>
                <th className="py-2.5 font-medium text-right">Guardrail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {sensitivityRows.map(({ pct, res }) => (
                <tr key={pct} className="hover:bg-white/[0.02]">
                  <td className="py-3 pr-4 font-mono text-white">{pct.toFixed(2)}%</td>
                  <td className="py-3 pr-4 text-right font-mono text-slate-300">
                    {formatCurrency(res.maxAllowedRiskAmount, accountCurrency)}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono font-semibold text-white">
                    {res.minLotCheckPassed ? res.recommendedLots.toFixed(2) : '0.00'}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono text-slate-300">
                    {res.minLotCheckPassed ? `$${res.actualRiskUsd.toFixed(2)}` : `$${res.riskUsdAtMinLot.toFixed(2)} (min lot)`}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono text-slate-300">
                    {res.conversionAvailable
                      ? formatCurrency(res.minLotCheckPassed ? res.actualRiskAmount : res.riskAtMinLot, accountCurrency)
                      : 'Blocked'}
                  </td>
                  <td className="py-3 text-right">
                    <span className={res.minLotCheckPassed ? 'text-teal-300' : 'text-rose-400'}>
                      {res.minLotCheckPassed ? 'Compliant' : 'NO TRADE (Exceeds Limit)'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
