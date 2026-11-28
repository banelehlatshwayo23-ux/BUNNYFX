import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, BarChart3, Layers, ShieldCheck } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase.ts';

export const AuthGate: React.FC = () => {
  const [signingIn, setSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [emblemBroken, setEmblemBroken] = useState(false);
  const [backdropBroken, setBackdropBroken] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setErrorMsg(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';
      setErrorMsg(msg);
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060A14] bunny-grid-bg text-slate-100 flex flex-col">
      {/* Clean 3-zone top bar */}
      <header className="w-full max-w-7xl mx-auto px-6 py-5 flex items-center justify-between gap-8 border-b border-white/[0.06]">
        <div className="flex items-center gap-3 shrink-0">
          {!emblemBroken ? (
            <img
              src="/src/assets/images/bunny_fx_emblem_1795844842209.jpg"
              alt="BUNNY FX geometric emblem"
              referrerPolicy="no-referrer"
              onError={() => setEmblemBroken(true)}
              className="w-8 h-8 rounded-lg object-cover border border-blue-500/30"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center font-display font-bold text-xs text-blue-300">
              BF
            </div>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            BUNNY FX
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-400">
          <span className="whitespace-nowrap shrink-0">XAUUSD</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="whitespace-nowrap shrink-0">Forex Majors &amp; Minors</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="whitespace-nowrap shrink-0">NAS100</span>
        </nav>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={signingIn}
          className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {signingIn ? 'Connecting...' : 'Sign In'}
        </button>
      </header>

      {/* Main Hero Split */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center space-y-8">
          <div className="space-y-4">
            <div className="text-xs font-medium text-teal-300 tracking-wide">
              Multi-Timeframe Vision · Smart Money Concepts · Small-Account Risk Engine
            </div>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] max-w-xl" style={{ textWrap: 'balance' }}>
              Precision chart intelligence before every pending order.
            </h1>
            <p className="text-base text-slate-300 leading-relaxed max-w-xl">
              Upload your 4H, 1H, 15M, and 5M charts simultaneously. BUNNY FX validates cross-timeframe alignment, maps liquidity sweeps, order blocks, and fair value gaps, and enforces strict position sizing for your account.
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 disabled:opacity-60 text-white font-display font-semibold text-sm transition-all shadow-lg shadow-blue-950/50 cursor-pointer whitespace-nowrap"
            >
              <span>{signingIn ? 'Signing in with Google...' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            {errorMsg && (
              <p className="text-xs text-rose-400 max-w-md">{errorMsg}</p>
            )}
            <p className="text-xs text-slate-400">
              Private Firestore persistence · Server-side AI vision analysis · Zero broker lock-in
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-white/[0.08]">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-blue-300 text-sm font-medium">
                <Layers className="w-4 h-4 shrink-0" />
                <span>4-Chart Sync</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Simultaneous 4H, 1H, 15M, and 5M structure &amp; price validation.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-teal-300 text-sm font-medium">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Min-Lot Guard</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Blocks trades whose minimum lot exceeds your account risk budget.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-violet-300 text-sm font-medium">
                <BarChart3 className="w-4 h-4 shrink-0" />
                <span>Real Journal</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Separates generated setups from actual executed entries &amp; P&amp;L.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 flex items-stretch">
          <div className="relative w-full rounded-2xl overflow-hidden bunny-surface-elevated min-h-[340px] flex flex-col justify-end">
            {!backdropBroken ? (
              <img
                src="/src/assets/images/market_topology_backdrop_1795844843212.jpg"
                alt="BUNNY FX 3D liquidity depth market topology visualization"
                referrerPolicy="no-referrer"
                onError={() => setBackdropBroken(true)}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-blue-950/60 via-[#080F24] to-violet-950/50" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#060A14] via-[#060A14]/45 to-transparent" />
            <div className="relative p-7 space-y-3">
              <div className="text-xs font-mono text-teal-300">
                BUNNY INTELLIGENCE ENGINE
              </div>
              <p className="font-display text-lg font-semibold text-white">
                Conditional BUY STOP, SELL STOP, BUY LIMIT &amp; SELL LIMIT plans — never forced trades.
              </p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                <span>BOS &amp; CHoCH</span>
                <span aria-hidden="true">·</span>
                <span>Liquidity Sweeps</span>
                <span aria-hidden="true">·</span>
                <span>Order Blocks</span>
                <span aria-hidden="true">·</span>
                <span>Fair Value Gaps</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
