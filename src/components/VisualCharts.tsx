import React from 'react';
import type { AccountCurrency, MarketCategory, OrderType } from '../types/trading.ts';
import { formatCurrency, getInstrumentDecimals } from '../lib/riskEngine.ts';

interface PriceLadderProps {
  instrument: string;
  marketCategory: MarketCategory;
  orderType: OrderType;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  tp3: number;
}

export const PriceLadderChart: React.FC<PriceLadderProps> = ({
  instrument,
  marketCategory,
  orderType,
  entryPrice,
  stopLoss,
  tp1,
  tp2,
  tp3,
}) => {
  const decimals = getInstrumentDecimals(instrument, marketCategory);
  const prices = [stopLoss, entryPrice, tp1, tp2, tp3].filter((v) => Number.isFinite(v) && v > 0);
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices);
  const span = maxP - minP || 1;

  const isBuy = orderType.startsWith('BUY');
  const toPct = (val: number) => ((val - minP) / span) * 100;

  const levels = [
    { key: 'SL', label: 'Stop Loss', price: stopLoss, color: 'bg-rose-500', text: 'text-rose-400' },
    { key: 'ENTRY', label: orderType, price: entryPrice, color: 'bg-blue-400', text: 'text-blue-300' },
    { key: 'TP1', label: 'TP 1', price: tp1, color: 'bg-teal-400', text: 'text-teal-300' },
    { key: 'TP2', label: 'TP 2', price: tp2, color: 'bg-teal-400', text: 'text-teal-300' },
    { key: 'TP3', label: 'TP 3', price: tp3, color: 'bg-violet-400', text: 'text-violet-300' },
  ].sort((a, b) => b.price - a.price);

  const entryPct = toPct(entryPrice);
  const slPct = toPct(stopLoss);
  const tp3Pct = toPct(tp3);

  const riskLeft = Math.min(entryPct, slPct);
  const riskWidth = Math.abs(entryPct - slPct);
  const rewardLeft = Math.min(entryPct, tp3Pct);
  const rewardWidth = Math.abs(tp3Pct - entryPct);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Price Geometry Ladder</span>
        <span className="font-mono text-slate-300">
          {isBuy ? 'Long Execution' : 'Short Execution'} · {instrument}
        </span>
      </div>

      {/* Horizontal visual bar */}
      <div className="relative h-7 rounded-lg bg-[#080D1B] border border-white/[0.08] overflow-hidden">
        <div
          className="absolute top-0 bottom-0 bg-rose-500/20 border-x border-rose-500/40"
          style={{ left: `${riskLeft}%`, width: `${Math.max(2, riskWidth)}%` }}
        />
        <div
          className="absolute top-0 bottom-0 bg-teal-400/15 border-x border-teal-400/35"
          style={{ left: `${rewardLeft}%`, width: `${Math.max(2, rewardWidth)}%` }}
        />
        {levels.map((lvl) => (
          <div
            key={lvl.key}
            title={`${lvl.label}: ${lvl.price.toFixed(decimals)}`}
            className={`absolute top-1 bottom-1 w-0.5 ${lvl.color}`}
            style={{ left: `calc(${toPct(lvl.price)}% - 1px)` }}
          />
        ))}
      </div>

      {/* Clean tabular price levels */}
      <div className="grid grid-cols-5 gap-2 text-xs">
        {[
          { k: 'Stop Loss', v: stopLoss, c: 'text-rose-400' },
          { k: 'Entry', v: entryPrice, c: 'text-blue-300' },
          { k: 'Target 1', v: tp1, c: 'text-teal-300' },
          { k: 'Target 2', v: tp2, c: 'text-teal-300' },
          { k: 'Target 3', v: tp3, c: 'text-violet-300' },
        ].map((item) => (
          <div key={item.k} className="bg-[#080D1B]/80 border border-white/[0.06] rounded-lg px-2.5 py-2">
            <div className="text-[11px] text-slate-400">{item.k}</div>
            <div className={`font-mono font-medium mt-0.5 ${item.c}`}>{item.v.toFixed(decimals)}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface EquityPoint {
  label: string;
  equity: number;
  pnl: number;
}

export const EquityCurveChart: React.FC<{
  points: EquityPoint[];
  currency: AccountCurrency;
  height?: number;
}> = ({ points, currency, height = 220 }) => {
  if (points.length < 2) {
    return (
      <div
        className="w-full flex items-center justify-center rounded-xl bg-[#070B16] border border-white/[0.06] text-xs text-slate-400"
        style={{ height }}
      >
        Close at least one trade in the Trading Journal to plot your equity curve.
      </div>
    );
  }

  const width = 760;
  const padX = 48;
  const padY = 24;
  const values = points.map((p) => p.equity);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || Math.max(10, maxVal * 0.05);

  const coords = points.map((pt, i) => {
    const x = padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (pt.equity - minVal) / range) * (height - padY * 2);
    return { x, y, ...pt };
  });

  const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const netPositive = points[points.length - 1].equity >= points[0].equity;
  const strokeColor = netPositive ? '#2DD4BF' : '#FB7185';
  const gradId = netPositive ? 'eqGradPos' : 'eqGradNeg';

  return (
    <div className="w-full overflow-hidden">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padY + t * (height - padY * 2);
          const val = maxVal - t * range;
          return (
            <g key={t}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="rgba(148,163,184,0.10)"
                strokeDasharray="3 4"
              />
              <text
                x={padX - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-500 text-[10px] font-mono"
              >
                {formatCurrency(val, currency)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#${gradId})`} />
        <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.25" strokeLinejoin="round" />

        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="3.5" fill="#060A14" stroke={strokeColor} strokeWidth="2">
              <title>{`${c.label}: ${formatCurrency(c.equity, currency)} (${c.pnl >= 0 ? '+' : ''}${formatCurrency(c.pnl, currency)})`}</title>
            </circle>
          </g>
        ))}
      </svg>
    </div>
  );
};
