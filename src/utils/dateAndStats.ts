import { ScheduleBlock, ScheduleConfig, StudySession, TusSubjectId } from '../types';

export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateKey: string, delta: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + delta);
  return toLocalDateKey(dt);
}

export function formatDurationHM(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs === 0) return `${mins} dk`;
  if (mins === 0) return `${hrs} sa`;
  return `${hrs} sa ${mins} dk`;
}

export function formatDurationCompact(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs === 0 && mins === 0) return '0dk';
  if (hrs === 0) return `${mins}dk`;
  return `${hrs}s ${String(mins).padStart(2, '0')}d`;
}

export function formatClockHMS(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function buildScheduleBlocks(config: ScheduleConfig): ScheduleBlock[] {
  const blocks: ScheduleBlock[] = [];
  const studySec = Math.max(1, Math.round(config.studyMin)) * 60;
  const breakSec = Math.max(0, Math.round(config.breakMin)) * 60;
  const repeats = Math.max(1, Math.min(20, Math.round(config.repeats)));

  let idx = 0;
  for (let r = 1; r <= repeats; r++) {
    blocks.push({
      index: idx++,
      round: r,
      type: 'study',
      durationSec: studySec,
      label: `Etüt ${r}/${repeats} (${config.studyMin} dk)`,
    });
    if (breakSec > 0 && r < repeats) {
      blocks.push({
        index: idx++,
        round: r,
        type: 'break',
        durationSec: breakSec,
        label: `Mola ${r} (${config.breakMin} dk)`,
      });
    } else if (breakSec > 0 && r === repeats) {
      blocks.push({
        index: idx++,
        round: r,
        type: 'break',
        durationSec: breakSec,
        label: `Son Mola (${config.breakMin} dk)`,
      });
    }
  }
  return blocks;
}

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
}

function lerpRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

export interface GoalColorResult {
  background: string;
  textColor: string;
  subTextColor: string;
  borderColor: string;
  ratio: number;
}

/**
 * Continuous goal gradient requested by user:
 * - Far below goal (0%) -> Very dark red (#4c0810)
 * - Closer to goal -> Lighter red / rose
 * - At goal (100%) -> Pure white (#ffffff)
 * - Above goal (>100%) -> Light green -> Vibrant emerald -> Deep green (#15803d)
 */
export function getGoalGradientStyle(
  studiedSec: number,
  goalMin: number,
  options?: { isFuture?: boolean; isUnloggedEmpty?: boolean }
): GoalColorResult {
  if (options?.isFuture) {
    return {
      background: 'var(--day-future-bg)',
      textColor: 'var(--day-future-text)',
      subTextColor: 'var(--day-future-sub)',
      borderColor: 'transparent',
      ratio: 0,
    };
  }
  if (options?.isUnloggedEmpty) {
    return {
      background: 'var(--day-empty-bg)',
      textColor: 'var(--day-empty-text)',
      subTextColor: 'var(--day-empty-sub)',
      borderColor: 'transparent',
      ratio: 0,
    };
  }

  const goalSec = Math.max(60, goalMin * 60);
  const ratio = Math.max(0, studiedSec / goalSec);

  const deepRed: [number, number, number] = [88, 10, 18];
  const midRed: [number, number, number] = [185, 34, 48];
  const softRose: [number, number, number] = [240, 152, 160];
  const pureWhite: [number, number, number] = [255, 255, 255];
  const softMint: [number, number, number] = [167, 243, 208];
  const vibrantGreen: [number, number, number] = [34, 197, 94];
  const deepGreen: [number, number, number] = [16, 122, 62];

  let rgb: [number, number, number];

  if (ratio <= 0.45) {
    rgb = lerpRgb(deepRed, midRed, ratio / 0.45);
  } else if (ratio <= 0.82) {
    rgb = lerpRgb(midRed, softRose, (ratio - 0.45) / 0.37);
  } else if (ratio < 1.0) {
    rgb = lerpRgb(softRose, pureWhite, (ratio - 0.82) / 0.18);
  } else if (ratio <= 1.02) {
    rgb = pureWhite;
  } else if (ratio <= 1.22) {
    rgb = lerpRgb(pureWhite, softMint, (ratio - 1.02) / 0.2);
  } else if (ratio <= 1.48) {
    rgb = lerpRgb(softMint, vibrantGreen, (ratio - 1.22) / 0.26);
  } else {
    rgb = lerpRgb(vibrantGreen, deepGreen, Math.min(1, (ratio - 1.48) / 0.32));
  }

  const luminance = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  const isLight = luminance > 152;

  return {
    background: `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`,
    textColor: isLight ? '#09090b' : '#fafafa',
    subTextColor: isLight ? 'rgba(9, 9, 11, 0.72)' : 'rgba(250, 250, 250, 0.82)',
    borderColor: isLight ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.14)',
    ratio,
  };
}

