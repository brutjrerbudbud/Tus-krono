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
    },
    presets: DEFAULT_PRESETS,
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
 * Timestamp-based bidirectional merge between local and remote (PC <-> Android)
 */
export function mergeAppStates(local: AppState, remote: AppState): AppState {
  const sessionMap = new Map<string, StudySession>();
  for (const s of local.sessions) sessionMap.set(s.id, s);
  for (const s of remote.sessions) {
    const existing = sessionMap.get(s.id);
    if (!existing || (s.updatedAt || 0) > (existing.updatedAt || 0)) {
      sessionMap.set(s.id, s);
    }
  }

  const examMap = new Map<string, TrialExam>();
  for (const e of local.exams) examMap.set(e.id, e);
  for (const e of remote.exams) {
    const existing = examMap.get(e.id);
    if (!existing || (e.updatedAt || 0) > (existing.updatedAt || 0)) {
      examMap.set(e.id, e);
    }
  }

  const remoteSettingsNewer =
    (remote.settings?.updatedAt || 0) > (local.settings?.updatedAt || 0);

  const mergedSettings: AppSettings = remoteSettingsNewer
    ? {
        ...local.settings,
        ...remote.settings,
        // Always keep local device's own sync peer URL, Google/Gemini tokens & landscape dim preference
        syncPeerUrl: local.settings.syncPeerUrl,
        googleCalendarToken: local.settings.googleCalendarToken,
        googleOAuthClientId: local.settings.googleOAuthClientId,
        geminiApiKey: local.settings.geminiApiKey,
        googleCalendarSyncedIds: Array.from(
          new Set([
            ...(local.settings.googleCalendarSyncedIds || []),
            ...(remote.settings.googleCalendarSyncedIds || []),
          ])
        ),
        autoLandscapeScreensaver: local.settings.autoLandscapeScreensaver,
        screensaverDimLevel: local.settings.screensaverDimLevel,
      }
    : {
        ...local.settings,
        googleCalendarSyncedIds: Array.from(
          new Set([
            ...(local.settings.googleCalendarSyncedIds || []),
            ...(remote.settings?.googleCalendarSyncedIds || []),
          ])
        ),
      };

  return {
    version: 1,
    sessions: Array.from(sessionMap.values()).sort((a, b) => b.startTime - a.startTime),
    exams: Array.from(examMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    settings: mergedSettings,
    schedule: local.schedule,
    presets: local.presets,
  };
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
