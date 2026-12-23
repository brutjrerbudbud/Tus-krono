import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  Clock,
  FileSpreadsheet,
  Moon,
  RefreshCw,
  Sun,
  Target,
} from 'lucide-react';
import { CalendarView } from './components/CalendarView';
import { ScreensaverOverlay } from './components/ScreensaverOverlay';
import { StatsView } from './components/StatsView';
import { SyncView } from './components/SyncView';
import { TargetScoreModal } from './components/TargetScoreModal';
import { TimerView } from './components/TimerView';
import { TrialExamsView } from './components/TrialExamsView';
import { useTusTimer } from './hooks/useTusTimer';
import {
  ActiveTab,
  AppSettings,
  AppState,
  LiveTimerSyncState,
  ScheduleConfig,
  StudySession,
  TrialExam,
  TusSubjectId,
} from './types';
import {
  computeStudyStats,
  getTusCountdown,
  toLocalDateKey,
} from './utils/dateAndStats';
import { loadState, mergeAppStates, saveState } from './utils/storage';
import {
  computeTargetScorePlan,
  getPrioritySubjectsForTarget,
} from './utils/targetScoreEngine';

export function App() {
  const [state, setState] = useState<AppState>(() => loadState());
  const [activeTab, setActiveTab] = useState<ActiveTab>('timer');
  const [manualScreensaver, setManualScreensaver] = useState(false);
  const [autoLandscapeActive, setAutoLandscapeActive] = useState(false);
  const [targetModalOpen, setTargetModalOpen] = useState(false);

  const subjectId: TusSubjectId = state.activeSubjectId || 'patoloji';
  const suppressAutoSyncRef = useRef(false);
  const syncInFlightRef = useRef(false);
  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const triggerPeerSync = useCallback(async () => {
    const curr = stateRef.current;
    const peer = (curr.settings.syncPeerUrl || '').trim().replace(/\/+$/, '');
    if (!peer || syncInFlightRef.current) return;

    syncInFlightRef.current = true;
    try {
      const res = await fetch(`${peer}/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-TUS-PIN': curr.settings.syncPin || '4873',
        },
        body: JSON.stringify(curr),
      });
      if (!res.ok) return;
      const remote = (await res.json()) as AppState;
      if (remote && Array.isArray(remote.sessions)) {
        suppressAutoSyncRef.current = true;
        setState((prev) => mergeAppStates(prev, remote));
      }
    } catch {
      // Peer offline or different Wi-Fi; silent fail to save battery
    } finally {
      syncInFlightRef.current = false;
    }
  }, []);

  // Persist state, push to Electron LAN sync server, and debounce full-state auto-sync to peer
  useEffect(() => {
    saveState(state);
    window.tusDesktop?.pushState(state);

    if (suppressAutoSyncRef.current) {
      suppressAutoSyncRef.current = false;
      return;
    }

    const peer = (state.settings.syncPeerUrl || '').trim();
    if (!peer) return;

    const debounceId = window.setTimeout(() => {
      void triggerPeerSync();
    }, 1200);
    return () => window.clearTimeout(debounceId);
  }, [state, triggerPeerSync]);

  // Auto-sync on app open and when returning to foreground (Android/PC resume)
  useEffect(() => {
    void triggerPeerSync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void triggerPeerSync();
      }
    };
    const onFocus = () => {
      void triggerPeerSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [triggerPeerSync]);

  // Apply light/dark UI theme cleanly on document root
  useEffect(() => {
    const theme = state.settings.theme || 'light';
    document.documentElement.setAttribute('data-theme', theme);
  }, [state.settings.theme]);

  // Receive real-time merged state from Android peer when Electron sync server handles a request
  useEffect(() => {
    if (!window.tusDesktop?.onRemoteMergedState) return;
    const unsub = window.tusDesktop.onRemoteMergedState((remoteMerged) => {
      suppressAutoSyncRef.current = true;
      setState((prev) => mergeAppStates(prev, remoteMerged));
    });
    return unsub;
  }, []);

  // Capture Google OAuth2 implicit access_token from URL hash if redirected back
  useEffect(() => {
    if (!window.location.hash || !window.location.hash.includes('access_token=')) return;
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get('access_token');
    if (token) {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, googleCalendarToken: token, updatedAt: Date.now() },
      }));
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  // Automatic landscape screensaver detection for phones (compact viewport height in landscape)
  useEffect(() => {
    const checkOrientation = () => {
      if (!state.settings.autoLandscapeScreensaver) {
        setAutoLandscapeActive(false);
        return;
      }
      const isLandscapeMobile =
        window.innerWidth > window.innerHeight && window.innerHeight <= 540;
      setAutoLandscapeActive(isLandscapeMobile);
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, [state.settings.autoLandscapeScreensaver]);

  // Keyboard shortcut 'F' on PC to toggle OLED screensaver focus mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'f' || e.key === 'F') {
        setManualScreensaver((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSaveSession = useCallback((session: StudySession) => {
    setState((prev) => ({
      ...prev,
      sessions: [session, ...prev.sessions],
    }));
  }, []);

  const handleSelectSubject = useCallback((nextSubjectId: TusSubjectId) => {
    setState((prev) => ({
      ...prev,
      activeSubjectId: nextSubjectId,
      activeSubjectUpdatedAt: Date.now(),
    }));
  }, []);

  const handleLiveTimerChange = useCallback((snapshot: LiveTimerSyncState) => {
    setState((prev) => ({
      ...prev,
      liveTimer: snapshot,
    }));
  }, []);

  const handleUpdateSessionMeta = useCallback(
    (sessionId: string, questionsSolved?: number, note?: string) => {
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                questionsSolved: questionsSolved ?? s.questionsSolved,
                note: note ?? s.note,
                updatedAt: Date.now(),
              }
            : s
        ),
      }));
    },
    []
  );

  const handleEditSession = useCallback(
    (sessionId: string, patch: Partial<StudySession>) => {
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === sessionId ? { ...s, ...patch, updatedAt: Date.now() } : s
        ),
      }));
    },
    []
  );

  const handleDeleteSession = useCallback((sessionId: string) => {
    setState((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) =>
        s.id === sessionId ? { ...s, deleted: true, updatedAt: Date.now() } : s
      ),
    }));
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        ...patch,
        updatedAt: Date.now(),
      },
    }));
  }, []);

  const handleUpdateSchedule = useCallback((patch: Partial<ScheduleConfig>) => {
    setState((prev) => ({
      ...prev,
      schedule: { ...prev.schedule, ...patch, updatedAt: Date.now() },
    }));
  }, []);

  const handleAddExam = useCallback((exam: TrialExam) => {
    setState((prev) => ({
      ...prev,
      exams: [...prev.exams, exam],
    }));
  }, []);

  const handleDeleteExam = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      exams: prev.exams.map((e) =>
        e.id === id ? { ...e, deleted: true, updatedAt: Date.now() } : e
      ),
    }));
  }, []);

  const timer = useTusTimer({
    schedule: state.schedule,
    subjectId,
    onSaveSession: handleSaveSession,
    syncedLiveTimer: state.liveTimer,
    onLiveTimerChange: handleLiveTimerChange,
  });

  const todayKey = toLocalDateKey();
  const stats = useMemo(
    () => computeStudyStats(state.sessions, state.settings.dailyGoalMin, todayKey),
    [state.sessions, state.settings.dailyGoalMin, todayKey]
  );

  const targetPlan = useMemo(
    () => computeTargetScorePlan(state.settings, state.exams),
    [
      state.settings.targetTusScore,
      state.settings.targetScoreType,
      state.settings.tusExamDate,
      state.exams,
    ]
  );

  const prioritySubjects = useMemo(
    () => getPrioritySubjectsForTarget(targetPlan, stats.subjectTotalsWeek, 2),
    [targetPlan, stats.subjectTotalsWeek]
  );

  const handleApplyTargetScore = useCallback(
    (
      nextScore: number,
      nextType: 'klinik' | 'temel',
      branchLabel?: string,
      autoAdapt: boolean = state.settings.autoAdaptToTargetScore
    ) => {
      setState((prev) => {
        const nextSettingsBase: AppSettings = {
          ...prev.settings,
          targetTusScore: nextScore,
          targetScoreType: nextType,
          targetBranchName: branchLabel,
          updatedAt: Date.now(),
        };
        if (!autoAdapt) {
          return { ...prev, settings: nextSettingsBase };
        }
        const nextPlan = computeTargetScorePlan(nextSettingsBase, prev.exams);
        return {
          ...prev,
          settings: {
            ...nextSettingsBase,
            dailyGoalMin: nextPlan.recommendedDailyMin,
            weeklyGoalMin: nextPlan.recommendedWeeklyMin,
            subjectWeeklyGoalsMin: nextPlan.recommendedSubjectWeeklyMin,
          },
          schedule: timer.isActive
            ? prev.schedule
            : {
                ...prev.schedule,
                ...nextPlan.recommendedSchedule,
                updatedAt: Date.now(),
              },
        };
      });
    },
    [state.settings.autoAdaptToTargetScore, timer.isActive]
  );

  const handleApplyAllToTargetPlan = useCallback(() => {
    setState((prev) => {
      const plan = computeTargetScorePlan(prev.settings, prev.exams);
      return {
        ...prev,
        settings: {
          ...prev.settings,
          dailyGoalMin: plan.recommendedDailyMin,
          weeklyGoalMin: plan.recommendedWeeklyMin,
          subjectWeeklyGoalsMin: plan.recommendedSubjectWeeklyMin,
          updatedAt: Date.now(),
        },
        schedule: timer.isActive
          ? prev.schedule
          : {
              ...prev.schedule,
              ...plan.recommendedSchedule,
              updatedAt: Date.now(),
            },
      };
    });
  }, [timer.isActive]);

  const tusCountdown = getTusCountdown(state.settings.tusExamDate);
  const showScreensaver = manualScreensaver || autoLandscapeActive;

  const navItems: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    { id: 'timer', label: 'Kronometre', icon: <Clock size={18} /> },
    { id: 'calendar', label: 'Takvim', icon: <CalendarDays size={18} /> },
    { id: 'stats', label: 'İstatistik', icon: <BarChart3 size={18} /> },
    { id: 'exams', label: 'Denemeler', icon: <FileSpreadsheet size={18} /> },
    { id: 'sync', label: 'Sync & Ayar', icon: <RefreshCw size={18} /> },
  ];

  return (
    <div className="app-shell">
      {/* Top Header with Persistent TUS Countdown */}
      <header className="top-bar">
        <div className="brand-group">
          <div className="brand-mark">TUS</div>
          <div>
            <div className="brand-title">TUS Kronometre</div>
            <div className="brand-sub">Odak · Takvim · Deneme</div>
          </div>
        </div>

        <div className="top-bar-right">
          <button
            type="button"
            className="target-score-pill"
            onClick={() => setTargetModalOpen(true)}
            title="Hedef TUS puanını değiştir — tüm uygulama buna göre şekillenir"
          >
            <Target size={14} />
            <div className="target-pill-text">
              <span>Hedef</span>
              <strong className="tabular-nums">
                {state.settings.targetTusScore.toFixed(1)}{' '}
                {state.settings.targetScoreType === 'temel' ? 'T' : 'K'}
              </strong>
            </div>
          </button>

          <button
            type="button"
            className="theme-toggle-btn"
            onClick={() =>
              handleUpdateSettings({
                theme: (state.settings.theme || 'light') === 'light' ? 'dark' : 'light',
              })
            }
            title={
              (state.settings.theme || 'light') === 'light'
                ? 'Koyu OLED temaya geç'
                : 'Aydınlık sleek temaya geç'
            }
          >
            {(state.settings.theme || 'light') === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>

          <button
            type="button"
            className="tus-countdown-pill"
            onClick={() => setActiveTab('sync')}
            title="Sınav tarihini değiştirmek için tıkla"
          >
            <span className="countdown-title">{state.settings.tusExamTitle}</span>
            <strong className="countdown-val tabular-nums">
              {tusCountdown.isPast
                ? 'Sınav Günü!'
                : `${tusCountdown.days} gün ${tusCountdown.hours} sa`}
            </strong>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="main-content">
        {activeTab === 'timer' && (
          <TimerView
            mode={timer.mode}
            onSwitchMode={timer.switchMode}
            subjectId={subjectId}
            onSelectSubject={handleSelectSubject}
            schedule={state.schedule}
            onUpdateSchedule={handleUpdateSchedule}
            examSimMin={timer.examSimMin}
            onChangeExamSimMin={timer.setExamSimMin}
            examSimLabel={timer.examSimLabel}
            onChangeExamSimLabel={timer.setExamSimLabel}
            isRunning={timer.isRunning}
            isActive={timer.isActive}
            waitingForNext={timer.waitingForNext}
            displaySec={timer.displaySec}
            progressRatio={timer.progressRatio}
            blocks={timer.blocks}
            currentBlock={timer.currentBlock}
            currentBlockIndex={timer.currentBlockIndex}
            todaySec={stats.todaySec}
            dailyGoalMin={state.settings.dailyGoalMin}
            streakDays={stats.streakDays}
            lastCompleted={timer.lastCompleted}
            onSaveSessionMeta={handleUpdateSessionMeta}
            onDismissCompleted={timer.dismissCompletedDraft}
            onToggleRunning={timer.toggleRunning}
            onFinishAndSave={timer.finishAndSave}
            onReset={timer.resetWithoutSaving}
            onSkipBlock={timer.skipCurrentBlock}
            onOpenScreensaver={() => setManualScreensaver(true)}
            targetPlan={targetPlan}
            prioritySubjects={prioritySubjects}
            onOpenTargetModal={() => setTargetModalOpen(true)}
            onApplyTargetSchedule={() =>
              handleUpdateSchedule(targetPlan.recommendedSchedule)
            }
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            sessions={state.sessions}
            settings={state.settings}
            targetPlan={targetPlan}
            onUpdateSettings={handleUpdateSettings}
            onAddSession={handleSaveSession}
            onEditSession={handleEditSession}
            onDeleteSession={handleDeleteSession}
            onOpenTargetModal={() => setTargetModalOpen(true)}
          />
        )}

        {activeTab === 'stats' && (
          <StatsView
            state={state}
            stats={stats}
            targetPlan={targetPlan}
            sessions={state.sessions}
            settings={state.settings}
            onUpdateSettings={handleUpdateSettings}
            onOpenTargetModal={() => setTargetModalOpen(true)}
          />
        )}

        {activeTab === 'exams' && (
          <TrialExamsView
            exams={state.exams}
            settings={state.settings}
            targetPlan={targetPlan}
            onUpdateSettings={handleUpdateSettings}
            onAddExam={handleAddExam}
            onDeleteExam={handleDeleteExam}
            onOpenTargetModal={() => setTargetModalOpen(true)}
          />
        )}

        {activeTab === 'sync' && (
          <SyncView
            state={state}
            onUpdateSettings={handleUpdateSettings}
            onReplaceState={setState}
          />
        )}
      </main>

      {/* Bottom / Responsive Navigation Bar */}
      <nav className="bottom-nav" aria-label="Ana menü">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-btn ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* Pure Black OLED Screensaver / Landscape Focus Mode */}
      <ScreensaverOverlay
        visible={showScreensaver}
        displaySec={timer.displaySec}
        progressRatio={timer.progressRatio}
        isRunning={timer.isRunning}
        mode={timer.mode}
        subjectId={subjectId}
        currentBlock={timer.currentBlock}
        totalBlocks={timer.blocks.length}
        examSimLabel={timer.examSimLabel}
        tusExamDate={state.settings.tusExamDate}
        dimLevel={state.settings.screensaverDimLevel}
        onChangeDimLevel={(lvl) => handleUpdateSettings({ screensaverDimLevel: lvl })}
        onToggleRunning={timer.toggleRunning}
        onExit={() => {
          setManualScreensaver(false);
          setAutoLandscapeActive(false);
        }}
      />

      {/* Target Score & Auto-Shaping Planner Modal */}
      <TargetScoreModal
        open={targetModalOpen}
        settings={state.settings}
        plan={targetPlan}
        onClose={() => setTargetModalOpen(false)}
        onApplyTargetScore={handleApplyTargetScore}
        onToggleAutoAdapt={(enabled) =>
          handleUpdateSettings({ autoAdaptToTargetScore: enabled })
        }
        onApplyAllToApp={handleApplyAllToTargetPlan}
      />
    </div>
  );
}

export default App;
