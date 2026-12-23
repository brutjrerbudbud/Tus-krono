import { DEFAULT_PRESETS } from '../data/tusSubjects';
import { AppSettings, AppState, StudySession, TrialExam } from '../types';

const STORAGE_KEY = 'tus_kronometre_state_v1';

function getNextDefaultTusDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  // TUS is typically held in March (1. Dönem) and August/September (2. Dönem)
  const march = new Date(year, 2, 22);
  const august = new Date(year, 7, 23);
  if (now < march) return `${year}-03-22`;
  if (now < august) return `${year}-08-23`;
  return `${year + 1}-03-21`;
}

export function getDefaultSettings(): AppSettings {
  return {
    theme: 'light',
    dailyGoalMin: 480, // 8 saat
    weeklyGoalMin: 3000, // 50 saat
    enableSubjectWeeklyGoals: false,
    subjectWeeklyGoalsMin: {},
    tusExamDate: getNextDefaultTusDate(),
    tusExamTitle: 'Sonraki TUS',
    targetTusScore: 68.0,
    targetScoreType: 'klinik',
    targetBranchName: 'Radyoloji',
    autoAdaptToTargetScore: true,
    autoLandscapeScreensaver: true,
    screensaverDimLevel: 0.85,
    showEmptyPastDaysRed: false,
    syncPeerUrl: '',
    syncPin: '4873',
    googleCalendarId: 'primary',
    googleCalendarToken: '',
    googleOAuthClientId: '',
    googleCalendarSyncedIds: [],
    geminiApiKey: '',
    updatedAt: Date.now(),
  };
}

export function getDefaultState(): AppState {
  const now = Date.now();
  return {
    version: 1,
    sessions: [],
    exams: [],
    settings: getDefaultSettings(),
    schedule: {
      studyMin: 50,
      breakMin: 10,
      repeats: 5,
      autoAdvance: true,
      soundEnabled: true,
      vibrateEnabled: true,
      soundTheme: 'chime',
      updatedAt: now,
    },
    presets: DEFAULT_PRESETS,
    presetsUpdatedAt: now,
    activeSubjectId: 'patoloji',
    activeSubjectUpdatedAt: now,
  };
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const def = getDefaultState();
    return {
      version: 1,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : def.sessions,
      exams: Array.isArray(parsed.exams) ? parsed.exams : def.exams,
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        subjectWeeklyGoalsMin: {
          ...(parsed.settings?.subjectWeeklyGoalsMin || {}),
        },
      },
      schedule: {
        ...def.schedule,
        ...(parsed.schedule || {}),
      },
      presets:
        Array.isArray(parsed.presets) && parsed.presets.length > 0
          ? parsed.presets
          : def.presets,
      presetsUpdatedAt: parsed.presetsUpdatedAt || def.presetsUpdatedAt,
      activeSubjectId: parsed.activeSubjectId || def.activeSubjectId,
      activeSubjectUpdatedAt: parsed.activeSubjectUpdatedAt || def.activeSubjectUpdatedAt,
      liveTimer: parsed.liveTimer,
    };
  } catch {
    return getDefaultState();
  }
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage quota or private mode fallback
  }
}

/**
 * Full-state timestamp-based bidirectional merge between local and remote (PC <-> Android):
 * Syncs sessions, calendar edits/deletes, trial exams, target score & branch, daily/weekly/subject goals,
 * TUS exam date, schedule & sound theme, presets, active subject, live timer, theme, Gemini reviews,
 * Google Calendar synced IDs, and API keys/settings.
 */
