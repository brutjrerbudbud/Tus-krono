import { TUS_SUBJECTS } from '../data/tusSubjects';
import { AppSettings, ScheduleConfig, StudySession, TrialExam, TusSubjectId } from '../types';
import { estimateTusScores, getTusCountdown } from './dateAndStats';

export interface TusBranchPreset {
  id: string;
  name: string;
  score: number;
  scoreType: 'klinik' | 'temel';
}

export const TUS_BRANCH_PRESETS: TusBranchPreset[] = [
  { id: 'derma', name: 'Dermatoloji', score: 71.5, scoreType: 'klinik' },
  { id: 'plastik', name: 'Plastik Cerrahi', score: 70.5, scoreType: 'klinik' },
  { id: 'goz', name: 'Göz Hastalıkları', score: 69.0, scoreType: 'klinik' },
  { id: 'radyo', name: 'Radyoloji', score: 67.5, scoreType: 'klinik' },
  { id: 'kardiyo', name: 'Kardiyoloji', score: 65.5, scoreType: 'klinik' },
  { id: 'psikiyatri', name: 'Psikiyatri', score: 64.5, scoreType: 'klinik' },
  { id: 'kbb', name: 'KBB', score: 65.0, scoreType: 'klinik' },
  { id: 'dahiliye', name: 'Dahiliye', score: 60.5, scoreType: 'klinik' },
  { id: 'cerrahi', name: 'Genel Cerrahi', score: 59.5, scoreType: 'klinik' },
  { id: 'pediatri', name: 'Pediatri', score: 57.5, scoreType: 'klinik' },
  { id: 'temel_lab', name: 'Tıbbi Biyokimya / Patoloji', score: 63.0, scoreType: 'temel' },
];

export interface TargetScorePlan {
  targetScore: number;
  scoreType: 'klinik' | 'temel';
  neededTemelNet: number;
  neededKlinikNet: number;
  neededTotalNet: number;
  idealTemelSharePct: number;
  idealKlinikSharePct: number;
  recommendedDailyMin: number; // rounded to 30-min steps
  recommendedWeeklyMin: number; // rounded to 60-min steps
  recommendedSchedule: Pick<ScheduleConfig, 'studyMin' | 'breakMin' | 'repeats'>;
  recommendedSubjectWeeklyMin: Record<TusSubjectId, number>;
  intensityLabel: string;
  latestScore: number | null;
  scoreGap: number | null;
  daysLeft: number;
}

/**
 * Computes a complete TUS study plan shaped dynamically around the user's Target TUS Score,
 * score type (Klinik K vs Temel T), remaining days to TUS, and latest general trial score.
 */
