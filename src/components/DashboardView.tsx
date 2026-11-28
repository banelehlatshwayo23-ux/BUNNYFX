import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Calculator,
  Layers,
  ScanSearch,
  ShieldCheck,
} from 'lucide-react';
import type { AppSection } from './Sidebar.tsx';
import type {
  ChartAnalysis,
  JournalEntry,
  TradeOpportunity,
  UserProfile,
} from '../types/trading.ts';
import { formatCurrency } from '../lib/riskEngine.ts';
import { EquityCurveChart } from './VisualCharts.tsx';

interface DashboardViewProps {
  profile: UserProfile;
  analyses: ChartAnalysis[];
  opportunities: TradeOpportunity[];
  journalEntries: JournalEntry[];
  onNavigate: (section: AppSection) => void;
  onSelectAnalysis?: (analysis: ChartAnalysis) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  analyses,
  opportunities,
  journalEntries,
  onNavigate,
}) => {
  const [heroImgBroken, setHeroImgBroken] = useState(false);
  const [instrumentFilter, setInstrumentFilter] = useState<string>('ALL');

  const availableInstruments = useMemo(() => {
    const set = new Set<string>([
      ...analyses.map((a) => a.instrument),
      ...opportunities.map((o) => o.instrument),
      ...journalEntries.map((j) => j.instrument),
    ]);
    return Array.from(set).sort();
  }, [analyses, opportunities, journalEntries]);

  const scopedAnalyses = useMemo(
    () => (instrumentFilter === 'ALL' ? analyses : analyses.filter((a) => a.instrument === instrumentFilter)),
    [analyses, instrumentFilter]
  );

  const metrics = useMemo(() => {
    const scopedEntries =
      instrumentFilter === 'ALL'
        ? journalEntries
        : journalEntries.filter((e) => e.instrument === instrumentFilter);
    const scopedOpps =
      instrumentFilter === 'ALL'
        ? opportunities
        : opportunities.filter((o) => o.instrument === instrumentFilter);

    const closed = scopedEntries.filter((e) => e.status === 'WIN' || e.status === 'LOSS' || e.status === 'BREAKEVEN');
    const wins = closed.filter((e) => e.status === 'WIN');
    const netPnL = closed.reduce((acc, e) => acc + (e.realizedPnL || 0), 0);
    const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : 0;
    const activeOpps = scopedOpps.filter((o) => o.status === 'ACTIVE');
    const openTrades = scopedEntries.filter((e) => e.status === 'OPEN');

    // Build chronological equity curve starting from profile.accountBalance - netPnL (initial baseline)
    const sortedClosed = [...closed].reverse();
    let runningEquity = Math.max(0, profile.accountBalance - netPnL);
    const equityPoints = [
      { label: 'Start', equity: runningEquity, pnl: 0 },
      ...sortedClosed.map((entry, idx) => {
        runningEquity += entry.realizedPnL || 0;
        return {
          label: `${entry.instrument} #${idx + 1}`,
          equity: runningEquity,
          pnl: entry.realizedPnL || 0,
        };
      }),
    ];

    return {
      closedCount: closed.length,
      netPnL,
      winRate,
      activeOpps,
      openTrades,
      equityPoints,
    };
  }, [journalEntries, opportunities, instrumentFilter, profile.accountBalance]);

  const maxRiskCurrency = (profile.accountBalance * profile.defaultRiskPercent) / 100;

  return (
    <div className="space-y-8">
      {/* Hero Launch Card */}
      <section className="bunny-surface-elevated rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-3">
            <div className="text-xs font-medium text-teal-300">
              BUNNY FX · Multi-Timeframe Intelligence Workspace
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white leading-tight max-w-xl" style={{ textWrap: 'balance' }}>
              Analyze 4H, 1H, 15M &amp; 5M market structure in one unified pass.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
              Lock one instrument (XAUUSD, Forex pairs, or NAS100) and upload its four timeframe screenshots. The Bunny Intelligence Engine validates consistency, ranks up to two conditional setups, and sizes every position strictly within your {profile.defaultRiskPercent.toFixed(2)}% risk cap.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('new-analysis')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <ScanSearch className="w-4 h-4" />
              <span>Run 4-Chart Analysis</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('risk-calculator')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/[0.12] hover:bg-white/[0.05] text-slate-200 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Calculator className="w-4 h-4 text-teal-300" />
              <span>Risk Calculator</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[200px] border-t lg:border-t-0 lg:border-l border-white/[0.07]">
          {!heroImgBroken ? (
            <img
              src="/src/assets/images/market_topology_backdrop_1795844843212.jpg"
              alt="Market liquidity topology backdrop"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgBroken(true)}
              className="w-full h-full object-cover lg:absolute lg:inset-0"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-blue-950/60 to-violet-950/40" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B1224]/85 via-transparent to-transparent" />
        </div>
      </section>

      {availableInstruments.length > 0 && (
        <div className="flex items-center justify-between gap-4">
          <div className="text-xs text-slate-400">
            Workspace Scope:{' '}
            <strong className="text-white">
              {instrumentFilter === 'ALL' ? 'All Instruments' : instrumentFilter}
            </strong>
          </div>
          <select
            aria-label="Filter dashboard by instrument"
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            className="bg-[#0B1224] border border-white/[0.1] rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="ALL">All Instruments</option>
            {availableInstruments.map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bunny-surface rounded-2xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Account Balance</div>
          <div className="font-mono text-2xl font-semibold text-white">
            {formatCurrency(profile.accountBalance, profile.accountCurrency)}
          </div>
          <div className="text-xs text-slate-400">
            Max Risk/Trade{' '}
            <span className="font-mono text-teal-300">
              {formatCurrency(maxRiskCurrency, profile.accountCurrency)}
            </span>{' '}
            ({profile.defaultRiskPercent.toFixed(2)}%)
          </div>
        </div>

        <div className="bunny-surface rounded-2xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Executed Net P&amp;L</div>
          <div
            className={`font-mono text-2xl font-semibold ${
              metrics.netPnL > 0 ? 'text-teal-300' : metrics.netPnL < 0 ? 'text-rose-400' : 'text-white'
            }`}
          >
            {metrics.netPnL >= 0 ? '+' : ''}
            {formatCurrency(metrics.netPnL, profile.accountCurrency)}
          </div>
          <div className="text-xs text-slate-400">
            {metrics.closedCount} closed · {metrics.openTrades.length} open
          </div>
        </div>

        <div className="bunny-surface rounded-2xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Journal Win Rate</div>
          <div className="font-mono text-2xl font-semibold text-white">
            {metrics.closedCount > 0 ? `${metrics.winRate.toFixed(1)}%` : '—'}
          </div>
          <div className="text-xs text-slate-400">
            Derived strictly from executed trades
          </div>
        </div>

        <div className="bunny-surface rounded-2xl p-5 space-y-2">
          <div className="text-xs text-slate-400">Active Opportunities</div>
          <div className="font-mono text-2xl font-semibold text-blue-300">
            {metrics.activeOpps.length}
          </div>
          <div className="text-xs text-slate-400">
            {scopedAnalyses.length} {instrumentFilter === 'ALL' ? 'total' : instrumentFilter} 4-chart analyses
          </div>
        </div>
      </section>

      {/* Equity Curve + Active Setups */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bunny-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Executed Equity Progression
              </h3>
              <p className="text-xs text-slate-400">
                Calculated from closed trades in your Trading Journal
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-300 hover:text-blue-200 cursor-pointer whitespace-nowrap"
            >
              <span>Full Analytics</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <EquityCurveChart points={metrics.equityPoints} currency={profile.accountCurrency} height={220} />
        </div>

        <div className="lg:col-span-5 bunny-surface rounded-2xl p-6 space-y-4 flex flex-col">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Active Trade Opportunities
              </h3>
              <p className="text-xs text-slate-400">
                Conditional setups awaiting execution or dismissal
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('opportunities')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-300 hover:text-blue-200 cursor-pointer whitespace-nowrap"
            >
              <span>View All</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {metrics.activeOpps.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-xl bg-[#070B16] border border-white/[0.06] space-y-3">
              <Layers className="w-6 h-6 text-slate-500" />
              <div className="space-y-1">
                <p className="text-sm font-medium text-slate-200">No active setups queued</p>
                <p className="text-xs text-slate-400 max-w-xs">
                  Upload 4 timeframe charts to generate ranked conditional setups when high-quality SMC alignment exists.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('new-analysis')}
                className="px-3.5 py-2 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-300 text-xs font-medium hover:bg-blue-600/30 transition-colors cursor-pointer"
              >
                Start Analysis
              </button>
            </div>
          ) : (
            <div className="space-y-3 flex-1">
              {metrics.activeOpps.slice(0, 3).map((opp) => (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() => onNavigate('opportunities')}
                  className="w-full text-left p-4 rounded-xl bg-[#070B16] border border-white/[0.07] hover:border-blue-500/35 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <span>{opp.instrument}</span>
                      <span className="text-slate-600" aria-hidden="true">·</span>
                      <span className={opp.orderType.startsWith('BUY') ? 'text-teal-300' : 'text-rose-400'}>
                        {opp.orderType}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-violet-300">
                      {opp.setupQuality} · 1:{opp.riskToReward.toFixed(1)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                    <span>Entry {opp.entryPrice}</span>
                    <span>SL {opp.stopLoss}</span>
                    <span>
                      {opp.minLotCheckPassed ? `${opp.recommendedLots} lots` : 'Blocked (Min Lot)'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recent Analyses & System Transparency */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bunny-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Recent 4-Timeframe Analyses
              </h3>
              <p className="text-xs text-slate-400">
                Historical AI chart evaluations distinct from executed trades
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('journal')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-300 hover:text-blue-200 cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Open Journal</span>
            </button>
          </div>

          {scopedAnalyses.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 bg-[#070B16] rounded-xl border border-white/[0.06]">
              No analyses recorded for {instrumentFilter === 'ALL' ? 'your account' : instrumentFilter} yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.07] text-slate-400">
                    <th className="py-2.5 pr-4 font-medium">Instrument</th>
                    <th className="py-2.5 pr-4 font-medium">Bias</th>
                    <th className="py-2.5 pr-4 font-medium">Sync Check</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Ref Price</th>
                    <th className="py-2.5 font-medium text-right">Setups</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {scopedAnalyses.slice(0, 5).map((an) => (
                    <tr key={an.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4 font-medium text-white">{an.instrument}</td>
                      <td className="py-3 pr-4 font-mono text-slate-300">{an.overallBias}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={
                            an.consistencyStatus === 'VALID'
                              ? 'text-teal-300'
                              : an.consistencyStatus === 'WARNING'
                                ? 'text-amber-300'
                                : 'text-rose-400'
                          }
                        >
                          {an.consistencyStatus}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-slate-200">
                        {an.currentPrice > 0 ? an.currentPrice : '—'}
                      </td>
                      <td className="py-3 text-right font-mono text-slate-300">
                        {an.opportunityCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bunny-surface rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-display font-semibold text-white">
            <ShieldCheck className="w-4 h-4 text-teal-300" />
            <span>Platform Capabilities</span>
          </div>
          <div className="space-y-3 text-xs">
            <div className="pb-3 border-b border-white/[0.06] space-y-1">
              <div className="flex items-center justify-between text-slate-200 font-medium">
                <span>Bunny Vision AI</span>
                <span className="text-teal-300">Active</span>
              </div>
              <p className="text-slate-400">4H / 1H / 15M / 5M screenshot reasoning via server-side Gemini.</p>
            </div>
            <div className="pb-3 border-b border-white/[0.06] space-y-1">
              <div className="flex items-center justify-between text-slate-200 font-medium">
                <span>Verified FX Conversion</span>
                <span className="text-teal-300">Active</span>
              </div>
              <p className="text-slate-400">Live USD/{profile.accountCurrency} exchange rate check before position sizing.</p>
            </div>
            <div className="pb-3 border-b border-white/[0.06] space-y-1">
              <div className="flex items-center justify-between text-slate-200 font-medium">
                <span>Live Market Feed</span>
                <span className="text-amber-300">External Key Needed</span>
              </div>
              <p className="text-slate-400">Not connected. Price analysis relies on uploaded chart screenshots.</p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-slate-200 font-medium">
                <span>Broker Auto-Execution</span>
                <span className="text-amber-300">Manual Mode</span>
              </div>
              <p className="text-slate-400">Not connected. Log fills in the Trading Journal after placing orders on {profile.brokerName || 'your broker'}.</p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
