import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  Lock,
  ScanSearch,
  ShieldCheck,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase.ts';
import {
  detectTimeframeFromText,
  REQUIRED_TIMEFRAMES,
  runDeterministicChartPrecheck,
  TIMEFRAME_ROLES,
} from '../lib/instrumentValidation.ts';
import { formatCurrency, SUPPORTED_INSTRUMENTS } from '../lib/riskEngine.ts';
import { saveAnalysisAndOpportunities } from '../services/firestoreService.ts';
import type {
  AnalyzeChartsResponse,
  ChartSlotValidation,
  ChartValidationResponse,
  TimeframeKey,
  UploadedChartSlot,
  UserProfile,
} from '../types/trading.ts';
import type { AppSection } from './Sidebar.tsx';
import { PriceLadderChart } from './VisualCharts.tsx';

interface NewAnalysisViewProps {
  profile: UserProfile;
  onNavigate: (section: AppSection) => void;
}

const QUICK_INSTRUMENTS = ['XAUUSD', 'NAS100', 'EURUSD', 'GBPUSD', 'USDJPY'];

async function optimizeChartFile(file: File): Promise<{
  mimeType: string;
  dataUrl: string;
  base64Data: string;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error(`${file.name} is not a valid image.`));
      img.onload = () => {
        if (img.width < 320 || img.height < 200) {
          reject(
            new Error(
              `${file.name} resolution (${img.width}x${img.height}) is too low for reliable price and chart label reading.`
            )
          );
          return;
        }
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let targetMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        let dataUrl =
          targetMime === 'image/png'
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.9);
        let base64Data = dataUrl.split(',')[1] || '';
        if (targetMime === 'image/png' && base64Data.length > 2_000_000) {
          targetMime = 'image/jpeg';
          dataUrl = canvas.toDataURL('image/jpeg', 0.88);
          base64Data = dataUrl.split(',')[1] || '';
        }
        resolve({ mimeType: targetMime, dataUrl, base64Data, width: img.width, height: img.height });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const NewAnalysisView: React.FC<NewAnalysisViewProps> = ({ profile, onNavigate }) => {
  const [selectedInstrument, setSelectedInstrument] = useState<string>('');
  const [slots, setSlots] = useState<Partial<Record<TimeframeKey, UploadedChartSlot>>>({});
  const [confirmedUncertainSlots, setConfirmedUncertainSlots] = useState<Partial<Record<TimeframeKey, boolean>>>({});
  const [validationState, setValidationState] = useState<ChartValidationResponse | null>(null);
  const [slotErrors, setSlotErrors] = useState<Partial<Record<TimeframeKey, string>>>({});
  const [analyzing, setAnalyzing] = useState(false);
  const [stageMessage, setStageMessage] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeChartsResponse | null>(null);
  const [savedIds, setSavedIds] = useState<{ analysisId: string; opportunityIds: string[] } | null>(null);
  const [previewSlot, setPreviewSlot] = useState<UploadedChartSlot | null>(null);
  const [dragOverBulk, setDragOverBulk] = useState(false);

  const bulkInputRef = useRef<HTMLInputElement | null>(null);

  const handleInstrumentSelect = (nextInstrument: string) => {
    if (nextInstrument === selectedInstrument) return;
    setSelectedInstrument(nextInstrument);
    // Strict isolation: changing locked instrument resets slots, validation, and prior results
    setSlots({});
    setConfirmedUncertainSlots({});
    setValidationState(null);
    setSlotErrors({});
    setErrorMsg(null);
    setResult(null);
    setSavedIds(null);
  };

  const resetValidationOnly = (tfCleared?: TimeframeKey) => {
    setValidationState(null);
    setResult(null);
    setSavedIds(null);
    setErrorMsg(null);
    if (tfCleared) {
      setConfirmedUncertainSlots((prev) => {
        const next = { ...prev };
        delete next[tfCleared];
        return next;
      });
      setSlotErrors((prev) => {
        const next = { ...prev };
        delete next[tfCleared];
        return next;
      });
    } else {
      setConfirmedUncertainSlots({});
      setSlotErrors({});
    }
  };

  const handleSingleSlotFile = async (tf: TimeframeKey, file: File) => {
    if (!selectedInstrument) {
      setErrorMsg('Select one instrument before uploading charts.');
      return;
    }
    resetValidationOnly(tf);
    try {
      const optimized = await optimizeChartFile(file);
      const nextSlots: Partial<Record<TimeframeKey, UploadedChartSlot>> = {
        ...slots,
        [tf]: {
          timeframe: tf,
          fileName: file.name,
          mimeType: optimized.mimeType,
          dataUrl: optimized.dataUrl,
          base64Data: optimized.base64Data,
        },
      };
      setSlots(nextSlots);

      // Immediate deterministic slot check
      const precheck = runDeterministicChartPrecheck(selectedInstrument, nextSlots);
      const tfErr = precheck.errors.find((e) => e.timeframe === tf);
      if (tfErr) {
        setSlotErrors((prev) => ({ ...prev, [tf]: tfErr.message }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process image.');
    }
  };

  const handleBulkFiles = async (filesList: FileList | File[]) => {
    if (!selectedInstrument) {
      setErrorMsg('Select one instrument before uploading charts.');
      return;
    }
    const files = Array.from(filesList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) {
      setErrorMsg('Please drop valid PNG, JPEG, or WebP chart screenshots.');
      return;
    }
    resetValidationOnly();

    try {
      const nextSlots: Partial<Record<TimeframeKey, UploadedChartSlot>> = { ...slots };
      const unassigned: Array<{ file: File; opt: Awaited<ReturnType<typeof optimizeChartFile>> }> = [];

      for (const file of files.slice(0, 4)) {
        const opt = await optimizeChartFile(file);
        const detected = detectTimeframeFromText(file.name);
        if (detected && !nextSlots[detected]) {
          nextSlots[detected] = {
            timeframe: detected,
            fileName: file.name,
            mimeType: opt.mimeType,
            dataUrl: opt.dataUrl,
            base64Data: opt.base64Data,
          };
        } else {
          unassigned.push({ file, opt });
        }
      }

      for (const item of unassigned) {
        const openKey = REQUIRED_TIMEFRAMES.find((k) => !nextSlots[k]);
        if (openKey) {
          nextSlots[openKey] = {
            timeframe: openKey,
            fileName: item.file.name,
            mimeType: item.opt.mimeType,
            dataUrl: item.opt.dataUrl,
            base64Data: item.opt.base64Data,
          };
        }
      }

      setSlots(nextSlots);

      const precheck = runDeterministicChartPrecheck(selectedInstrument, nextSlots);
      const nextErrors: Partial<Record<TimeframeKey, string>> = {};
      for (const err of precheck.errors) {
        if (err.timeframe) nextErrors[err.timeframe] = err.message;
      }
      setSlotErrors(nextErrors);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load dropped screenshots.');
    }
  };

  const uploadedCount = REQUIRED_TIMEFRAMES.filter((tf) => Boolean(slots[tf])).length;
  const readyToValidate = Boolean(selectedInstrument) && uploadedCount === 4 && !analyzing;

  const slotValidationMap = useMemo(() => {
    const map: Partial<Record<TimeframeKey, ChartSlotValidation>> = {};
    if (validationState?.slots) {
      for (const s of validationState.slots) {
        map[s.timeframe] = s;
      }
    }
    return map;
  }, [validationState]);

  const uncertainSlotsNeedingConfirmation = useMemo(() => {
    return (validationState?.slots || []).filter((s) => s.actionRequired === 'CONFIRM_UNCERTAIN');
  }, [validationState]);

  const allUncertainConfirmed =
    uncertainSlotsNeedingConfirmation.length > 0 &&
    uncertainSlotsNeedingConfirmation.every((s) => Boolean(confirmedUncertainSlots[s.timeframe]));

  const runValidatedAnalysis = async (confirmationsOverride?: Partial<Record<TimeframeKey, boolean>>) => {
    if (!selectedInstrument || uploadedCount !== 4 || analyzing) return;
    const user = auth.currentUser;
    if (!user) {
      setErrorMsg('You must be signed in to validate and analyze charts.');
      return;
    }

    const chartsPayload = {
      '4H': {
        mimeType: slots['4H']!.mimeType,
        base64Data: slots['4H']!.base64Data,
        fileName: slots['4H']!.fileName,
      },
      '1H': {
        mimeType: slots['1H']!.mimeType,
        base64Data: slots['1H']!.base64Data,
        fileName: slots['1H']!.fileName,
      },
      '15M': {
        mimeType: slots['15M']!.mimeType,
        base64Data: slots['15M']!.base64Data,
        fileName: slots['15M']!.fileName,
      },
      '5M': {
        mimeType: slots['5M']!.mimeType,
        base64Data: slots['5M']!.base64Data,
        fileName: slots['5M']!.fileName,
      },
    };

    // Frontend Gate 1: Deterministic precheck before any API request
    const precheck = runDeterministicChartPrecheck(selectedInstrument, chartsPayload);
    if (!precheck.ok) {
      const nextErrors: Partial<Record<TimeframeKey, string>> = {};
      for (const err of precheck.errors) {
        if (err.timeframe) nextErrors[err.timeframe] = err.message;
      }
      setSlotErrors(nextErrors);
      setErrorMsg(precheck.errors.map((e) => e.message).join(' '));
      return;
    }

    setAnalyzing(true);
    setErrorMsg(null);
    setSlotErrors({});
    setResult(null);
    setSavedIds(null);
    setStageMessage(`Gate 1: Validating all 4 screenshots against ${selectedInstrument}...`);

    try {
      const idToken = await user.getIdToken();
      const activeConfirmations = confirmationsOverride || confirmedUncertainSlots;

      // Step 1: Server-side mandatory validation gate
      const valRes = await fetch('/api/validate-charts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          selectedInstrument,
          charts: chartsPayload,
          confirmedUncertainSlots: activeConfirmations,
        }),
      });

      const valText = await valRes.text();
      let valData: (ChartValidationResponse & { error?: string }) | null = null;
      try {
        valData = JSON.parse(valText) as ChartValidationResponse & { error?: string };
      } catch {
        throw new Error(`Validation endpoint returned an unexpected response (${valRes.status}).`);
      }
      if (valData.error) {
        throw new Error(valData.error);
      }

      setValidationState(valData);

      if (valData.status === 'REJECTED' || !valRes.ok) {
        const nextErrors: Partial<Record<TimeframeKey, string>> = {};
        for (const s of valData.slots || []) {
          if (s.actionRequired === 'REPLACE' && s.issueReason) {
            nextErrors[s.timeframe] = s.issueReason;
          }
        }
        setSlotErrors(nextErrors);
        setErrorMsg(
          valData.overallMessage ||
            `Validation failed. Replace the flagged screenshot(s) before running ${selectedInstrument} analysis.`
        );
        return;
      }

      if (valData.status === 'NEEDS_CONFIRMATION') {
        // Do NOT guess or call analysis engine; stop and ask user to confirm or replace unclear slots
        return;
      }

      if (valData.status !== 'APPROVED' || !valData.validationToken) {
        throw new Error('Validation did not issue an approval token. Please retry.');
      }

      // Step 2: Only after validation succeeds, send to Bunny Intelligence Engine
      setStageMessage(
        `Gate 2: Bunny Intelligence Engine analyzing ${selectedInstrument} across 4H, 1H, 15M & 5M...`
      );

      const analyzeRes = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          selectedInstrument,
          validationToken: valData.validationToken,
          charts: chartsPayload,
          riskConfig: {
            accountBalance: profile.accountBalance,
            accountCurrency: profile.accountCurrency,
            riskPercent: profile.defaultRiskPercent,
            minLotSize: profile.defaultMinLotSize,
            maxLotSize: profile.defaultMaxLotSize ?? 50,
            lotStep: profile.defaultLotStep,
            xauContractSize: profile.xauContractSize,
            forexContractSize: profile.forexContractSize,
            nas100ContractSize: profile.nas100ContractSize,
          },
        }),
      });

      const analyzeText = await analyzeRes.text();
      let analyzeData: (AnalyzeChartsResponse & { error?: string }) | null = null;
      try {
        analyzeData = JSON.parse(analyzeText) as AnalyzeChartsResponse & { error?: string };
      } catch {
        throw new Error(`Analysis endpoint returned an unexpected response (${analyzeRes.status}).`);
      }
      if (!analyzeRes.ok) {
        throw new Error(analyzeData.error || `Server error (${analyzeRes.status})`);
      }

      setStageMessage(`Saving ${selectedInstrument} analysis & opportunities to Firestore...`);
      const persisted = await saveAnalysisAndOpportunities(user.uid, analyzeData);
      setResult(analyzeData);
      setSavedIds(persisted);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Validation or analysis failed.');
    } finally {
      setAnalyzing(false);
      setStageMessage('');
    }
  };

  return (
    <div className="space-y-8">
      {/* Step 1: Single-Instrument Lock */}
      <section className="bunny-surface rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-teal-300">
              Step 1 · Single-Instrument Analysis Lock
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              Select One Instrument Before Uploading Charts
            </h2>
            <p className="text-xs text-slate-400">
              Every analysis session is locked to a single instrument across all 4 required timeframes. Mixed instruments are strictly rejected.
            </p>
          </div>

          {selectedInstrument && (
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-xs text-slate-300 font-mono">
                Locked: <strong className="text-teal-300">{selectedInstrument}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSlots({});
                  resetValidationOnly();
                }}
                disabled={uploadedCount === 0 || analyzing}
                className="px-3.5 py-2 rounded-xl border border-white/[0.1] text-xs text-slate-300 hover:text-white hover:bg-white/[0.04] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Clear Charts
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-2 border-t border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-2">
            {QUICK_INSTRUMENTS.map((sym) => {
              const active = selectedInstrument === sym;
              return (
                <button
                  key={sym}
                  type="button"
                  disabled={analyzing}
                  onClick={() => handleInstrumentSelect(sym)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-mono font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-blue-600 text-white border border-blue-400/50'
                      : 'bg-[#070B16] text-slate-300 border border-white/[0.1] hover:border-blue-500/40 hover:text-white'
                  }`}
                >
                  {sym === 'NAS100' ? 'NAS100 / US100' : sym}
                </button>
              );
            })}
          </div>

          <label className="text-xs text-slate-400 flex items-center gap-2.5">
            <span className="whitespace-nowrap">All Supported Markets</span>
            <select
              value={selectedInstrument}
              disabled={analyzing}
              onChange={(e) => handleInstrumentSelect(e.target.value)}
              className="bg-[#080D1B] border border-white/[0.14] rounded-xl px-3.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500 min-w-[220px]"
            >
              <option value="">Select one instrument...</option>
              {SUPPORTED_INSTRUMENTS.map((inst) => (
                <option key={inst.symbol} value={inst.symbol}>
                  {inst.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {/* Step 2: Four-Timeframe Chart Upload (Locked until 1 instrument selected) */}
      <section className="bunny-surface rounded-2xl p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-blue-300">
              Step 2 · Four Required Timeframes ({selectedInstrument || 'No Instrument Selected'})
            </div>
            <p className="text-xs text-slate-400">
              Upload exactly one 4H, 1H, 15M, and 5M screenshot for {selectedInstrument || 'your selected instrument'}.
            </p>
          </div>
          <div className="font-mono text-xs text-slate-300">{uploadedCount} / 4 loaded</div>
        </div>

        {!selectedInstrument ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#070B16] p-10 text-center space-y-2.5">
            <Lock className="w-6 h-6 text-slate-500 mx-auto" />
            <div className="text-sm font-medium text-white">
              Chart upload locked until an instrument is selected
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Choose XAUUSD, NAS100 / US100, or a supported Forex pair in Step 1 above to unlock the 4H, 1H, 15M, and 5M upload slots.
            </p>
          </div>
        ) : (
          <>
            {/* Simultaneous Bulk Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverBulk(true);
              }}
              onDragLeave={() => setDragOverBulk(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverBulk(false);
                if (e.dataTransfer.files?.length) {
                  void handleBulkFiles(e.dataTransfer.files);
                }
              }}
              onClick={() => bulkInputRef.current?.click()}
              className={`rounded-2xl border border-dashed p-5 text-center transition-colors cursor-pointer ${
                dragOverBulk
                  ? 'border-blue-400 bg-blue-500/10'
                  : 'border-white/[0.15] bg-[#070B16] hover:border-blue-500/40'
              }`}
            >
              <input
                ref={bulkInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleBulkFiles(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <div className="flex flex-col items-center gap-1.5">
                <Upload className="w-5 h-5 text-blue-400" />
                <div className="text-sm font-medium text-white">
                  Drop all 4 {selectedInstrument} screenshots together, or click to select
                </div>
                <div className="text-xs text-slate-400">
                  4H (Overall direction) · 1H (Market structure) · 15M (Setup ID) · 5M (Entry precision)
                </div>
              </div>
            </div>

            {/* 4 Individual Timeframe Slots */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {REQUIRED_TIMEFRAMES.map((key) => {
                const slot = slots[key];
                const role = TIMEFRAME_ROLES[key];
                const val = slotValidationMap[key];
                const slotErr = slotErrors[key];
                const isReplace = val?.actionRequired === 'REPLACE' || Boolean(slotErr);
                const isUncertain = val?.actionRequired === 'CONFIRM_UNCERTAIN';
                const isConfirmed = Boolean(confirmedUncertainSlots[key]);
                const isCleanOk = val?.actionRequired === 'OK';

                const borderClass = isReplace
                  ? 'border-rose-500/60'
                  : isUncertain && !isConfirmed
                    ? 'border-amber-400/60'
                    : isCleanOk || (isUncertain && isConfirmed)
                      ? 'border-teal-400/50'
                      : 'border-white/[0.08]';

                return (
                  <div
                    key={key}
                    className={`rounded-xl bg-[#070B16] border ${borderClass} overflow-hidden flex flex-col justify-between`}
                  >
                    <div>
                      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display text-sm font-semibold text-white">
                            {role.label}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{role.purpose}</div>
                        </div>
                        {slot && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setPreviewSlot(slot)}
                              title="Inspect chart"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSlots((prev) => {
                                  const next = { ...prev };
                                  delete next[key];
                                  return next;
                                });
                                resetValidationOnly(key);
                              }}
                              title={`Remove ${role.label}`}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/[0.06] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {slot ? (
                        <div className="relative h-40 bg-black/40">
                          <img
                            src={slot.dataUrl}
                            alt={`${selectedInstrument} ${key} uploaded chart`}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 px-3 py-2 bg-gradient-to-t from-black/95 to-transparent flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-200 truncate">{slot.fileName}</span>
                            <label className="text-[11px] font-medium text-blue-300 hover:text-blue-200 cursor-pointer whitespace-nowrap shrink-0">
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) void handleSingleSlotFile(key, file);
                                  e.target.value = '';
                                }}
                              />
                              Replace
                            </label>
                          </div>
                        </div>
                      ) : (
                        <label className="h-40 flex flex-col items-center justify-center gap-2 p-4 text-center cursor-pointer hover:bg-white/[0.02] transition-colors">
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) void handleSingleSlotFile(key, file);
                              e.target.value = '';
                            }}
                          />
                          <Upload className="w-5 h-5 text-slate-500" />
                          <span className="text-xs font-medium text-slate-300">
                            Upload {selectedInstrument} {key}
                          </span>
                          <span className="text-[11px] text-slate-500">PNG, JPG, WebP</span>
                        </label>
                      )}
                    </div>

                    {/* Per-slot Validation Feedback */}
                    {(val || slotErr) && (
                      <div className="p-3 border-t border-white/[0.06] text-[11px] space-y-2">
                        {val && (
                          <div className="flex items-center justify-between text-slate-400 font-mono">
                            <span>
                              {val.detectedInstrument} · {val.detectedTimeframe}
                            </span>
                            <span
                              className={
                                isReplace
                                  ? 'text-rose-400'
                                  : isUncertain && !isConfirmed
                                    ? 'text-amber-300'
                                    : 'text-teal-300'
                              }
                            >
                              {isReplace
                                ? 'REPLACE'
                                : isUncertain && !isConfirmed
                                  ? 'UNCERTAIN'
                                  : 'VERIFIED'}
                            </span>
                          </div>
                        )}

                        {(slotErr || val?.issueReason) && (
                          <p className={isReplace ? 'text-rose-300 leading-snug' : 'text-amber-200 leading-snug'}>
                            {slotErr || val?.issueReason}
                          </p>
                        )}

                        {isUncertain && (
                          <label className="flex items-start gap-2 pt-1 text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isConfirmed}
                              onChange={(e) =>
                                setConfirmedUncertainSlots((prev) => ({
                                  ...prev,
                                  [key]: e.target.checked,
                                }))
                              }
                              className="mt-0.5 rounded border-white/20 bg-black/40 text-blue-500 focus:ring-0"
                            />
                            <span>
                              I confirm this is a recent {selectedInstrument} {key} chart
                            </span>
                          </label>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Uncertain Confirmation Action Bar */}
        {validationState?.status === 'NEEDS_CONFIRMATION' && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 space-y-3">
            <div className="flex items-start gap-3 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-semibold text-white">
                  Confirmation Required Before {selectedInstrument} Analysis
                </div>
                <p>{validationState.overallMessage}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                disabled={!allUncertainConfirmed || analyzing}
                onClick={() => void runValidatedAnalysis(confirmedUncertainSlots)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Re-Validate Confirmed Charts &amp; Analyze
              </button>
            </div>
          </div>
        )}

        {/* Action & Risk Guardrail Footer */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-white/[0.06]">
          <div className="text-xs text-slate-400">
            Sizing Context:{' '}
            <strong className="font-mono text-slate-200">
              {formatCurrency(profile.accountBalance, profile.accountCurrency)}
            </strong>{' '}
            balance ·{' '}
            <strong className="font-mono text-teal-300">
              {profile.defaultRiskPercent.toFixed(2)}%
            </strong>{' '}
            risk limit · <span>{profile.brokerAccountType} ({profile.defaultMinLotSize} min lot)</span>
          </div>

          <button
            type="button"
            onClick={() => void runValidatedAnalysis()}
            disabled={!readyToValidate}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-display font-semibold transition-all cursor-pointer whitespace-nowrap"
          >
            {analyzing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Validating &amp; Analyzing...</span>
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                <span>Validate &amp; Analyze {selectedInstrument || 'Charts'}</span>
              </>
            )}
          </button>
        </div>

        {analyzing && stageMessage && (
          <div className="rounded-xl bg-blue-500/10 border border-blue-500/25 px-4 py-3 text-xs text-blue-200 flex items-center gap-3">
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-blue-400" />
            <span>{stageMessage}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300 flex items-start gap-3">
            <XCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Structured AI Analysis Result */}
      {result && (
        <section className="space-y-6">
          <div className="bunny-surface-elevated rounded-2xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/[0.07]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
                  <span className="font-mono text-teal-300">{result.marketCategory}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Single-Instrument Validation:{' '}
                    <strong className="text-teal-300">PASSED</strong>
                  </span>
                  {savedIds && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-blue-300">Saved to {result.instrument} Journal</span>
                    </>
                  )}
                </div>
                <h3 className="font-display text-2xl font-bold text-white">
                  {result.instrument} — {result.overallBias} Bias
                </h3>
              </div>

              <div className="flex items-center gap-6">
                <div>
                  <div className="text-[11px] text-slate-400">Extracted Price</div>
                  <div className="font-mono text-lg font-semibold text-white">
                    {result.currentPrice > 0 ? result.currentPrice : 'Unreadable'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Ranked Setups</div>
                  <div className="font-mono text-lg font-semibold text-blue-300">
                    {result.opportunities.length} / 2 max
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-8 space-y-2">
                <div className="text-xs font-medium text-slate-400">Bunny Intelligence Synthesis</div>
                <p className="text-sm text-slate-200 leading-relaxed">{result.executiveSummary}</p>
              </div>
              <div className="lg:col-span-4 rounded-xl bg-[#070B16] border border-white/[0.07] p-4 space-y-1.5">
                <div className="text-xs font-medium text-slate-300 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-teal-300" />
                  <span>4-Timeframe Alignment</span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{result.consistencyNotes}</p>
              </div>
            </div>

            {result.noTradeReason && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-3 text-xs text-amber-200">
                <strong>Quality Filter Note:</strong> {result.noTradeReason}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {result.timeframeReports.map((rep) => (
              <div key={rep.timeframe} className="bunny-surface rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-white">{rep.timeframe}</span>
                  <span
                    className={`font-mono text-xs font-medium ${
                      rep.bias === 'BULLISH'
                        ? 'text-teal-300'
                        : rep.bias === 'BEARISH'
                          ? 'text-rose-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {rep.bias}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {TIMEFRAME_ROLES[rep.timeframe]?.purpose || 'Structure'} ·{' '}
                  <span className="font-mono text-slate-200">{rep.detectedInstrument}</span>
                </div>
                <div className="text-xs font-medium text-blue-200">{rep.structure}</div>
                <p className="text-xs text-slate-300 leading-relaxed">{rep.summary}</p>
                {rep.keyLevels.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.06] space-y-1">
                    <div className="text-[11px] text-slate-400">Extracted Key Levels</div>
                    <div className="font-mono text-[11px] text-slate-200">
                      {rep.keyLevels.join(' · ')}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {result.opportunities.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-semibold text-white">
                  Ranked {result.instrument} Trade Opportunities
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('opportunities')}
                  className="text-xs font-medium text-blue-300 hover:text-blue-200 cursor-pointer"
                >
                  Manage in Trading Opportunities →
                </button>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                {result.opportunities.map((opp) => {
                  const oppCurrency = opp.accountCurrency || profile.accountCurrency;
                  const displayedUsdRisk = opp.minLotCheckPassed ? opp.estimatedRiskUsd : opp.riskUsdAtMinLot;
                  const displayedAccountRisk = opp.minLotCheckPassed ? opp.estimatedRiskAccount : opp.riskAccountAtMinLot;
                  const displayedPct =
                    opp.minLotCheckPassed
                      ? opp.riskPercent
                      : profile.accountBalance > 0
                        ? Number(((opp.riskAccountAtMinLot / profile.accountBalance) * 100).toFixed(2))
                        : 0;

                  return (
                    <div key={opp.rank} className="bunny-surface-elevated rounded-2xl p-6 space-y-5">
                      <div className="flex items-start justify-between gap-4">
                        <div className="space-y-1">
                          <div className="text-xs text-slate-400">
                            Rank #{opp.rank} · Quality{' '}
                            <strong className="text-violet-300 font-mono">{opp.setupQuality}</strong> ·{' '}
                            R:R <strong className="text-teal-300 font-mono">1:{opp.riskToReward}</strong> ·{' '}
                            <span className={opp.minLotCheckPassed ? 'text-teal-300 font-medium' : 'text-rose-400 font-medium'}>
                              {opp.minLotCheckPassed ? 'Risk Check PASSED' : 'Risk Check FAILED'}
                            </span>
                          </div>
                          <div className="font-display text-xl font-bold text-white">
                            {opp.instrument}{' '}
                            <span className={opp.orderType.startsWith('BUY') ? 'text-teal-300' : 'text-rose-400'}>
                              {opp.orderType}
                            </span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-[11px] text-slate-400">Position Size</div>
                          <div className="font-mono text-lg font-bold text-white">
                            {opp.minLotCheckPassed ? `${opp.recommendedLots.toFixed(2)} lots` : '0.00 lots'}
                          </div>
                          <div className={`font-mono text-[11px] ${opp.minLotCheckPassed ? 'text-teal-300' : 'text-rose-400'}`}>
                            {opp.minLotCheckPassed ? 'Within Risk Cap' : 'NO TRADE'}
                          </div>
                        </div>
                      </div>

                      {!opp.minLotCheckPassed && (
                        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200 space-y-1">
                          <div className="font-semibold text-rose-100">
                            {opp.conversionAvailable
                              ? 'NO TRADE — MINIMUM LOT EXCEEDS YOUR RISK LIMIT.'
                              : 'NO TRADE — VERIFIED CURRENCY CONVERSION UNAVAILABLE.'}
                          </div>
                          {opp.minLotWarning && <p>{opp.minLotWarning}</p>}
                        </div>
                      )}

                      {/* Verified Risk & FX Audit Strip */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] bg-[#070B16] border border-white/[0.06] rounded-xl p-3">
                        <div>
                          <div className="text-slate-400">
                            Risk in USD ({opp.minLotCheckPassed ? `${opp.recommendedLots.toFixed(2)} lots` : `${opp.minLotSizeUsed} min`})
                          </div>
                          <div className="font-mono font-semibold text-white mt-0.5">
                            ${displayedUsdRisk.toFixed(2)} USD
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Risk in {oppCurrency}</div>
                          <div className="font-mono font-semibold text-white mt-0.5">
                            {opp.conversionAvailable ? formatCurrency(displayedAccountRisk, oppCurrency) : 'Blocked'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">% of Balance</div>
                          <div className={`font-mono font-semibold mt-0.5 ${opp.minLotCheckPassed ? 'text-teal-300' : 'text-rose-400'}`}>
                            {opp.conversionAvailable ? `${displayedPct.toFixed(2)}%` : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-400">Contract Size</div>
                          <div className="font-mono font-semibold text-slate-200 mt-0.5">
                            {opp.contractSizeUsed} / lot
                          </div>
                        </div>
                        <div className="col-span-2 sm:col-span-4 pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-slate-400">
                          <span>
                            FX:{' '}
                            <strong className="font-mono text-slate-200">
                              {opp.conversionAvailable && opp.fxRateUsed
                                ? `${opp.fxRatePair} = ${opp.fxRateUsed.toFixed(4)}`
                                : 'Unavailable'}
                            </strong>
                          </span>
                          <span>
                            {opp.fxRateSource || 'No source'}
                            {opp.fxRateTimestamp ? ` · ${opp.fxRateTimestamp.replace('T', ' ').slice(0, 19)} UTC` : ''}
                          </span>
                        </div>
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
                        <div className="text-slate-400 font-medium">Invalidation Criteria</div>
                        <p className="text-slate-200 leading-relaxed">{opp.invalidationCriteria}</p>
                      </div>
                    </div>

                    <div className="text-xs text-slate-300 pt-2 border-t border-white/[0.06]">
                      <span className="text-slate-400">SMC Confluences: </span>
                      {opp.smcFactors.join(' · ')}
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Lightbox Chart Inspector Modal */}
      {previewSlot && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewSlot(null)}
        >
          <div
            className="max-w-5xl w-full bunny-surface-elevated rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
              <div className="text-sm font-medium text-white">
                {selectedInstrument} · {previewSlot.timeframe} Chart · {previewSlot.fileName}
              </div>
              <button
                type="button"
                onClick={() => setPreviewSlot(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 bg-black flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={previewSlot.dataUrl}
                alt={`${previewSlot.timeframe} preview`}
                className="max-w-full max-h-[75vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
