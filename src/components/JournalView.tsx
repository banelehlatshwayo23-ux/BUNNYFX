import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import {
  formatCurrency,
  inferMarketCategory,
  SUPPORTED_INSTRUMENTS,
} from '../lib/riskEngine.ts';
import {
  createJournalEntry,
  deleteAnalysisRecord,
  deleteJournalEntry,
  updateClosedJournalNotes,
  updateOpenJournalEntry,
} from '../services/firestoreService.ts';
import type {
  ChartAnalysis,
  JournalEntry,
  JournalStatus,
  OrderType,
  SetupQuality,
  UserProfile,
} from '../types/trading.ts';

interface JournalViewProps {
  profile: UserProfile;
  journalEntries: JournalEntry[];
  analyses: ChartAnalysis[];
}

export const JournalView: React.FC<JournalViewProps> = ({
  profile,
  journalEntries,
  analyses,
}) => {
  const [activeTab, setActiveTab] = useState<'executed' | 'analyses'>('executed');
  const [statusFilter, setStatusFilter] = useState<'ALL' | JournalStatus>('ALL');
  const [instrumentFilter, setInstrumentFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedAnalysisId, setExpandedAnalysisId] = useState<string | null>(null);

  // Manual trade modal
  const [showLogModal, setShowLogModal] = useState(false);
  const [instrument, setInstrument] = useState('XAUUSD');
  const [orderType, setOrderType] = useState<OrderType | 'MARKET'>('BUY LIMIT');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [actualEntry, setActualEntry] = useState('2645.00');
  const [stopLoss, setStopLoss] = useState('2640.00');
  const [lotSize, setLotSize] = useState(String(profile.defaultMinLotSize));
  const [riskAmount, setRiskAmount] = useState(
    String(((profile.accountBalance * profile.defaultRiskPercent) / 100).toFixed(2))
  );
  const [setupQuality, setSetupQuality] = useState<SetupQuality | 'MANUAL'>('MANUAL');
  const [notes, setNotes] = useState('');

  // Close/edit modal
  const [editingEntry, setEditingEntry] = useState<JournalEntry | null>(null);
  const [editStatus, setEditStatus] = useState<JournalStatus>('WIN');
  const [editExit, setEditExit] = useState('');
  const [editPnL, setEditPnL] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editLessons, setEditLessons] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const availableInstruments = useMemo(() => {
    const set = new Set<string>([
      ...journalEntries.map((e) => e.instrument),
      ...analyses.map((a) => a.instrument),
    ]);
    return Array.from(set).sort();
  }, [journalEntries, analyses]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return journalEntries.filter((e) => {
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (instrumentFilter !== 'ALL' && e.instrument !== instrumentFilter) return false;
      if (q && !e.instrument.toLowerCase().includes(q) && !e.notes.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [journalEntries, statusFilter, instrumentFilter, searchQuery]);

  const filteredAnalyses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return analyses.filter((a) => {
      if (instrumentFilter !== 'ALL' && a.instrument !== instrumentFilter) return false;
      if (q && !a.instrument.toLowerCase().includes(q) && !a.executiveSummary.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [analyses, instrumentFilter, searchQuery]);

  const handleLogManualTrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const entryNum = Number(actualEntry);
      const slNum = Number(stopLoss);
      const lotsNum = Number(lotSize);
      const riskAmtNum = Math.max(0, Number(riskAmount) || 0);
      const riskPct = profile.accountBalance > 0 ? (riskAmtNum / profile.accountBalance) * 100 : profile.defaultRiskPercent;

      await createJournalEntry(auth.currentUser.uid, {
        instrument,
        marketCategory: inferMarketCategory(instrument),
        orderType,
        direction,
        plannedEntry: entryNum,
        actualEntry: entryNum,
        stopLoss: slNum,
        lotSize: lotsNum,
        riskPercent: Number(Math.max(0.05, Math.min(25, riskPct)).toFixed(2)),
        riskAmount: riskAmtNum,
        status: 'OPEN',
        realizedPnL: 0,
        rMultiple: 0,
        setupQuality,
        notes,
        lessonsLearned: '',
        executedAt: new Date().toISOString(),
      });
      setShowLogModal(false);
      setNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to log trade.');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (entry: JournalEntry) => {
    setEditingEntry(entry);
    setEditStatus(entry.status === 'OPEN' ? 'WIN' : entry.status);
    setEditExit(entry.actualExit ? String(entry.actualExit) : '');
    setEditPnL(String(entry.realizedPnL || 0));
    setEditNotes(entry.notes || '');
    setEditLessons(entry.lessonsLearned || '');
    setErrorMsg(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      if (editingEntry.status === 'OPEN') {
        const pnlNum = Number(editPnL) || 0;
        const rMult =
          editingEntry.riskAmount > 0 ? Number((pnlNum / editingEntry.riskAmount).toFixed(2)) : 0;
        await updateOpenJournalEntry(editingEntry.id, {
          status: editStatus,
          ...(editExit && Number(editExit) > 0 ? { actualExit: Number(editExit) } : {}),
          realizedPnL: pnlNum,
          rMultiple: rMult,
          notes: editNotes,
          lessonsLearned: editLessons,
          ...(editStatus !== 'OPEN' ? { closedAt: new Date().toISOString() } : {}),
        });
      } else {
        await updateClosedJournalNotes(editingEntry.id, editNotes, editLessons);
      }
      setEditingEntry(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update journal entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Date',
      'Instrument',
      'OrderType',
      'Direction',
      'PlannedEntry',
      'ActualEntry',
      'StopLoss',
      'ActualExit',
      'LotSize',
      'RiskAmount',
      'Status',
      'RealizedPnL',
      'RMultiple',
      'Quality',
      'Notes',
    ];
    const rows = journalEntries.map((j) => [
      j.executedAt,
      j.instrument,
      j.orderType,
      j.direction,
      j.plannedEntry,
      j.actualEntry,
      j.stopLoss,
      j.actualExit ?? '',
      j.lotSize,
      j.riskAmount,
      j.status,
      j.realizedPnL,
      j.rMultiple,
      j.setupQuality,
      `"${(j.notes || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bunny-fx-journal-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Segmented Header & Actions */}
      <div className="bunny-surface rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#070B16] border border-white/[0.06]">
            <button
              type="button"
              onClick={() => setActiveTab('executed')}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'executed' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Executed Trades ({journalEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('analyses')}
              className={`px-4 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'analyses' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Generated Analyses ({analyses.length})
            </button>
          </div>

          {activeTab === 'executed' && (
            <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#070B16] border border-white/[0.06]">
              {(['ALL', 'OPEN', 'WIN', 'LOSS', 'BREAKEVEN'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === st ? 'bg-white/[0.1] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {st === 'ALL' ? 'All' : st}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter journal by instrument"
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

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Filter instrument or note..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-[#070B16] border border-white/[0.1] rounded-xl pl-8 pr-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 w-48"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={journalEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.1] text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.04] disabled:opacity-40 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLogModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Trade</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Executed Trades Tab */}
      {activeTab === 'executed' ? (
        <div className="bunny-surface rounded-2xl overflow-hidden">
          {filteredEntries.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <p className="text-sm font-medium text-white">No executed trades recorded</p>
              <p className="text-xs text-slate-400">
                Promote a setup from Trading Opportunities or click Log Trade to record an execution.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/[0.08] bg-[#070B16] text-slate-400">
                    <th className="py-3 px-4 font-medium">Instrument</th>
                    <th className="py-3 px-4 font-medium">Execution</th>
                    <th className="py-3 px-4 font-medium text-right">Entry / Exit</th>
                    <th className="py-3 px-4 font-medium text-right">Lots</th>
                    <th className="py-3 px-4 font-medium text-right">Outcome</th>
                    <th className="py-3 px-4 font-medium text-right">Net P&amp;L</th>
                    <th className="py-3 px-4 font-medium text-right">R-Mult</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {filteredEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-white">{entry.instrument}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {entry.executedAt.slice(0, 10)} · {entry.setupQuality}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={entry.direction === 'LONG' ? 'text-teal-300' : 'text-rose-400'}>
                          {entry.orderType}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-200">
                        <div>{entry.actualEntry}</div>
                        <div className="text-[11px] text-slate-500">
                          {entry.actualExit ? `Exit ${entry.actualExit}` : `SL ${entry.stopLoss}`}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-300">
                        {entry.lotSize.toFixed(2)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono">
                        <span
                          className={
                            entry.status === 'WIN'
                              ? 'text-teal-300'
                              : entry.status === 'LOSS'
                                ? 'text-rose-400'
                                : entry.status === 'OPEN'
                                  ? 'text-blue-300'
                                  : 'text-slate-400'
                          }
                        >
                          {entry.status}
                        </span>
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono font-medium ${
                          entry.realizedPnL > 0
                            ? 'text-teal-300'
                            : entry.realizedPnL < 0
                              ? 'text-rose-400'
                              : 'text-slate-300'
                        }`}
                      >
                        {entry.realizedPnL >= 0 ? '+' : ''}
                        {formatCurrency(entry.realizedPnL, profile.accountCurrency)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-slate-300">
                        {entry.rMultiple >= 0 ? '+' : ''}
                        {entry.rMultiple.toFixed(2)}R
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(entry)}
                            title={entry.status === 'OPEN' ? 'Close or update trade' : 'Edit reflection notes'}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteJournalEntry(entry.id)}
                            title="Delete trade entry"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/[0.06] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* Generated Analyses History Tab */
        <div className="space-y-3">
          {filteredAnalyses.length === 0 ? (
            <div className="bunny-surface rounded-2xl p-12 text-center text-xs text-slate-400">
              No AI chart analyses recorded yet.
            </div>
          ) : (
            filteredAnalyses.map((an) => {
              const expanded = expandedAnalysisId === an.id;
              return (
                <div key={an.id} className="bunny-surface rounded-2xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span className="font-mono text-teal-300">{an.marketCategory}</span>
                        <span aria-hidden="true">·</span>
                        <span>Bias {an.overallBias}</span>
                        <span aria-hidden="true">·</span>
                        <span>Consistency {an.consistencyStatus}</span>
                        <span aria-hidden="true">·</span>
                        <span>{an.opportunityCount} setups generated</span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-white">
                        {an.instrument} {an.currentPrice > 0 ? `@ ${an.currentPrice}` : ''}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedAnalysisId(expanded ? null : an.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] text-xs text-slate-200 hover:bg-white/[0.04] cursor-pointer"
                      >
                        <span>{expanded ? 'Hide Timeframes' : 'Inspect 4 Timeframes'}</span>
                        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteAnalysisRecord(an.id)}
                        title="Delete analysis"
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/[0.06] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{an.executiveSummary}</p>

                  {an.noTradeReason && (
                    <div className="text-xs text-amber-300">
                      Filter Note: {an.noTradeReason}
                    </div>
                  )}

                  {expanded && (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 pt-3 border-t border-white/[0.06]">
                      {an.timeframeReports.map((rep) => (
                        <div key={rep.timeframe} className="rounded-xl bg-[#070B16] border border-white/[0.06] p-3.5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between font-medium">
                            <span className="text-white">{rep.timeframe}</span>
                            <span className="font-mono text-blue-300">{rep.bias}</span>
                          </div>
                          <div className="text-[11px] text-slate-400">{rep.structure}</div>
                          <p className="text-slate-300 leading-relaxed">{rep.summary}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Manual Trade Modal */}
      {showLogModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleLogManualTrade}
            className="max-w-lg w-full bunny-surface-elevated rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">Log Executed Trade</h3>
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-300 block">Instrument</span>
                <select
                  value={instrument}
                  onChange={(e) => setInstrument(e.target.value)}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
                >
                  {SUPPORTED_INSTRUMENTS.map((i) => (
                    <option key={i.symbol} value={i.symbol}>{i.symbol}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-300 block">Order Type</span>
                <select
                  value={orderType}
                  onChange={(e) => {
                    const val = e.target.value as OrderType | 'MARKET';
                    setOrderType(val);
                    if (val.startsWith('BUY')) setDirection('LONG');
                    if (val.startsWith('SELL')) setDirection('SHORT');
                  }}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
                >
                  {(['BUY LIMIT', 'SELL LIMIT', 'BUY STOP', 'SELL STOP', 'MARKET'] as const).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-300 block">Direction</span>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'LONG' | 'SHORT')}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
                >
                  <option value="LONG">LONG</option>
                  <option value="SHORT">SHORT</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-300 block">Entry Price</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={actualEntry}
                  onChange={(e) => setActualEntry(e.target.value)}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300 block">Stop Loss</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={stopLoss}
                  onChange={(e) => setStopLoss(e.target.value)}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300 block">Lot Size</span>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={lotSize}
                  onChange={(e) => setLotSize(e.target.value)}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-300 block">Risk ({profile.accountCurrency})</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={riskAmount}
                  onChange={(e) => setRiskAmount(e.target.value)}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-300 block">Setup Quality</span>
                <select
                  value={setupQuality}
                  onChange={(e) => setSetupQuality(e.target.value as SetupQuality | 'MANUAL')}
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
                >
                  <option value="MANUAL">MANUAL</option>
                  <option value="A+">A+</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                </select>
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-300 block">Execution Notes</span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Entry trigger, session, spread, or confluence..."
                  className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowLogModal(false)}
                className="px-4 py-2 rounded-xl border border-white/[0.1] text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Trade'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Close / Edit Entry Modal */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="max-w-md w-full bunny-surface-elevated rounded-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-white">
                {editingEntry.status === 'OPEN' ? 'Close or Update Trade' : 'Edit Reflection Notes'} · {editingEntry.instrument}
              </h3>
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {editingEntry.status === 'OPEN' ? (
              <div className="grid grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-300 block">Outcome</span>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as JournalStatus)}
                    className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
                  >
                    <option value="WIN">WIN</option>
                    <option value="LOSS">LOSS</option>
                    <option value="BREAKEVEN">BREAKEVEN</option>
                    <option value="CANCELLED">CANCELLED</option>
                    <option value="OPEN">OPEN</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-slate-300 block">Actual Exit</span>
                  <input
                    type="number"
                    step="any"
                    value={editExit}
                    onChange={(e) => setEditExit(e.target.value)}
                    className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-slate-300 block">Net P&amp;L ({profile.accountCurrency})</span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={editPnL}
                    onChange={(e) => setEditPnL(e.target.value)}
                    className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 font-mono text-white"
                  />
                </label>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Financial outcome is locked for closed trades ({editingEntry.status}, {formatCurrency(editingEntry.realizedPnL, profile.accountCurrency)}). You can update execution notes and lessons learned.
              </p>
            )}

            <label className="space-y-1 text-xs block">
              <span className="text-slate-300 block">Trade Notes</span>
              <textarea
                rows={3}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
              />
            </label>

            <label className="space-y-1 text-xs block">
              <span className="text-slate-300 block">Lessons Learned</span>
              <textarea
                rows={3}
                value={editLessons}
                onChange={(e) => setEditLessons(e.target.value)}
                placeholder="Did entry follow 4H/1H/15M/5M plan? Any emotion or slippage?"
                className="w-full bg-[#070B16] border border-white/[0.12] rounded-xl px-3 py-2 text-white"
              />
            </label>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingEntry(null)}
                className="px-4 py-2 rounded-xl border border-white/[0.1] text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