export function mergeAppStates(local: AppState, remote: AppState): AppState {
  if (!remote) return local;
  if (!local) return remote;

  // 1. Sessions (includes study logs, manual entries, inline edits, and delete tombstones)
  const sessionMap = new Map<string, StudySession>();
  for (const s of local.sessions || []) sessionMap.set(s.id, s);
  for (const s of remote.sessions || []) {
    const existing = sessionMap.get(s.id);
    if (!existing || (s.updatedAt || 0) > (existing.updatedAt || 0)) {
      sessionMap.set(s.id, s);
    }
  }

  // 2. Trial Exams (General TUS + Subject trials + delete tombstones)
  const examMap = new Map<string, TrialExam>();
  for (const e of local.exams || []) examMap.set(e.id, e);
  for (const e of remote.exams || []) {
    const existing = examMap.get(e.id);
    if (!existing || (e.updatedAt || 0) > (existing.updatedAt || 0)) {
      examMap.set(e.id, e);
    }
  }

  // 3. Settings (keep newest global settings + union synced IDs + newest Gemini review + preserve device peer URL)
  const remoteSettingsNewer =
    (remote.settings?.updatedAt || 0) > (local.settings?.updatedAt || 0);

  const localReview = local.settings?.lastGeminiReview;
  const remoteReview = remote.settings?.lastGeminiReview;
  const newestGeminiReview =
    (remoteReview?.createdAt || 0) > (localReview?.createdAt || 0)
      ? remoteReview
      : localReview;

  const unionGcalSyncedIds = Array.from(
    new Set([
      ...(local.settings?.googleCalendarSyncedIds || []),
      ...(remote.settings?.googleCalendarSyncedIds || []),
    ])
  );

  const baseSettings = remoteSettingsNewer
    ? { ...local.settings, ...remote.settings }
    : { ...remote.settings, ...local.settings };

  const mergedSettings: AppSettings = {
    ...baseSettings,
    subjectWeeklyGoalsMin: remoteSettingsNewer
      ? { ...(remote.settings?.subjectWeeklyGoalsMin || {}) }
      : { ...(local.settings?.subjectWeeklyGoalsMin || {}) },
    googleCalendarSyncedIds: unionGcalSyncedIds,
    lastGeminiReview: newestGeminiReview,
    // Keep non-empty API keys / OAuth client IDs synchronized across devices so user only configures once
    geminiApiKey:
      (remoteSettingsNewer ? remote.settings?.geminiApiKey : local.settings?.geminiApiKey) ||
      local.settings?.geminiApiKey ||
      remote.settings?.geminiApiKey ||
      '',
    googleOAuthClientId:
      (remoteSettingsNewer
        ? remote.settings?.googleOAuthClientId
        : local.settings?.googleOAuthClientId) ||
      local.settings?.googleOAuthClientId ||
      remote.settings?.googleOAuthClientId ||
      '',
    googleCalendarToken:
      (remoteSettingsNewer
        ? remote.settings?.googleCalendarToken
        : local.settings?.googleCalendarToken) ||
      local.settings?.googleCalendarToken ||
      remote.settings?.googleCalendarToken ||
      '',
    // Keep hardware-local device preferences on each device
    syncPeerUrl: local.settings?.syncPeerUrl || '',
    autoLandscapeScreensaver: local.settings?.autoLandscapeScreensaver ?? true,
    screensaverDimLevel: local.settings?.screensaverDimLevel ?? 0.85,
    updatedAt: Math.max(local.settings?.updatedAt || 0, remote.settings?.updatedAt || 0),
  };

  // 4. Schedule (Pomodoro study/break/repeats, auto-advance, sound theme)
  const remoteScheduleNewer =
    (remote.schedule?.updatedAt || 0) > (local.schedule?.updatedAt || 0);
  const mergedSchedule = remoteScheduleNewer
    ? { ...local.schedule, ...remote.schedule }
    : { ...remote.schedule, ...local.schedule };

  // 5. Presets
  const remotePresetsNewer = (remote.presetsUpdatedAt || 0) > (local.presetsUpdatedAt || 0);
  const mergedPresets =
    remotePresetsNewer && Array.isArray(remote.presets) && remote.presets.length > 0
      ? remote.presets
      : local.presets;
  const mergedPresetsUpdatedAt = Math.max(
    local.presetsUpdatedAt || 0,
    remote.presetsUpdatedAt || 0
  );

  // 6. Active TUS Subject
  const remoteSubjectNewer =
    (remote.activeSubjectUpdatedAt || 0) > (local.activeSubjectUpdatedAt || 0);
  const mergedActiveSubjectId = remoteSubjectNewer
    ? remote.activeSubjectId || local.activeSubjectId
    : local.activeSubjectId || remote.activeSubjectId;
  const mergedActiveSubjectUpdatedAt = Math.max(
    local.activeSubjectUpdatedAt || 0,
    remote.activeSubjectUpdatedAt || 0
  );

  // 7. Live Running/Paused Timer Snapshot
  const remoteTimerNewer =
    (remote.liveTimer?.updatedAt || 0) > (local.liveTimer?.updatedAt || 0);
  const mergedLiveTimer = remoteTimerNewer ? remote.liveTimer : local.liveTimer;

  return {
    version: 1,
    sessions: Array.from(sessionMap.values()).sort((a, b) => b.startTime - a.startTime),
    exams: Array.from(examMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    settings: mergedSettings,
    schedule: mergedSchedule,
    presets: mergedPresets,
    presetsUpdatedAt: mergedPresetsUpdatedAt,
    activeSubjectId: mergedActiveSubjectId,
    activeSubjectUpdatedAt: mergedActiveSubjectUpdatedAt,
    liveTimer: mergedLiveTimer,
  };
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
