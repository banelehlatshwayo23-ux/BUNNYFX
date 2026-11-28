import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { formatCurrency } from '../lib/riskEngine.ts';
import type { JournalEntry, MarketCategory, UserProfile } from '../types/trading.ts';
import { EquityCurveChart } from './VisualCharts.tsx';

interface AnalyticsViewProps {
  profile: UserProfile;
  journalEntries: JournalEntry[];
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ profile, journalEntries }) => {
  const [instrumentFilter, setInstrumentFilter] = useState<string>('ALL');

  const availableInstruments = useMemo(() => {
    return Array.from(new Set(journalEntries.map((e) => e.instrument))).sort();
  }, [journalEntries]);

  const stats = useMemo(() => {
    const closed = journalEntries
      .filter((e) => {
        if (instrumentFilter !== 'ALL' && e.instrument !== instrumentFilter) return false;
        return e.status === 'WIN' || e.status === 'LOSS' || e.status === 'BREAKEVEN';
      })
      .slice()
      .reverse();

    const wins = closed.filter((e) => e.status === 'WIN');
    const losses = closed.filter((e) => e.status === 'LOSS');

    const grossProfit = wins.reduce((acc, e) => acc + Math.max(0, e.realizedPnL), 0);
    const grossLoss = Math.abs(losses.reduce((acc, e) => acc + Math.min(0, e.realizedPnL), 0));
    const netPnL = closed.reduce((acc, e) => acc + (e.realizedPnL || 0), 0);
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
    const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : 0;
    const avgR =
      closed.length > 0
        ? closed.reduce((acc, e) => acc + (e.rMultiple || 0), 0) / closed.length
        : 0;
    const expectancy = closed.length > 0 ? netPnL / closed.length : 0;

    let runningEquity = Math.max(0, profile.accountBalance - netPnL);
    let peak = runningEquity;
    let maxDrawdown = 0;

    const equityPoints = [
      { label: 'Start', equity: runningEquity, pnl: 0 },
      ...closed.map((entry, idx) => {
        runningEquity += entry.realizedPnL || 0;
        if (runningEquity > peak) peak = runningEquity;
        const dd = peak > 0 ? ((peak - runningEquity) / peak) * 100 : 0;
        if (dd > maxDrawdown) maxDrawdown = dd;
        return {
          label: `${entry.instrument} #${idx + 1}`,
          equity: runningEquity,
          pnl: entry.realizedPnL || 0,
        };
      }),
    ];

    const byMarket = (['XAUUSD', 'FOREX', 'NAS100'] as MarketCategory[]).map((cat) => {
      const subset = closed.filter((e) => e.marketCategory === cat);
      const subWins = subset.filter((e) => e.status === 'WIN').length;
      const subPnL = subset.reduce((a, b) => a + b.realizedPnL, 0);
      return {
        category: cat,
        trades: subset.length,
        winRate: subset.length ? (subWins / subset.length) * 100 : 0,
        pnl: subPnL,
      };
    });

    const byQuality = (['A+', 'A', 'B', 'MANUAL'] as const).map((q) => {
      const subset = closed.filter((e) => e.setupQuality === q);
      const subWins = subset.filter((e) => e.status === 'WIN').length;
      const subPnL = subset.reduce((a, b) => a + b.realizedPnL, 0);
      return {
        quality: q,
        trades: subset.length,
        winRate: subset.length ? (subWins / subset.length) * 100 : 0,
        pnl: subPnL,
      };
    });

    return {
      closed,
      winRate,
      profitFactor,
      avgR,
      expectancy,
      netPnL,
      maxDrawdown,
      equityPoints,
      byMarket,
      byQuality,
    };
  }, [journalEntries, instrumentFilter, profile.accountBalance]);

  if (stats.closed.length === 0) {
    return (
      <div className="space-y-4">
        {availableInstruments.length > 0 && (
          <div className="bunny-surface rounded-2xl p-4 flex items-center justify-between">
            <span className="text-xs text-slate-400">Instrument Scope</span>
            <select
              value={instrumentFilter}
              onChange={(e) => setInstrumentFilter(e.target.value)}
              className="bg-[#070B16] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-slate-200"
            >
              <option value="ALL">All Instruments</option>
              {availableInstruments.map((sym) => (
                <option key={sym} value={sym}>{sym}</option>
              ))}
            </select>
          </div>
        )}
        <div className="bunny-surface rounded-2xl p-12 text-center space-y-3">
          <BarChart3 className="w-8 h-8 text-slate-500 mx-auto" />
          <h3 className="font-display text-lg font-semibold text-white">
            Performance Analytics Awaiting Closed Trades
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            BUNNY FX computes win rate, profit factor, expectancy, drawdown, and R-multiple curves exclusively from real closed executions in your Trading Journal.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bunny-surface rounded-2xl p-4 flex items-center justify-between">
        <div className="text-xs text-slate-400">
          Analyzing <strong className="text-white">{instrumentFilter === 'ALL' ? 'All Instruments' : instrumentFilter}</strong>
        </div>
        <select
          aria-label="Filter analytics by instrument"
          value={instrumentFilter}
          onChange={(e) => setInstrumentFilter(e.target.value)}
          className="bg-[#070B16] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
        >
          <option value="ALL">All Instruments</option>
          {availableInstruments.map((sym) => (
            <option key={sym} value={sym}>{sym}</option>
          ))}
        </select>
      </div>
      {/* KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bunny-surface rounded-2xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Net Realized P&amp;L</div>
          <div className={`font-mono text-xl font-bold ${stats.netPnL >= 0 ? 'text-teal-300' : 'text-rose-400'}`}>
            {stats.netPnL >= 0 ? '+' : ''}
            {formatCurrency(stats.netPnL, profile.accountCurrency)}
          </div>
          <div className="text-[11px] text-slate-500">{stats.closed.length} closed trades</div>
        </div>

        <div className="bunny-surface rounded-2xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Win Rate</div>
          <div className="font-mono text-xl font-bold text-white">{stats.winRate.toFixed(1)}%</div>
          <div className="text-[11px] text-slate-500">Closed trade accuracy</div>
        </div>

        <div className="bunny-surface rounded-2xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Profit Factor</div>
          <div className="font-mono text-xl font-bold text-blue-300">
            {Number.isFinite(stats.profitFactor) ? stats.profitFactor.toFixed(2) : '∞'}
          </div>
          <div className="text-[11px] text-slate-500">Gross win / gross loss</div>
        </div>

        <div className="bunny-surface rounded-2xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Average R-Multiple</div>
          <div className="font-mono text-xl font-bold text-violet-300">
            {stats.avgR >= 0 ? '+' : ''}
            {stats.avgR.toFixed(2)}R
          </div>
          <div className="text-[11px] text-slate-500">
            Expectancy {formatCurrency(stats.expectancy, profile.accountCurrency)}/trade
          </div>
        </div>

        <div className="bunny-surface rounded-2xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Max Peak Drawdown</div>
          <div className="font-mono text-xl font-bold text-rose-400">
            -{stats.maxDrawdown.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500">Peak-to-trough equity</div>
        </div>
      </section>

      {/* Equity Curve */}
      <section className="bunny-surface rounded-2xl p-6 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-white">Equity Curve</h3>
          <p className="text-xs text-slate-400">Chronological account progression across closed journal executions</p>
        </div>
        <EquityCurveChart points={stats.equityPoints} currency={profile.accountCurrency} height={260} />
      </section>

      {/* R-Multiple Bar Distribution + Market & Quality Tables */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bunny-surface rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-white">Performance by Market</h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Market</th>
                <th className="py-2.5 pr-4 font-medium text-right">Trades</th>
                <th className="py-2.5 pr-4 font-medium text-right">Win Rate</th>
                <th className="py-2.5 font-medium text-right">Net P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {stats.byMarket.map((row) => (
                <tr key={row.category}>
                  <td className="py-3 pr-4 font-medium text-white">{row.category}</td>
                  <td className="py-3 pr-4 text-right font-mono text-slate-300">{row.trades}</td>
                  <td className="py-3 pr-4 text-right font-mono text-slate-300">
                    {row.trades > 0 ? `${row.winRate.toFixed(1)}%` : '—'}
                  </td>
                  <td
                    className={`py-3 text-right font-mono font-medium ${
                      row.pnl > 0 ? 'text-teal-300' : row.pnl < 0 ? 'text-rose-400' : 'text-slate-400'
                    }`}
                  >
                    {row.trades > 0 ? formatCurrency(row.pnl, profile.accountCurrency) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-6 bunny-surface rounded-2xl p-6 space-y-4">
          <h3 className="font-display text-base font-semibold text-white">Performance by Setup Quality</h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.07] text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Grade</th>
                <th className="py-2.5 pr-4 font-medium text-right">Trades</th>
                <th className="py-2.5 pr-4 font-medium text-right">Win Rate</th>
                <th className="py-2.5 font-medium text-right">Net P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {stats.byQuality.map((row) => (
                <tr key={row.quality}>
                  <td className="py-3 pr-4 font-mono text-violet-300">{row.quality}</td>
                  <td className="py-3 pr-4 text-right font-mono text-slate-300">{row.trades}</td>
                  <td className="py-3 pr-4 text-right font-mono text-slate-300">
                    {row.trades > 0 ? `${row.winRate.toFixed(1)}%` : '—'}
                  </td>
                  <td
                    className={`py-3 text-right font-mono font-medium ${
                      row.pnl > 0 ? 'text-teal-300' : row.pnl < 0 ? 'text-rose-400' : 'text-slate-400'
                    }`}
                  >
                    {row.trades > 0 ? formatCurrency(row.pnl, profile.accountCurrency) : '—'}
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
