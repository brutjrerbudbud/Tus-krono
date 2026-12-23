export type TusCategory = 'temel' | 'klinik';

export type TusSubjectId =
  | 'anatomi'
  | 'fizyoloji_histoloji'
  | 'biyokimya'
  | 'mikrobiyoloji'
  | 'patoloji'
  | 'farmakoloji'
  | 'dahiliye'
  | 'pediatri'
  | 'genel_cerrahi'
  | 'kadin_dogum'
  | 'kucuk_stajlar';

export interface TusSubject {
  id: TusSubjectId;
  name: string;
  shortName: string;
  category: TusCategory;
  color: string;
  questionCount: number; // TUS exam question distribution reference
}

export type TimerMode = 'pomodoro' | 'stopwatch' | 'exam_sim';

export interface StudySession {
  id: string;
  date: string; // YYYY-MM-DD (local time)
  startTime: number; // epoch ms
  endTime: number; // epoch ms
  durationSec: number;
  subjectId: TusSubjectId;
  mode: TimerMode | 'manual';
  questionsSolved?: number;
  note?: string;
  updatedAt: number;
  deleted?: boolean;
}

export interface ScheduleBlock {
  index: number;
  round: number;
  type: 'study' | 'break';
  durationSec: number;
  label: string;
}

export type SoundTheme = 'chime' | 'digital' | 'minimal';

export interface ScheduleConfig {
  studyMin: number;
  breakMin: number;
  repeats: number;
  autoAdvance: boolean;
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  soundTheme: SoundTheme;
  updatedAt?: number;
}

export interface SchedulePreset {
  id: string;
  name: string;
  studyMin: number;
  breakMin: number;
  repeats: number;
}

export type TrialExamKind = 'general' | 'subject';

export interface TrialExam {
  id: string;
  date: string; // YYYY-MM-DD
  kind: TrialExamKind;
  title: string;
  subjectId?: TusSubjectId;
  // For general TUS exams:
  temelCorrect?: number;
  temelWrong?: number;
  temelNet?: number;
  klinikCorrect?: number;
  klinikWrong?: number;
  klinikNet?: number;
  // For subject exams:
  correct?: number;
  wrong?: number;
  // Universal primary metric:
  totalNet: number;
  score?: number; // Primary TUS puan (Klinik or manual override)
  klinikScore?: number; // Estimated/actual Klinik TUS puanı
  temelScore?: number; // Estimated/actual Temel TUS puanı
  isEstimatedScore?: boolean;
  note?: string;
  updatedAt: number;
  deleted?: boolean;
}

export type UiTheme = 'light' | 'dark';

export interface AppSettings {
  theme: UiTheme;
  dailyGoalMin: number; // e.g., 480 (8 hours)
  weeklyGoalMin: number; // e.g., 3000 (50 hours)
  enableSubjectWeeklyGoals: boolean;
  subjectWeeklyGoalsMin: Partial<Record<TusSubjectId, number>>;
  tusExamDate: string; // YYYY-MM-DD
  tusExamTitle: string;
  targetTusScore: number; // e.g., 68.0
  targetScoreType: 'klinik' | 'temel';
  targetBranchName?: string;
  autoAdaptToTargetScore: boolean;
  autoLandscapeScreensaver: boolean;
  screensaverDimLevel: number; // 0.35 to 1.0
  showEmptyPastDaysRed: boolean;
  syncPeerUrl: string;
  syncPin: string;
  googleCalendarId: string;
  googleCalendarToken: string;
  googleOAuthClientId: string;
  googleCalendarSyncedIds: string[];
  geminiApiKey: string;
  lastGeminiReview?: { text: string; createdAt: number };
  updatedAt: number;
}

export interface LiveTimerSyncState {
  mode: TimerMode;
  subjectId: TusSubjectId;
  examSimMin: number;
  examSimLabel: string;
  isActive: boolean;
  isRunning: boolean;
  waitingForNext: boolean;
  currentBlockIndex: number;
  accumulatedMs: number;
  segmentStartMs: number | null;
  sessionStartEpoch: number | null;
  activeBlocks: ScheduleBlock[];
  updatedAt: number;
}

export interface AppState {
  version: number;
  sessions: StudySession[];
  exams: TrialExam[];
  settings: AppSettings;
  schedule: ScheduleConfig;
  presets: SchedulePreset[];
  presetsUpdatedAt?: number;
  activeSubjectId?: TusSubjectId;
  activeSubjectUpdatedAt?: number;
  liveTimer?: LiveTimerSyncState;
}

export type ActiveTab = 'timer' | 'calendar' | 'stats' | 'exams' | 'sync';