export function getActiveSessions(sessions: StudySession[]): StudySession[] {
  return sessions.filter((s) => !s.deleted && s.durationSec > 0);
}

export function getTotalsByDate(sessions: StudySession[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const s of sessions) {
    if (s.deleted || s.durationSec <= 0) continue;
    map[s.date] = (map[s.date] || 0) + s.durationSec;
  }
  return map;
}

export function getWeekStartKey(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  const day = dt.getDay(); // 0=Sun, 1=Mon
  const diff = day === 0 ? -6 : 1 - day; // Monday start (TR standard)
  dt.setDate(dt.getDate() + diff);
  return toLocalDateKey(dt);
}

export interface StudyStatsSummary {
  todaySec: number;
  currentWeekSec: number;
  currentMonthSec: number;
  dailyAverage7dSec: number;
  dailyAverage30dSec: number;
  weeklyAverageSec: number;
  monthlyAverageSec: number;
  totalAllTimeSec: number;
  streakDays: number;
  bestStreakDays: number;
  subjectTotalsAll: Record<TusSubjectId, number>;
  subjectTotalsWeek: Record<TusSubjectId, number>;
  subjectTotalsMonth: Record<TusSubjectId, number>;
  hourlyDistributionSec: number[]; // length 24 (0..23)
  peakHour: number | null;
}

export function computeStudyStats(
  rawSessions: StudySession[],
  dailyGoalMin: number,
  todayKey: string = toLocalDateKey()
): StudyStatsSummary {
  const sessions = getActiveSessions(rawSessions);
  const byDate = getTotalsByDate(sessions);

  const todaySec = byDate[todayKey] || 0;
  const weekStart = getWeekStartKey(todayKey);
  const monthPrefix = todayKey.slice(0, 7); // YYYY-MM

  let currentWeekSec = 0;
  let currentMonthSec = 0;
  let totalAllTimeSec = 0;

  const subjectTotalsAll = {} as Record<TusSubjectId, number>;
  const subjectTotalsWeek = {} as Record<TusSubjectId, number>;
  const subjectTotalsMonth = {} as Record<TusSubjectId, number>;
  const hourlyDistributionSec = new Array<number>(24).fill(0);

  for (const s of sessions) {
    totalAllTimeSec += s.durationSec;
    subjectTotalsAll[s.subjectId] = (subjectTotalsAll[s.subjectId] || 0) + s.durationSec;

    if (s.date >= weekStart && s.date <= todayKey) {
      currentWeekSec += s.durationSec;
      subjectTotalsWeek[s.subjectId] = (subjectTotalsWeek[s.subjectId] || 0) + s.durationSec;
    }
    if (s.date.startsWith(monthPrefix)) {
      currentMonthSec += s.durationSec;
      subjectTotalsMonth[s.subjectId] = (subjectTotalsMonth[s.subjectId] || 0) + s.durationSec;
    }

    const startDate = new Date(s.startTime);
    const hour = Number.isNaN(startDate.getTime()) ? 12 : startDate.getHours();
    hourlyDistributionSec[hour] += s.durationSec;
  }

  // Rolling 7-day & 30-day daily averages
  let sum7 = 0;
  for (let i = 0; i < 7; i++) {
    sum7 += byDate[addDays(todayKey, -i)] || 0;
  }
  const dailyAverage7dSec = sum7 / 7;

  let sum30 = 0;
  for (let i = 0; i < 30; i++) {
    sum30 += byDate[addDays(todayKey, -i)] || 0;
  }
  const dailyAverage30dSec = sum30 / 30;

  // Weekly average across active weeks (last 4 weeks or since first session, max 12 weeks)
  const sortedDates = Object.keys(byDate).sort();
  let weeklyAverageSec = currentWeekSec;
  let monthlyAverageSec = currentMonthSec;

  if (sortedDates.length > 0) {
    const firstDt = parseDateKey(sortedDates[0]);
    const todayDt = parseDateKey(todayKey);
    const spanDays = Math.max(
      1,
      Math.floor((todayDt.getTime() - firstDt.getTime()) / 86400000) + 1
    );
    const spanWeeks = Math.max(1, spanDays / 7);
    const spanMonths = Math.max(1, spanDays / 30);
    weeklyAverageSec = totalAllTimeSec / spanWeeks;
    monthlyAverageSec = totalAllTimeSec / spanMonths;
  }

  // Streak calculation (consecutive days meeting daily goal)
  const goalSec = Math.max(60, dailyGoalMin * 60);
  let streakDays = 0;
  let cursor = todayKey;
  if ((byDate[todayKey] || 0) < goalSec) {
    cursor = addDays(todayKey, -1);
  }
  while ((byDate[cursor] || 0) >= goalSec) {
    streakDays++;
    cursor = addDays(cursor, -1);
    if (streakDays > 1000) break;
  }

  let bestStreakDays = streakDays;
  if (sortedDates.length > 0) {
    let run = 0;
    let prevDate: string | null = null;
    for (const d of sortedDates) {
      if ((byDate[d] || 0) >= goalSec) {
        if (prevDate && addDays(prevDate, 1) === d) {
          run++;
        } else {
          run = 1;
        }
        if (run > bestStreakDays) bestStreakDays = run;
        prevDate = d;
      } else {
        run = 0;
        prevDate = null;
      }
    }
  }

  // Peak productive hour
  let peakHour: number | null = null;
  let peakVal = 0;
  for (let h = 0; h < 24; h++) {
    if (hourlyDistributionSec[h] > peakVal) {
      peakVal = hourlyDistributionSec[h];
      peakHour = h;
    }
  }

  return {
    todaySec,
    currentWeekSec,
    currentMonthSec,
    dailyAverage7dSec,
    dailyAverage30dSec,
    weeklyAverageSec,
    monthlyAverageSec,
    totalAllTimeSec,
    streakDays,
    bestStreakDays,
    subjectTotalsAll,
    subjectTotalsWeek,
    subjectTotalsMonth,
    hourlyDistributionSec,
    peakHour,
  };
}

