import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calculator,
  Compass,
  LogOut,
  ScanSearch,
  Settings,
  X,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.ts';

export type AppSection =
  | 'dashboard'
  | 'new-analysis'
  | 'opportunities'
  | 'risk-calculator'
  | 'journal'
  | 'analytics'
  | 'settings';

interface SidebarProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  activeOpportunitiesCount: number;
  openTradesCount: number;
  userDisplayName: string;
  userEmail?: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Compass },
  { id: 'new-analysis', label: 'New Analysis', icon: ScanSearch },
  { id: 'opportunities', label: 'Trading Opportunities', icon: Activity },
  { id: 'risk-calculator', label: 'Risk Calculator', icon: Calculator },
  { id: 'journal', label: 'Trading Journal', icon: BookOpen },
  { id: 'analytics', label: 'Performance Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  activeOpportunitiesCount,
  openTradesCount,
  userDisplayName,
  userEmail,
  mobileOpen,
  onCloseMobile,
}) => {
  const [emblemBroken, setEmblemBroken] = useState(false);

  const handleNav = (id: AppSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const content = (
    <div className="flex flex-col h-full bg-[#080D1A] border-r border-white/[0.07] w-[260px] select-none">
      {/* Brand Lockup */}
      <div className="px-5 py-5 flex items-center justify-between border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-3 text-left cursor-pointer"
        >
          {!emblemBroken ? (
            <img
              src="/src/assets/images/bunny_fx_emblem_1795844842209.jpg"
              alt="BUNNY FX emblem"
              referrerPolicy="no-referrer"
              onError={() => setEmblemBroken(true)}
              className="w-8 h-8 rounded-lg object-cover border border-blue-500/30 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-lg bg-blue-600/20 border border-blue-500/40 flex items-center justify-center font-display font-bold text-xs text-blue-300 shrink-0">
              BF
            </div>
          )}
          <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
            BUNNY FX
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count =
            item.id === 'opportunities'
              ? activeOpportunitiesCount
              : item.id === 'journal'
                ? openTradesCount
                : 0;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-blue-600/15 text-white border border-blue-500/30'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span className="font-mono text-xs text-teal-300 shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="p-4 border-t border-white/[0.06] space-y-3">
        <div className="min-w-0">
          <div className="text-sm font-medium text-slate-200 truncate">{userDisplayName}</div>
          {userEmail && <div className="text-xs text-slate-500 truncate">{userEmail}</div>}
        </div>
        <button
          type="button"
          onClick={() => void signOut(auth)}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-white/[0.08] text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{content}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
