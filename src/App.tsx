import { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { JournalView } from './components/JournalView.tsx';
import { NewAnalysisView } from './components/NewAnalysisView.tsx';
import { OpportunitiesView } from './components/OpportunitiesView.tsx';
import { RiskCalculatorView } from './components/RiskCalculatorView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { Sidebar, type AppSection } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import { auth } from './lib/firebase.ts';
import {
  DEFAULT_USER_PROFILE,
  ensureUserProfile,
  subscribeAnalyses,
  subscribeJournalEntries,
  subscribeOpportunities,
  subscribeUserProfile,
} from './services/firestoreService.ts';
import type {
  ChartAnalysis,
  JournalEntry,
  TradeOpportunity,
  UserProfile,
} from './types/trading.ts';

function WorkspaceApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [analyses, setAnalyses] = useState<ChartAnalysis[]>([]);
  const [opportunities, setOpportunities] = useState<TradeOpportunity[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [activeSection, setActiveSection] = useState<AppSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setAnalyses([]);
        setOpportunities([]);
        setJournalEntries([]);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    let active = true;
    void ensureUserProfile(
      user.uid,
      user.displayName || 'BUNNY FX Trader',
      user.email || undefined
    ).catch((err) => {
      if (active && err instanceof Error) setFatalError(err);
    });

    const unsubProfile = subscribeUserProfile(
      user.uid,
      (p) => {
        if (active && p) setProfile(p);
      },
      (err) => {
        if (active) setFatalError(err);
      }
    );

    const unsubAnalyses = subscribeAnalyses(
      user.uid,
      (items) => {
        if (active) setAnalyses(items);
      },
      (err) => {
        if (active) setFatalError(err);
      }
    );

    const unsubOpps = subscribeOpportunities(
      user.uid,
      (items) => {
        if (active) setOpportunities(items);
      },
      (err) => {
        if (active) setFatalError(err);
      }
    );

    const unsubJournal = subscribeJournalEntries(
      user.uid,
      (items) => {
        if (active) setJournalEntries(items);
      },
      (err) => {
        if (active) setFatalError(err);
      }
    );

    return () => {
      active = false;
      unsubProfile();
      unsubAnalyses();
      unsubOpps();
      unsubJournal();
    };
  }, [authReady, user]);

  if (fatalError) {
    throw fatalError;
  }

  const effectiveProfile: UserProfile | null = useMemo(() => {
    if (profile) return profile;
    if (!user) return null;
    return DEFAULT_USER_PROFILE(
      user.uid,
      user.displayName || 'BUNNY FX Trader',
      user.email || undefined
    ) as UserProfile;
  }, [profile, user]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#060A14] flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-blue-400" />
          <span>Initializing BUNNY FX...</span>
        </div>
      </div>
    );
  }

  if (!user || !effectiveProfile) {
    return <AuthGate />;
  }

  const activeOpportunitiesCount = opportunities.filter((o) => o.status === 'ACTIVE').length;
  const openTradesCount = journalEntries.filter((e) => e.status === 'OPEN').length;

  return (
    <div className="min-h-screen bg-[#060A14] text-slate-100 flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        activeOpportunitiesCount={activeOpportunitiesCount}
        openTradesCount={openTradesCount}
        userDisplayName={effectiveProfile.displayName}
        userEmail={effectiveProfile.email}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeSection={activeSection}
          profile={effectiveProfile}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onStartNewAnalysis={() => setActiveSection('new-analysis')}
        />

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {activeSection === 'dashboard' && (
            <DashboardView
              profile={effectiveProfile}
              analyses={analyses}
              opportunities={opportunities}
              journalEntries={journalEntries}
              onNavigate={setActiveSection}
            />
          )}
          {activeSection === 'new-analysis' && (
            <NewAnalysisView profile={effectiveProfile} onNavigate={setActiveSection} />
          )}
          {activeSection === 'opportunities' && (
            <OpportunitiesView
              profile={effectiveProfile}
              opportunities={opportunities}
              onNavigate={setActiveSection}
            />
          )}
          {activeSection === 'risk-calculator' && (
            <RiskCalculatorView profile={effectiveProfile} />
          )}
          {activeSection === 'journal' && (
            <JournalView
              profile={effectiveProfile}
              journalEntries={journalEntries}
              analyses={analyses}
            />
          )}
          {activeSection === 'analytics' && (
            <AnalyticsView profile={effectiveProfile} journalEntries={journalEntries} />
          )}
          {activeSection === 'settings' && <SettingsView profile={effectiveProfile} />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
