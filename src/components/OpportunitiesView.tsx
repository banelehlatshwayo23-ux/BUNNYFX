import React, { useMemo, useState } from 'react';
import { Check, Layers, ShieldAlert, X } from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import { formatCurrency } from '../lib/riskEngine.ts';
import { createJournalEntry, updateOpportunityStatus } from '../services/firestoreService.ts';
import type {
  MarketCategory,
  OpportunityStatus,
  TradeOpportunity,
  UserProfile,
} from '../types/trading.ts';
import type { AppSection } from './Sidebar.tsx';
import { PriceLadderChart } from './VisualCharts.tsx';

interface OpportunitiesViewProps {
  profile: UserProfile;
  opportunities: TradeOpportunity[];
  onNavigate: (section: AppSection) => void;
}

export const OpportunitiesView: React.FC<OpportunitiesViewProps> = ({
  profile,
  opportunities,
  onNavigate,
}) => {
  const [statusFilter, setStatusFilter] = useState<'ALL' | OpportunityStatus>('ACTIVE');
  const [marketFilter, setMarketFilter] = useState<'ALL' | MarketCategory>('ALL');
  const [instrumentFilter, setInstrumentFilter] = useState<string>('ALL');
  const [executingOpp, setExecutingOpp] = useState<TradeOpportunity | null>(null);
  const [actualEntry, setActualEntry] = useState('');
  const [lotSize, setLotSize] = useState('');
  const [execNotes, setExecNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const availableInstruments = useMemo(() => {
    return Array.from(new Set(opportunities.map((o) => o.instrument))).sort();
  }, [opportunities]);

  const filtered = useMemo(() => {
    return opportunities.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (marketFilter !== 'ALL' && o.marketCategory !== marketFilter) return false;
      if (instrumentFilter !== 'ALL' && o.instrument !== instrumentFilter) return false;
      return true;
    });
  }, [opportunities, statusFilter, marketFilter, instrumentFilter]);

  const openExecuteModal = (opp: TradeOpportunity) => {
    setExecutingOpp(opp);
    setActualEntry(String(opp.entryPrice));
    setLotSize(String(opp.minLotCheckPassed ? opp.recommendedLots : profile.defaultMinLotSize));
    setExecNotes(`Executed from Rank #${opp.rank} ${opp.orderType} setup (${opp.setupQuality}).`);
    setActionError(null);
  };

  const handleConfirmExecution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!executingOpp || !auth.currentUser) return;
    const parsedEntry = Number(actualEntry);
    const parsedLots = Number(lotSize);
    if (!Number.isFinite(parsedEntry) || parsedEntry <= 0 || !Number.isFinite(parsedLots) || parsedLots <= 0) {
      setActionError('Enter valid positive values for actual entry price and lot size.');
      return;
    }

    setSubmitting(true);
    setActionError(null);
    try {
      const direction = executingOpp.orderType.startsWith('BUY') ? 'LONG' : 'SHORT';
      await createJournalEntry(auth.currentUser.uid, {
        opportunityId: executingOpp.id,
        analysisId: executingOpp.analysisId,
        instrument: executingOpp.instrument,
        marketCategory: executingOpp.marketCategory,
        orderType: executingOpp.orderType,
        direction,
        plannedEntry: executingOpp.entryPrice,
        actualEntry: parsedEntry,
        stopLoss: executingOpp.stopLoss,
        tp1: executingOpp.tp1,
        tp2: executingOpp.tp2,
        tp3: executingOpp.tp3,
        lotSize: parsedLots,
        riskPercent: executingOpp.riskPercent,
        riskAmount: executingOpp.riskAmount,
        status: 'OPEN',
        realizedPnL: 0,
        rMultiple: 0,
        setupQuality: executingOpp.setupQuality,
        notes: execNotes,
        lessonsLearned: '',
        executedAt: new Date().toISOString(),
      });
      setExecutingOpp(null);
      onNavigate('journal');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to log trade execution.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismiss = async (oppId: string) => {
    try {
      await updateOpportunityStatus(oppId, 'DISMISSED');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not dismiss setup.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="bunny-surface rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#070B16] border border-white/[0.06]">
          {(['ACTIVE', 'EXECUTED', 'DISMISSED', 'ALL'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab === 'ALL' ? 'All Setups' : tab.charAt(0) + tab.slice(1).toLowerCase()}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#070B16] border border-white/[0.06]">
            {(['ALL', 'XAUUSD', 'FOREX', 'NAS100'] as const).map((mkt) => (
              <button
                key={mkt}
                type="button"
                onClick={() => {
                  setMarketFilter(mkt);
                  setInstrumentFilter('ALL');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  marketFilter === mkt
                    ? 'bg-violet-600/80 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mkt === 'ALL' ? 'All Markets' : mkt}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by instrument"
            value={instrumentFilter}
            onChange={(e) => setInstrumentFilter(e.target.value)}
            className="bg-[#070B16] border border-white/[0.1] rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="ALL">All Instruments</option>
            {availableInstruments.map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
          {actionError}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bunny-surface rounded-2xl p-12 text-center space-y-4">
          <Layers className="w-8 h-8 text-slate-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-white">
              No matching trading opportunities
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Generated setups appear here after running a 4-timeframe chart analysis. Remember: BUNNY FX only outputs setups that pass structure and consistency filters.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('new-analysis')}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors cursor-pointer"
          >
            Run New 4-Chart Analysis
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {filtered.map((opp) => {
            const oppCurrency = opp.accountCurrency || profile.accountCurrency;
            const hasFullRiskMetrics = typeof opp.estimatedRiskUsd === 'number';
            const minLotRef = opp.minLotSizeUsed ?? profile.defaultMinLotSize;
            const displayedUsd =
              opp.minLotCheckPassed
                ? (opp.estimatedRiskUsd ?? null)
                : (opp.riskUsdAtMinLot ?? null);
            const displayedAccountRisk =
              opp.minLotCheckPassed
                ? (opp.estimatedRiskAccount ?? opp.riskAmount)
                : (opp.riskAccountAtMinLot ?? opp.riskAmount);
            const displayedPct =
              opp.minLotCheckPassed
                ? opp.riskPercent
                : typeof opp.riskAccountAtMinLot === 'number' && profile.accountBalance > 0
                  ? Number(((opp.riskAccountAtMinLot / profile.accountBalance) * 100).toFixed(2))
                  : opp.riskPercent;
            const convAvailable = opp.conversionAvailable !== false;

            return (
              <div key={opp.id} className="bunny-surface-elevated rounded-2xl p-6 space-y-5 flex flex-col justify-between">
                <div className="space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="text-xs text-slate-400">
                        Rank #{opp.rank} · Quality <strong className="font-mono text-violet-300">{opp.setupQuality}</strong> ·{' '}
                        R:R <strong className="font-mono text-teal-300">1:{opp.riskToReward}</strong> ·{' '}
                        <span className={opp.minLotCheckPassed ? 'text-teal-300 font-medium' : 'text-rose-400 font-medium'}>
                          {opp.minLotCheckPassed ? 'Risk Check PASSED' : 'Risk Check FAILED'}
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-bold text-white">
                        {opp.instrument}{' '}
                        <span className={opp.orderType.startsWith('BUY') ? 'text-teal-300' : 'text-rose-400'}>
                          {opp.orderType}
                        </span>
                      </h3>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[11px] text-slate-400">Sized Position</div>
                      <div className="font-mono text-lg font-bold text-white">
                        {opp.minLotCheckPassed ? `${opp.recommendedLots.toFixed(2)} lots` : '0.00 lots'}
                      </div>
                      <div className={`font-mono text-[11px] ${opp.minLotCheckPassed ? 'text-teal-300' : 'text-rose-400'}`}>
                        {opp.minLotCheckPassed ? `${opp.status}` : 'NO TRADE'}
                      </div>
                    </div>
                  </div>

                  {!opp.minLotCheckPassed && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-semibold text-rose-100">
                          {convAvailable
                            ? 'NO TRADE — MINIMUM LOT EXCEEDS YOUR RISK LIMIT.'
                            : 'NO TRADE — VERIFIED CURRENCY CONVERSION UNAVAILABLE.'}
                        </div>
                        <p>
                          {opp.minLotWarning ||
                            'Minimum tradable lot exceeds your configured risk limit.'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Risk & Exchange Rate Audit Panel */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] bg-[#070B16] border border-white/[0.06] rounded-xl p-3">
                    <div>
                      <div className="text-slate-400">
                        Risk in USD ({opp.minLotCheckPassed ? `${opp.recommendedLots.toFixed(2)} lots` : `${minLotRef} min`})
                      </div>
                      <div className="font-mono font-semibold text-white mt-0.5">
                        {hasFullRiskMetrics && displayedUsd !== null ? `$${displayedUsd.toFixed(2)} USD` : 'Legacy record'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Risk in {oppCurrency}</div>
                      <div className="font-mono font-semibold text-white mt-0.5">
                        {convAvailable ? formatCurrency(displayedAccountRisk, oppCurrency) : 'Blocked'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">% of Balance</div>
                      <div className={`font-mono font-semibold mt-0.5 ${opp.minLotCheckPassed ? 'text-teal-300' : 'text-rose-400'}`}>
                        {convAvailable ? `${displayedPct.toFixed(2)}%` : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Contract Size</div>
                      <div className="font-mono font-semibold text-slate-200 mt-0.5">
                        {opp.contractSizeUsed ? `${opp.contractSizeUsed} / lot` : 'Configured'}
                      </div>
                    </div>
                    {(opp.fxRatePair || opp.fxRateSource || opp.fxRateTimestamp) && (
                      <div className="col-span-2 sm:col-span-4 pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-slate-400">
                        <span>
                          FX:{' '}
                          <strong className="font-mono text-slate-200">
                            {convAvailable && opp.fxRateUsed
                              ? `${opp.fxRatePair || 'USD/' + oppCurrency} = ${opp.fxRateUsed.toFixed(4)}`
                              : 'Unavailable'}
                          </strong>
                        </span>
                        <span>
                          {opp.fxRateSource || 'No source'}
                          {opp.fxRateTimestamp ? ` · ${opp.fxRateTimestamp.replace('T', ' ').slice(0, 19)} UTC` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  <PriceLadderChart
                    instrument={opp.instrument}
                    marketCategory={opp.marketCategory}
                    orderType={opp.orderType}
                    entryPrice={opp.entryPrice}
                    stopLoss={opp.stopLoss}
                    tp1={opp.tp1}
                    tp2={opp.tp2}
                    tp3={opp.tp3}
                  />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs pt-2 border-t border-white/[0.06]">
                  <div className="space-y-1">
                    <div className="text-slate-400 font-medium">Conditional Trigger</div>
                    <p className="text-slate-200 leading-relaxed">{opp.conditionalTrigger}</p>
                  </div>
                  <div className="space-y-1">
                    <div className="text-slate-400 font-medium">Invalidation</div>
                    <p className="text-slate-200 leading-relaxed">{opp.invalidationCriteria}</p>
                  </div>
                </div>

                <div className="text-xs text-slate-300 pt-2 border-t border-white/[0.06]">
                  <span className="text-slate-400">SMC Factors: </span>
                  {opp.smcFactors.join(' · ')}
                </div>
              </div>

              {opp.status === 'ACTIVE' && (
                <div className="pt-4 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => void handleDismiss(opp.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.1] text-xs font-medium text-slate-300 hover:text-rose-300 hover:border-rose-500/30 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Dismiss Setup</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openExecuteModal(opp)}
                    disabled={!opp.minLotCheckPassed}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Record as Executed Trade</span>
                  </button>
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      {/* Record Execution Modal */}
      {executingOpp && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmExecution}
            className="max-w-md w-full bunny-surface-elevated rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                Record Executed Trade · {executingOpp.instrument}
              </h3>
              <button
                type="button"
                onClick={() => setExecutingOpp(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Logging this trade promotes the generated {executingOpp.orderType} opportunity into your Trading Journal with your actual fill details.
            </p>

            <div className="grid grid-cols-2 gap-4">
              <label className="space-y-1.5 text-xs">
                <span className="text-slate-300 block">Actual Entry Price</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={actualEntry}
                  onChange={(e) => setActualEntry(e.target.value)}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white focus:outline-none focus:border-blue-500"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <span className="text-slate-300 block">Executed Lot Size</span>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={lotSize}
                  onChange={(e) => setLotSize(e.target.value)}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white focus:outline-none focus:border-blue-500"
                />
              </label>
            </div>

            <label className="space-y-1.5 text-xs block">
              <span className="text-slate-300 block">Execution Notes</span>
              <textarea
                rows={3}
                value={execNotes}
                onChange={(e) => setExecNotes(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </label>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setExecutingOpp(null)}
                className="px-4 py-2 rounded-xl border border-white/[0.1] text-xs text-slate-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save to Trading Journal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
