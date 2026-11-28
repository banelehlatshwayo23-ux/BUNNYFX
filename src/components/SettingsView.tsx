import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CheckCircle2, RotateCcw, Save, ShieldAlert } from 'lucide-react';
import { BROKER_PRESETS, RCG_VERIFIED_INSTRUMENT_SPECS } from '../lib/riskEngine.ts';
import { updateUserProfile } from '../services/firestoreService.ts';
import type {
  AccountCurrency,
  BrokerAccountType,
  UserProfile,
} from '../types/trading.ts';

interface SettingsViewProps {
  profile: UserProfile;
}

interface IntegrationItem {
  configured: boolean;
  label: string;
  status: string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ profile }) => {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [accountBalance, setAccountBalance] = useState(String(profile.accountBalance));
  const [accountCurrency, setAccountCurrency] = useState<AccountCurrency>(profile.accountCurrency);
  const [defaultRiskPercent, setDefaultRiskPercent] = useState(String(profile.defaultRiskPercent));
  const [brokerName, setBrokerName] = useState(profile.brokerName);
  const [brokerAccountType, setBrokerAccountType] = useState<BrokerAccountType>(profile.brokerAccountType);
  const [defaultMinLotSize, setDefaultMinLotSize] = useState(String(profile.defaultMinLotSize));
  const [defaultMaxLotSize, setDefaultMaxLotSize] = useState(String(profile.defaultMaxLotSize ?? 50));
  const [defaultLotStep, setDefaultLotStep] = useState(String(profile.defaultLotStep));
  const [xauContractSize, setXauContractSize] = useState(String(profile.xauContractSize));
  const [forexContractSize, setForexContractSize] = useState(String(profile.forexContractSize));
  const [nas100ContractSize, setNas100ContractSize] = useState(String(profile.nas100ContractSize));

  const [cashFlowAmount, setCashFlowAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<Record<string, IntegrationItem> | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setAccountBalance(String(profile.accountBalance));
    setAccountCurrency(profile.accountCurrency);
    setDefaultRiskPercent(String(profile.defaultRiskPercent));
    setBrokerName(profile.brokerName);
    setBrokerAccountType(profile.brokerAccountType);
    setDefaultMinLotSize(String(profile.defaultMinLotSize));
    setDefaultMaxLotSize(String(profile.defaultMaxLotSize ?? 50));
    setDefaultLotStep(String(profile.defaultLotStep));
    setXauContractSize(String(profile.xauContractSize));
    setForexContractSize(String(profile.forexContractSize));
    setNas100ContractSize(String(profile.nas100ContractSize));
  }, [
    profile.uid,
    profile.updatedAt,
    profile.displayName,
    profile.accountBalance,
    profile.accountCurrency,
    profile.defaultRiskPercent,
    profile.brokerName,
    profile.brokerAccountType,
    profile.defaultMinLotSize,
    profile.defaultMaxLotSize,
    profile.defaultLotStep,
    profile.xauContractSize,
    profile.forexContractSize,
    profile.nas100ContractSize,
  ]);

  useEffect(() => {
    fetch('/api/integrations')
      .then((res) => res.json())
      .then((data: Record<string, IntegrationItem>) => setIntegrations(data))
      .catch(() => setIntegrations(null));
  }, []);

  const applyPreset = (type: BrokerAccountType) => {
    setBrokerAccountType(type);
    const p = BROKER_PRESETS[type];
    if (type === 'RCG Markets') {
      setBrokerName('RCG Markets');
    }
    setDefaultMinLotSize(String(p.minLotSize));
    setDefaultMaxLotSize(String(p.maxLotSize));
    setDefaultLotStep(String(p.lotStep));
    setXauContractSize(String(p.xauContractSize));
    setForexContractSize(String(p.forexContractSize));
    setNas100ContractSize(String(p.nas100ContractSize));
  };

  const applyRcgRecommendedAccount = () => {
    setBrokerName('RCG Markets');
    setBrokerAccountType('RCG Markets');
    setAccountCurrency('ZAR');
    setAccountBalance('1500');
    setDefaultRiskPercent('1');
    setDefaultMinLotSize('0.01');
    setDefaultMaxLotSize('50');
    setDefaultLotStep('0.01');
    setXauContractSize('100');
    setForexContractSize('100000');
    setNas100ContractSize('1');
    setStatusMsg('Loaded RCG Markets ZAR (R1,500) defaults and verified 100 oz XAUUSD specs. Click Save Settings to persist.');
  };

  const handleCashFlow = async (kind: 'deposit' | 'withdrawal') => {
    const delta = Number(cashFlowAmount);
    if (!Number.isFinite(delta) || delta <= 0) {
      setStatusMsg('Enter a positive amount to record a deposit or withdrawal.');
      return;
    }
    const current = Number(accountBalance) || 0;
    const nextBalance = kind === 'deposit' ? current + delta : current - delta;
    if (nextBalance < 1) {
      setStatusMsg('Withdrawal cannot reduce account balance below 1.');
      return;
    }
    setAccountBalance(String(Number(nextBalance.toFixed(2))));
    setCashFlowAmount('');
    setSaving(true);
    setStatusMsg(null);
    try {
      await updateUserProfile(profile.uid, { accountBalance: Number(nextBalance.toFixed(2)) });
      setStatusMsg(
        `Updated account balance after ${kind}: ${accountCurrency} ${nextBalance.toFixed(2)}.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to update balance.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await updateUserProfile(profile.uid, {
        displayName,
        accountBalance: Number(accountBalance),
        accountCurrency,
        defaultRiskPercent: Number(defaultRiskPercent),
        brokerName,
        brokerAccountType,
        defaultMinLotSize: Number(defaultMinLotSize),
        defaultMaxLotSize: Number(defaultMaxLotSize),
        defaultLotStep: Number(defaultLotStep),
        xauContractSize: Number(xauContractSize),
        forexContractSize: Number(forexContractSize),
        nas100ContractSize: Number(nas100ContractSize),
      });
      setStatusMsg('Account, risk limits, and broker specifications saved.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const xauMismatchWarning = Number(xauContractSize) !== 100;

  return (
    <div className="space-y-6 max-w-5xl">
      <form onSubmit={handleSave} className="bunny-surface rounded-2xl p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white">
              Account &amp; Risk Configuration
            </h2>
            <p className="text-xs text-slate-400">
              Private account balance, configurable risk cap, and verified per-instrument broker specifications used by the server risk engine.
            </p>
          </div>
          <button
            type="button"
            onClick={applyRcgRecommendedAccount}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-teal-500/35 bg-teal-500/10 hover:bg-teal-500/20 text-teal-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load RCG Markets (ZAR · R1,500)</span>
          </button>
        </div>

        {/* Risk limit advisory */}
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <span>
            <strong>Risk Limit Advisory:</strong> The default <span className="font-mono">1.0%</span> setting is a configurable maximum risk cap per trade, not a recommendation to risk 1% on every setup. Smaller risk limits or skipping setups below minimum lot size preserve small accounts.
          </span>
        </div>

        {xauMismatchWarning && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>
              <strong>Warning:</strong> Your XAUUSD contract size is currently set to <span className="font-mono">{xauContractSize}</span> oz/lot. Verified RCG Markets MT5 XAUUSD accounts use <strong className="font-mono">100</strong> oz/lot.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="space-y-1.5">
            <span className="text-slate-300 block">Trader Display Name</span>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-blue-500"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-slate-300 block">Broker</span>
            <input
              type="text"
              required
              value={brokerName}
              onChange={(e) => setBrokerName(e.target.value)}
              className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-blue-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
          <label className="space-y-1.5">
            <span className="text-slate-300 block">Account Balance</span>
            <input
              type="number"
              step="any"
              min="1"
              required
              value={accountBalance}
              onChange={(e) => setAccountBalance(e.target.value)}
              className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3.5 py-2.5 font-mono text-white"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-slate-300 block">Account Currency</span>
            <select
              value={accountCurrency}
              onChange={(e) => setAccountCurrency(e.target.value as AccountCurrency)}
              className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-white"
            >
              {(['ZAR', 'USD', 'EUR', 'GBP', 'JPY'] as AccountCurrency[]).map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5">
            <span className="text-slate-300 block">Max Risk Limit (%)</span>
            <input
              type="number"
              step="0.1"
              min="0.1"
              max="10"
              required
              value={defaultRiskPercent}
              onChange={(e) => setDefaultRiskPercent(e.target.value)}
              className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3.5 py-2.5 font-mono text-teal-300"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-slate-300 block">Broker Spec Tier</span>
            <select
              value={brokerAccountType}
              onChange={(e) => applyPreset(e.target.value as BrokerAccountType)}
              className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3.5 py-2.5 text-white"
            >
              {(Object.keys(BROKER_PRESETS) as BrokerAccountType[]).map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>

        {/* Deposits & Withdrawals Balance Updater */}
        <div className="rounded-xl bg-[#070B16] border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-medium text-white">Adjust Balance for Deposits &amp; Withdrawals</div>
            <div className="text-slate-400">
              Record a deposit or withdrawal in {accountCurrency} to immediately update your persisted equity baseline.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              step="any"
              min="0.01"
              placeholder={`Amount (${accountCurrency})`}
              value={cashFlowAmount}
              onChange={(e) => setCashFlowAmount(e.target.value)}
              className="w-32 bg-[#0B1224] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCashFlow('deposit')}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-teal-500/15 border border-teal-500/35 text-teal-200 hover:bg-teal-500/25 cursor-pointer whitespace-nowrap"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Deposit</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCashFlow('withdrawal')}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 hover:bg-rose-500/25 cursor-pointer whitespace-nowrap"
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>Withdraw</span>
            </button>
          </div>
        </div>

        {/* Instrument Broker Specifications */}
        <div className="space-y-3 pt-2 border-t border-white/[0.06]">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Instrument Contract Specifications</h3>
              <p className="text-xs text-slate-400">
                Each market class maintains its own contract size. XAUUSD specifications never override Forex or NAS100.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 text-xs">
            <label className="space-y-1.5">
              <span className="text-slate-300 block">Min Volume (lots)</span>
              <input
                type="number"
                step="0.001"
                required
                value={defaultMinLotSize}
                onChange={(e) => setDefaultMinLotSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-slate-300 block">Max Volume (lots)</span>
              <input
                type="number"
                step="1"
                required
                value={defaultMaxLotSize}
                onChange={(e) => setDefaultMaxLotSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-slate-300 block">Volume Step</span>
              <input
                type="number"
                step="0.001"
                required
                value={defaultLotStep}
                onChange={(e) => setDefaultLotStep(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-slate-300 block">XAUUSD (oz/lot)</span>
              <input
                type="number"
                step="any"
                required
                value={xauContractSize}
                onChange={(e) => setXauContractSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-teal-300"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-slate-300 block">Forex (units/lot)</span>
              <input
                type="number"
                step="any"
                required
                value={forexContractSize}
                onChange={(e) => setForexContractSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-slate-300 block">NAS100 (pts/lot)</span>
              <input
                type="number"
                step="any"
                required
                value={nas100ContractSize}
                onChange={(e) => setNas100ContractSize(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
              />
            </label>
          </div>

          <div className="overflow-x-auto rounded-xl border border-white/[0.06] bg-[#070B16]">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] text-slate-400">
                  <th className="py-2.5 px-3 font-medium">Instrument</th>
                  <th className="py-2.5 px-3 font-medium">Contract Size</th>
                  <th className="py-2.5 px-3 font-medium">Min / Max / Step</th>
                  <th className="py-2.5 px-3 font-medium">Profit Currency</th>
                  <th className="py-2.5 px-3 font-medium">Margin Currency</th>
                  <th className="py-2.5 px-3 font-medium">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-slate-300 font-mono">
                <tr>
                  <td className="py-2.5 px-3 text-white font-semibold">XAUUSD</td>
                  <td className="py-2.5 px-3 text-teal-300">{xauContractSize} oz</td>
                  <td className="py-2.5 px-3">{defaultMinLotSize} / {defaultMaxLotSize} / {defaultLotStep}</td>
                  <td className="py-2.5 px-3">{RCG_VERIFIED_INSTRUMENT_SPECS.XAUUSD.profitCurrency}</td>
                  <td className="py-2.5 px-3">{RCG_VERIFIED_INSTRUMENT_SPECS.XAUUSD.marginCurrency}</td>
                  <td className="py-2.5 px-3 font-sans text-slate-400">RCG Markets MT5 Verified</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-white font-semibold">Forex Pairs</td>
                  <td className="py-2.5 px-3">{forexContractSize} units</td>
                  <td className="py-2.5 px-3">{defaultMinLotSize} / {defaultMaxLotSize} / {defaultLotStep}</td>
                  <td className="py-2.5 px-3">Quote CCY</td>
                  <td className="py-2.5 px-3">Base CCY</td>
                  <td className="py-2.5 px-3 font-sans text-slate-400">Independent Forex Spec</td>
                </tr>
                <tr>
                  <td className="py-2.5 px-3 text-white font-semibold">NAS100 / US100</td>
                  <td className="py-2.5 px-3">{nas100ContractSize} contract</td>
                  <td className="py-2.5 px-3">{defaultMinLotSize} / {defaultMaxLotSize} / {defaultLotStep}</td>
                  <td className="py-2.5 px-3">USD</td>
                  <td className="py-2.5 px-3">USD</td>
                  <td className="py-2.5 px-3 font-sans text-slate-400">Independent Index Spec</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
          <div className="text-xs text-teal-300">{statusMsg || ''}</div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      {/* External Integration & Credential Transparency */}
      <section className="bunny-surface rounded-2xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">
            Connected Services &amp; External Credentials
          </h3>
          <p className="text-xs text-slate-400">
            BUNNY FX separates verified live FX conversion and server-side AI analysis from external broker auto-execution credentials.
          </p>
        </div>

        {integrations ? (
          <div className="divide-y divide-white/[0.06]">
            {Object.entries(integrations).map(([key, item]) => (
              <div key={key} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5 font-medium text-white">
                  {item.configured ? (
                    <CheckCircle2 className="w-4 h-4 text-teal-300 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
                  )}
                  <span>{item.label}</span>
                </div>
                <span className={item.configured ? 'text-teal-300' : 'text-amber-300'}>
                  {item.status}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-400">Checking integration status...</p>
        )}
      </section>
    </div>
  );
};
