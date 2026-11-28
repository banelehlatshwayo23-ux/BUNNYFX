import React from 'react';
import { Menu, Plus } from 'lucide-react';
import type { AppSection } from './Sidebar.tsx';
import type { UserProfile } from '../types/trading.ts';
import { formatCurrency } from '../lib/riskEngine.ts';

interface TopBarProps {
  activeSection: AppSection;
  profile: UserProfile | null;
  onOpenMobileNav: () => void;
  onStartNewAnalysis: () => void;
}

const SECTION_TITLES: Record<AppSection, string> = {
  dashboard: 'Dashboard',
  'new-analysis': 'New Analysis',
  opportunities: 'Trading Opportunities',
  'risk-calculator': 'Risk Calculator',
  journal: 'Trading Journal',
  analytics: 'Performance Analytics',
  settings: 'Settings',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  profile,
  onOpenMobileNav,
  onStartNewAnalysis,
}) => {
  return (
    <header className="h-16 px-4 sm:px-8 border-b border-white/[0.07] bg-[#060A14]/90 backdrop-blur-md flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Mobile Menu + Breadcrumb */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.06]"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 hidden sm:inline whitespace-nowrap">BUNNY FX</span>
          <span className="text-slate-700 hidden sm:inline" aria-hidden="true">/</span>
          <h1 className="font-display font-semibold text-white truncate whitespace-nowrap">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      {/* Zone 2: Clean Account Risk Summary */}
      <div className="hidden md:flex items-center gap-4 text-xs text-slate-400 whitespace-nowrap shrink-0">
        {profile && (
          <>
            <span>
              Equity{' '}
              <strong className="font-mono text-slate-100 font-medium">
                {formatCurrency(profile.accountBalance, profile.accountCurrency)}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-700">·</span>
            <span>
              Risk Limit{' '}
              <strong className="font-mono text-teal-300 font-medium">
                {profile.defaultRiskPercent.toFixed(2)}%
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-700">·</span>
            <span>{profile.brokerAccountType}</span>
          </>
        )}
      </div>

      {/* Zone 3: Primary Action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onStartNewAnalysis}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Analysis</span>
        </button>
      </div>
    </header>
  );
};
