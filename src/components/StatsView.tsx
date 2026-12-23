import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Copy,
  ExternalLink,
  Flame,
  Printer,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { TUS_SUBJECTS } from '../data/tusSubjects';
import { AppSettings, AppState, StudySession, TusSubjectId } from '../types';
import {
  StudyStatsSummary,
  formatDurationHM,
} from '../utils/dateAndStats';
import { buildTusReviewPrompt, requestGeminiCoachReview } from '../utils/geminiCoach';
import { TargetScorePlan } from '../utils/targetScoreEngine';

interface StatsViewProps {
  state: AppState;
  stats: StudyStatsSummary;
  targetPlan: TargetScorePlan;
  sessions: StudySession[];
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onOpenTargetModal: () => void;
}

type DistPeriod = 'week' | 'month' | 'all';

export const StatsView: React.FC<StatsViewProps> = ({
  state,
  stats,
  targetPlan,
  settings,
  onUpdateSettings,
  onOpenTargetModal,
}) => {
  const [period, setPeriod] = useState<DistPeriod>('week');
  const [geminiLoading, setGeminiLoading] = useState(false);
  const [geminiError, setGeminiError] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const handleRunGeminiReview = async () => {
    setGeminiLoading(true);
    setGeminiError('');
    const res = await requestGeminiCoachReview(settings.geminiApiKey || '', state, stats);
    if (res.error) {
      setGeminiError(res.error);
    } else if (res.text) {
      onUpdateSettings({
        lastGeminiReview: { text: res.text, createdAt: Date.now() },
      });
    }
    setGeminiLoading(false);
  };

  const handleCopyForGeminiApp = async () => {
    const prompt = buildTusReviewPrompt(state, stats);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 3000);
    } catch {
      // Clipboard fallback ignored
    }
    window.open('https://gemini.google.com/app', '_blank', 'noopener,noreferrer');
  };

  const subjectMap = useMemo(() => {
    if (period === 'week') return stats.subjectTotalsWeek;
    if (period === 'month') return stats.subjectTotalsMonth;
    return stats.subjectTotalsAll;
  }, [period, stats]);

  const { temelSec, klinikSec, totalPeriodSec, rankedSubjects } = useMemo(() => {
    let temel = 0;
    let klinik = 0;
    const list = TUS_SUBJECTS.map((sub) => {
      const sec = subjectMap[sub.id] || 0;
      if (sub.category === 'temel') temel += sec;
      else klinik += sec;
      return { subject: sub, sec };
    }).sort((a, b) => b.sec - a.sec);

    return {
      temelSec: temel,
      klinikSec: klinik,
      totalPeriodSec: temel + klinik,
      rankedSubjects: list,
    };
  }, [subjectMap]);

  const temelPct = totalPeriodSec > 0 ? Math.round((temelSec / totalPeriodSec) * 100) : 50;
  const klinikPct = totalPeriodSec > 0 ? 100 - temelPct : 50;

  const weeklyGoalSec = Math.max(3600, settings.weeklyGoalMin * 60);
  const weeklyGoalPct = Math.min(200, Math.round((stats.currentWeekSec / weeklyGoalSec) * 100));

  const maxHourSec = Math.max(1, ...stats.hourlyDistributionSec);

  const timeBlockSums = useMemo(() => {
    const h = stats.hourlyDistributionSec;
    const sumRange = (a: number, b: number) => {
      let s = 0;
      for (let i = a; i < b; i++) s += h[i] || 0;
      return s;
    };
    return [
      { label: 'Sabah (06–12)', sec: sumRange(6, 12) },
      { label: 'Öğle (12–18)', sec: sumRange(12, 18) },
      { label: 'Akşam (18–24)', sec: sumRange(18, 24) },
      { label: 'Gece (00–06)', sec: sumRange(0, 6) },
    ];
  }, [stats.hourlyDistributionSec]);

  const updateSubjectWeeklyGoal = (subjectId: TusSubjectId, hoursVal: string) => {
    const parsed = Number(hoursVal);
    const next = { ...(settings.subjectWeeklyGoalsMin || {}) };
    if (!hoursVal.trim() || !Number.isFinite(parsed) || parsed <= 0) {
      delete next[subjectId];
    } else {
      next[subjectId] = Math.round(parsed * 60);
    }
    onUpdateSettings({ subjectWeeklyGoalsMin: next });
  };

  return (
    <div className="stats-layout">
      {/* Top Action Strip: Printable Weekly PDF Report */}
      <div className="quick-strip no-print">
        <div className="quick-stat">
          <strong>Haftalık Performans & Analiz</strong>
          <button
            type="button"
            className="quick-target-btn"
            onClick={onOpenTargetModal}
          >
            <Target size={13} />
            <span>
              Hedef {targetPlan.targetScore.toFixed(1)}{' '}
              {targetPlan.scoreType === 'temel' ? 'T' : 'K'} ({targetPlan.intensityLabel})
            </span>
          </button>
        </div>
        <button
          type="button"
          className="btn-outline btn-sm"
          onClick={() => window.print()}
          title="Bu sayfayı PDF olarak kaydet veya yazdır"
        >
          <Printer size={14} />
          <span>Haftalık PDF Raporu</span>
        </button>
      </div>

      {/* Gemini AI TUS Study Coach Card */}
      <section className="card gemini-card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <Sparkles size={18} className="text-emerald" />
            <div>
              <h3>Gemini AI TUS Koçu (Çalışma & Deneme Değerlendirmesi)</h3>
              <span className="muted-sm">
                Çalışma saatlerini, ders dengeni ve deneme trendini Gemini ile yorumlat
              </span>
            </div>
          </div>
        </div>

        <div className="gemini-actions-row no-print">
          <button
            type="button"
            className="btn-primary btn-sm"
            disabled={geminiLoading}
            onClick={handleRunGeminiReview}
          >
            <Sparkles size={14} />
            <span>{geminiLoading ? 'Gemini analiz ediyor...' : 'Gemini API ile Değerlendir'}</span>
          </button>

          <button
            type="button"
            className="btn-outline btn-sm"
            onClick={handleCopyForGeminiApp}
          >
            <Copy size={14} />
            <span>
              {copiedPrompt ? 'Özet Kopyalandı!' : "Özeti Kopyala & Gemini App'te Aç"}
            </span>
            <ExternalLink size={13} />
          </button>
        </div>

        {!settings.geminiApiKey && (
          <div className="muted-sm no-print" style={{ marginTop: '0.45rem' }}>
            Doğrudan uygulama içi analiz için <strong>Sync & Ayar</strong> sekmesinden Gemini API anahtarı girebilir ya da tek tıkla <strong>Gemini App</strong>'te açabilirsin.
          </div>
        )}

        {geminiError && (
          <div className="error-banner" style={{ marginTop: '0.65rem' }}>
            {geminiError}
          </div>
        )}

        {settings.lastGeminiReview && (
          <div className="gemini-review-body">
            <div className="gemini-review-meta">
              <span>Son Gemini Değerlendirmesi</span>
              <span className="muted-sm">
                {new Date(settings.lastGeminiReview.createdAt).toLocaleString('tr-TR', {
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
              </span>
            </div>
            <pre className="gemini-review-text">{settings.lastGeminiReview.text}</pre>
          </div>
        )}
      </section>

      {/* KPI Averages Grid */}
      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-label">
            <Clock size={14} /> Günlük Ortalama (7 Gün)
          </div>
          <div className="kpi-value tabular-nums">
            {formatDurationHM(stats.dailyAverage7dSec)}
          </div>
          <div className="muted-sm">
            30 gün ort.: {formatDurationHM(stats.dailyAverage30dSec)}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-label">
            <TrendingUp size={14} /> Haftalık Ortalama
          </div>
          <div className="kpi-value tabular-nums">
            {formatDurationHM(stats.weeklyAverageSec)}
          </div>
          <div className="muted-sm">
            Bu hafta: {formatDurationHM(stats.currentWeekSec)}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-label">
            <BarChart3 size={14} /> Aylık Ortalama
          </div>
          <div className="kpi-value tabular-nums">
            {formatDurationHM(stats.monthlyAverageSec)}
          </div>
          <div className="muted-sm">
            Bu ay: {formatDurationHM(stats.currentMonthSec)}
          </div>
        </div>

        <div className="card kpi-card">
          <div className="kpi-label">
            <Flame size={14} className="text-amber" /> Hedef Serisi (Streak)
          </div>
          <div className="kpi-value tabular-nums">{stats.streakDays} gün</div>
          <div className="muted-sm">En uzun seri: {stats.bestStreakDays} gün</div>
        </div>
      </div>

      {/* Adaptable Weekly Goals: General Primary + Optional Per-Subject */}
      <section className="card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <Target size={18} className="text-emerald" />
            <div>
              <h3>Haftalık Çalışma Hedefi (Genel)</h3>
              <span className="muted-sm">
                Pazartesi–Pazar toplam çalışma takibi
              </span>
            </div>
          </div>

          <div className="goal-stepper">
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() =>
                onUpdateSettings({
                  weeklyGoalMin: Math.max(300, settings.weeklyGoalMin - 120),
                })
              }
            >
              -2 sa
            </button>
            <strong className="goal-value tabular-nums">
              {Math.round(settings.weeklyGoalMin / 60)} saat
            </strong>
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() =>
                onUpdateSettings({
                  weeklyGoalMin: Math.min(6000, settings.weeklyGoalMin + 120),
                })
              }
            >
              +2 sa
            </button>
          </div>
        </div>

        <div className="progress-row">
          <span className="tabular-nums">
            <strong>{formatDurationHM(stats.currentWeekSec)}</strong> /{' '}
            {formatDurationHM(weeklyGoalSec)}
          </span>
          <strong className="tabular-nums text-emerald">%{weeklyGoalPct}</strong>
        </div>
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{ width: `${Math.min(100, weeklyGoalPct)}%` }}
          />
        </div>

        {/* Optional Single-Subject Weekly Goals Toggle */}
        <div className="optional-goals-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
            <label className="checkbox-pill">
              <input
                type="checkbox"
                checked={settings.enableSubjectWeeklyGoals}
                onChange={(e) =>
                  onUpdateSettings({ enableSubjectWeeklyGoals: e.target.checked })
                }
              />
              <span>Tek ders bazlı haftalık hedefleri de kullan (opsiyonel)</span>
            </label>

            {settings.enableSubjectWeeklyGoals && (
              <button
                type="button"
                className="btn-outline btn-sm"
                onClick={() =>
                  onUpdateSettings({
                    subjectWeeklyGoalsMin: targetPlan.recommendedSubjectWeeklyMin,
                  })
                }
              >
                <Sparkles size={13} />
                <span>Hedef {targetPlan.targetScore.toFixed(1)} ÖSYM Ağırlığına Göre Doldur</span>
              </button>
            )}
          </div>

          {settings.enableSubjectWeeklyGoals && (
            <div className="subject-goals-grid">
              {TUS_SUBJECTS.map((sub) => {
                const goalMin = settings.subjectWeeklyGoalsMin?.[sub.id] || 0;
                const doneSec = stats.subjectTotalsWeek[sub.id] || 0;
                const pct =
                  goalMin > 0 ? Math.min(100, Math.round((doneSec / (goalMin * 60)) * 100)) : 0;

                return (
                  <div key={sub.id} className="subject-goal-row">
                    <div className="subject-goal-top">
                      <span className="subject-goal-name">
                        <span className="dot" style={{ backgroundColor: sub.color }} />
                        {sub.shortName}
                      </span>
                      <div className="subject-goal-input-wrap">
                        <span className="muted-sm tabular-nums">
                          {formatDurationHM(doneSec)} /
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={60}
                          step={0.5}
                          placeholder="—"
                          value={goalMin > 0 ? String(Math.round((goalMin / 60) * 10) / 10) : ''}
                          onChange={(e) => updateSubjectWeeklyGoal(sub.id, e.target.value)}
                        />
                        <span className="muted-sm">sa</span>
                      </div>
                    </div>
                    {goalMin > 0 && (
                      <div className="progress-track progress-track-sm">
                        <div
                          className="progress-fill"
                          style={{ width: `${pct}%`, backgroundColor: sub.color }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Subject Distribution & Temel/Klinik Balance */}
      <section className="card">
        <div className="section-title-row">
          <h3>Ders Bazlı Dağılım (Temel / Klinik)</h3>
          <div className="mini-tabs">
            <button
              type="button"
              className={period === 'week' ? 'active' : ''}
              onClick={() => setPeriod('week')}
            >
              Bu Hafta
            </button>
            <button
              type="button"
              className={period === 'month' ? 'active' : ''}
              onClick={() => setPeriod('month')}
            >
              Bu Ay
            </button>
            <button
              type="button"
              className={period === 'all' ? 'active' : ''}
              onClick={() => setPeriod('all')}
            >
              Tümü
            </button>
          </div>
        </div>

        <div className="split-balance">
          <div className="split-labels">
            <span>
              Temel Bilimler: <strong>{formatDurationHM(temelSec)}</strong> (%{temelPct})
              <span className="muted-sm"> · ideal %{targetPlan.idealTemelSharePct}</span>
            </span>
            <span>
              Klinik Bilimler: <strong>{formatDurationHM(klinikSec)}</strong> (%{klinikPct})
              <span className="muted-sm"> · ideal %{targetPlan.idealKlinikSharePct}</span>
            </span>
          </div>
          <div className="split-bar">
            <div className="split-temel" style={{ width: `${temelPct}%` }} />
            <div className="split-klinik" style={{ width: `${klinikPct}%` }} />
          </div>
        </div>

        <div className="subject-bars">
          {rankedSubjects.map(({ subject, sec }) => {
            const pct = totalPeriodSec > 0 ? Math.round((sec / totalPeriodSec) * 100) : 0;
            return (
              <div key={subject.id} className="subject-bar-item">
                <div className="subject-bar-meta">
                  <span>
                    <span className="dot" style={{ backgroundColor: subject.color }} />
                    {subject.name}
                  </span>
                  <span className="tabular-nums">
                    <strong>{formatDurationHM(sec)}</strong>{' '}
                    <span className="muted-sm">(%{pct})</span>
                  </span>
                </div>
                <div className="progress-track progress-track-sm">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: subject.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Productive Hour Analysis */}
      <section className="card">
        <div className="section-title-row">
          <div>
            <h3>Verimli Saat Analizi</h3>
            <span className="muted-sm">
              {stats.peakHour !== null
                ? `En yüksek odaklanma saatin: ${String(stats.peakHour).padStart(
                    2,
                    '0'
                  )}:00 – ${String((stats.peakHour + 1) % 24).padStart(2, '0')}:00`
                : 'Kayıt ekledikçe en verimli çalışma saatlerin burada görünür'}
            </span>
          </div>
        </div>

        <div className="hourly-chart">
          {stats.hourlyDistributionSec.map((sec, hour) => {
            const heightPct = sec > 0 ? Math.max(8, Math.round((sec / maxHourSec) * 100)) : 3;
            const isPeak = stats.peakHour === hour && sec > 0;
            return (
              <div
                key={hour}
                className="hour-col"
                title={`${String(hour).padStart(2, '0')}:00 · ${formatDurationHM(sec)}`}
              >
                <div className="hour-bar-wrap">
                  <div
                    className={`hour-bar ${isPeak ? 'peak' : ''}`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                {hour % 3 === 0 && (
                  <span className="hour-label">{String(hour).padStart(2, '0')}</span>
                )}
              </div>
            );
          })}
        </div>

        <div className="time-block-grid">
          {timeBlockSums.map((b) => (
            <div key={b.label} className="time-block-chip">
              <span className="muted-sm">{b.label}</span>
              <strong className="tabular-nums">{formatDurationHM(b.sec)}</strong>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