export function computeTargetScorePlan(
  settings: Pick<AppSettings, 'targetTusScore' | 'targetScoreType' | 'tusExamDate'>,
  exams: TrialExam[]
): TargetScorePlan {
  const targetScore = Math.max(45, Math.min(85, settings.targetTusScore || 65));
  const scoreType = settings.targetScoreType || 'klinik';
  const countdown = getTusCountdown(settings.tusExamDate);
  const daysLeft = countdown.isPast ? 30 : Math.max(7, countdown.days);

  // Latest general trial exam score
  const generalExams = exams
    .filter((e) => !e.deleted && e.kind === 'general')
    .sort((a, b) => a.date.localeCompare(b.date) || a.updatedAt - b.updatedAt);
  const latestExam = generalExams.length > 0 ? generalExams[generalExams.length - 1] : null;

  let latestScore: number | null = null;
  if (latestExam) {
    if (scoreType === 'temel') {
      latestScore =
        latestExam.temelScore ??
        (latestExam.temelNet !== undefined && latestExam.klinikNet !== undefined
          ? estimateTusScores(latestExam.temelNet, latestExam.klinikNet).temelScore
          : latestExam.score ?? null);
    } else {
      latestScore =
        (latestExam.score !== undefined && !latestExam.isEstimatedScore
          ? latestExam.score
          : latestExam.klinikScore) ??
        (latestExam.temelNet !== undefined && latestExam.klinikNet !== undefined
          ? estimateTusScores(latestExam.temelNet, latestExam.klinikNet).klinikScore
          : latestExam.score ?? null);
    }
  }

  const scoreGap =
    latestScore !== null ? Math.round((targetScore - latestScore) * 100) / 100 : null;

  // Required Temel & Klinik nets via inverse ÖSYM T-score model
  const deltaT = (targetScore - 50) / 10;
  const neededTemelNet = Math.round(Math.max(10, Math.min(98, 44 + deltaT * 15.5)) * 10) / 10;
  const neededKlinikNet = Math.round(Math.max(10, Math.min(98, 48 + deltaT * 15.0)) * 10) / 10;
  const neededTotalNet = Math.round((neededTemelNet + neededKlinikNet) * 10) / 10;

  // Ideal Temel vs Klinik study weight based on ÖSYM score weights
  const idealTemelSharePct = scoreType === 'temel' ? 68 : 42;
  const idealKlinikSharePct = 100 - idealTemelSharePct;

  // Base daily hours from target score tier:
  // 55 -> 5.0h, 60 -> 6.5h, 65 -> 7.5h, 68 -> 8.5h, 71+ -> 9.5h
  let baseDailyHours = 5.0 + Math.max(0, targetScore - 55) * 0.28;

  // Urgency adjustment if exam is close (< 90 days) or far (> 210 days)
  if (daysLeft < 60) baseDailyHours += 0.75;
  else if (daysLeft < 100) baseDailyHours += 0.35;
  else if (daysLeft > 220) baseDailyHours -= 0.4;

  // Performance gap adjustment based on latest trial exam
  if (scoreGap !== null) {
    if (scoreGap > 10) baseDailyHours += 0.75;
    else if (scoreGap > 5) baseDailyHours += 0.4;
    else if (scoreGap <= 0) baseDailyHours -= 0.5;
  }

  const clampedDailyHours = Math.max(4.0, Math.min(11.0, baseDailyHours));
  const recommendedDailyMin = Math.round((clampedDailyHours * 60) / 30) * 30;
  const recommendedWeeklyMin = Math.round((recommendedDailyMin * 6.5) / 60) * 60;

  // Recommended Pomodoro Etüt rhythm shaped by target intensity
  let recommendedSchedule: Pick<ScheduleConfig, 'studyMin' | 'breakMin' | 'repeats'>;
  let intensityLabel: string;

  if (recommendedDailyMin >= 540) {
    // 9h+
    recommendedSchedule = { studyMin: 55, breakMin: 10, repeats: 8 };
    intensityLabel = 'Derece Temposu';
  } else if (recommendedDailyMin >= 450) {
    // 7.5h - 8.5h
    recommendedSchedule = { studyMin: 50, breakMin: 10, repeats: 7 };
    intensityLabel = 'Yüksek Hedef Temposu';
  } else if (recommendedDailyMin >= 360) {
    // 6h - 7h
    recommendedSchedule = { studyMin: 50, breakMin: 10, repeats: 5 };
    intensityLabel = 'Dengeli TUS Temposu';
  } else {
    recommendedSchedule = { studyMin: 45, breakMin: 10, repeats: 4 };
    intensityLabel = 'Temel Kurulum Temposu';
  }

  // Distribute weekly minutes across all 11 TUS subjects proportional to ÖSYM question share & K/T weight
  const temelTotalQ = TUS_SUBJECTS.filter((s) => s.category === 'temel').reduce(
    (sum, s) => sum + s.questionCount,
    0
  );
  const klinikTotalQ = TUS_SUBJECTS.filter((s) => s.category === 'klinik').reduce(
    (sum, s) => sum + s.questionCount,
    0
  );

  const temelWeeklyMin = recommendedWeeklyMin * (idealTemelSharePct / 100);
  const klinikWeeklyMin = recommendedWeeklyMin * (idealKlinikSharePct / 100);

  const recommendedSubjectWeeklyMin = {} as Record<TusSubjectId, number>;
  for (const s of TUS_SUBJECTS) {
    const share =
      s.category === 'temel'
        ? (s.questionCount / temelTotalQ) * temelWeeklyMin
        : (s.questionCount / klinikTotalQ) * klinikWeeklyMin;
    // Round to nearest 30 minutes
    recommendedSubjectWeeklyMin[s.id] = Math.max(60, Math.round(share / 30) * 30);
  }

  return {
    targetScore,
    scoreType,
    neededTemelNet,
    neededKlinikNet,
    neededTotalNet,
    idealTemelSharePct,
    idealKlinikSharePct,
    recommendedDailyMin,
    recommendedWeeklyMin,
    recommendedSchedule,
    recommendedSubjectWeeklyMin,
    intensityLabel,
    latestScore,
    scoreGap,
    daysLeft,
  };
}

/**
 * Returns the top N highest-priority TUS subjects to study right now based on
 * target-score weekly quotas minus what the user has already studied this week.
 */
export function getPrioritySubjectsForTarget(
  plan: TargetScorePlan,
  subjectTotalsWeekSec: Record<TusSubjectId, number>,
  count: number = 2
): TusSubjectId[] {
  return TUS_SUBJECTS.map((sub) => {
    const targetSec = (plan.recommendedSubjectWeeklyMin[sub.id] || 180) * 60;
    const doneSec = subjectTotalsWeekSec[sub.id] || 0;
    const deficitSec = Math.max(0, targetSec - doneSec);
    const completion = targetSec > 0 ? doneSec / targetSec : 1;
    // Prioritize highest remaining deficit weighted by ÖSYM impact
    return { id: sub.id, score: deficitSec * (1.2 - Math.min(1, completion)) };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, count)
    .map((x) => x.id);
}