export function getTusCountdown(examDateStr: string): {
  days: number;
  hours: number;
  isPast: boolean;
} {
  const now = new Date();
  const [y, m, d] = examDateStr.split('-').map(Number);
  // TUS starts at 10:15 local time
  const target = new Date(y || 2027, (m || 3) - 1, d || 21, 10, 15, 0);
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) {
    return { days: 0, hours: 0, isPast: true };
  }
  const totalHours = Math.floor(diffMs / 3600000);
  return {
    days: Math.floor(totalHours / 24),
    hours: totalHours % 24,
    isPast: false,
  };
}

export function calcTusNet(correct: number, wrong: number): number {
  const net = correct - wrong / 4;
  return Math.round(net * 100) / 100;
}

/**
 * Estimates ÖSYM 100+100 TUS Klinik (K) and Temel (T) scores from raw nets
 * using standard ÖSYM T-score weighting:
 * - Klinik Puanı (K): 40% Temel T-score + 60% Klinik T-score
 * - Temel Puanı (T): 70% Temel T-score + 30% Klinik T-score
 */
export function estimateTusScores(
  temelNet: number,
  klinikNet: number
): { klinikScore: number; temelScore: number } {
  const clampedTemel = Math.max(-25, Math.min(100, temelNet));
  const clampedKlinik = Math.max(-25, Math.min(100, klinikNet));

  const tTemel = 50 + (10 * (clampedTemel - 44)) / 15.5;
  const tKlinik = 50 + (10 * (clampedKlinik - 48)) / 15.0;

  const klinikRaw = 0.4 * tTemel + 0.6 * tKlinik;
  const temelRaw = 0.7 * tTemel + 0.3 * tKlinik;

  const clampScore = (v: number) => Math.round(Math.max(0, Math.min(100, v)) * 100) / 100;
  return {
    klinikScore: clampScore(klinikRaw),
    temelScore: clampScore(temelRaw),
  };
}

export function estimateTotalNetForTargetScore(
  targetScore: number,
  scoreType: 'klinik' | 'temel' = 'klinik'
): number {
  // Assumes balanced performance across Temel & Klinik (T_temel ≈ T_klinik ≈ targetScore)
  const deltaT = (targetScore - 50) / 10;
  const neededTemel = 44 + deltaT * 15.5;
  const neededKlinik = 48 + deltaT * 15.0;
  const total = scoreType === 'klinik' ? neededTemel + neededKlinik : neededTemel + neededKlinik;
  return Math.round(Math.max(0, Math.min(200, total)) * 10) / 10;
}

export const TURKISH_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

export const TURKISH_WEEKDAYS_SHORT = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
