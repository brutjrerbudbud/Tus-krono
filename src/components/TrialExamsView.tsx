import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  Minus,
  Plus,
  Target,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { SUBJECT_MAP, TUS_SUBJECTS } from '../data/tusSubjects';
import { AppSettings, TrialExam, TrialExamKind, TusSubjectId } from '../types';
import {
  calcTusNet,
  estimateTotalNetForTargetScore,
  estimateTusScores,
  toLocalDateKey,
} from '../utils/dateAndStats';
import { generateId } from '../utils/storage';
import { TargetScorePlan } from '../utils/targetScoreEngine';

interface TrialExamsViewProps {
  exams: TrialExam[];
  settings: AppSettings;
  targetPlan: TargetScorePlan;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddExam: (exam: TrialExam) => void;
  onDeleteExam: (id: string) => void;
  onOpenTargetModal: () => void;
}

type GeneralMetric = 'score' | 'totalNet' | 'temelNet' | 'klinikNet';

function formatDelta(val: number | null): {
  text: string;
  cls: string;
  dir: 'up' | 'down' | 'flat';
} {
  if (val === null) return { text: 'İlk', cls: 'delta-flat', dir: 'flat' };
  const rounded = Math.round(val * 100) / 100;
  if (rounded > 0) return { text: `+${rounded.toFixed(2)}`, cls: 'delta-up', dir: 'up' };
  if (rounded < 0) return { text: `${rounded.toFixed(2)}`, cls: 'delta-down', dir: 'down' };
  return { text: '0.00', cls: 'delta-flat', dir: 'flat' };
}

export const TrialExamsView: React.FC<TrialExamsViewProps> = ({
  exams,
  settings,
  targetPlan,
  onUpdateSettings,
  onAddExam,
  onDeleteExam,
  onOpenTargetModal,
}) => {
  const [kind, setKind] = useState<TrialExamKind>('general');
  const [subjectFilter, setSubjectFilter] = useState<TusSubjectId>('patoloji');
  const [generalMetric, setGeneralMetric] = useState<GeneralMetric>('score');

  // Form states
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(toLocalDateKey());
  const [temelD, setTemelD] = useState('');
  const [temelY, setTemelY] = useState('');
  const [klinikD, setKlinikD] = useState('');
  const [klinikY, setKlinikY] = useState('');
  const [manualScoreOverride, setManualScoreOverride] = useState('');

  const [subD, setSubD] = useState('');
  const [subY, setSubY] = useState('');
  const [note, setNote] = useState('');

  const activeExams = useMemo(
    () =>
      exams
        .filter((e) => !e.deleted)
        .sort((a, b) => a.date.localeCompare(b.date) || a.updatedAt - b.updatedAt),
    [exams]
  );

  const filteredExams = useMemo(() => {
    if (kind === 'general') {
      return activeExams.filter((e) => e.kind === 'general');
    }
    return activeExams.filter((e) => e.kind === 'subject' && e.subjectId === subjectFilter);
  }, [activeExams, kind, subjectFilter]);

  const getExamPrimaryScore = (exam: TrialExam): number => {
    if (settings.targetScoreType === 'temel') {
      if (exam.temelScore !== undefined) return exam.temelScore;
      if (exam.temelNet !== undefined && exam.klinikNet !== undefined) {
        return estimateTusScores(exam.temelNet, exam.klinikNet).temelScore;
      }
      return exam.score ?? 0;
    }
    if (exam.score !== undefined && !exam.isEstimatedScore) return exam.score;
    if (exam.klinikScore !== undefined) return exam.klinikScore;
    if (exam.temelNet !== undefined && exam.klinikNet !== undefined) {
      return estimateTusScores(exam.temelNet, exam.klinikNet).klinikScore;
    }
    return exam.score ?? 0;
  };

  const getMetricValue = (exam: TrialExam): number => {
    if (kind === 'subject') return exam.totalNet;
    if (generalMetric === 'temelNet') return exam.temelNet ?? 0;
    if (generalMetric === 'klinikNet') return exam.klinikNet ?? 0;
    if (generalMetric === 'score') return getExamPrimaryScore(exam);
    return exam.totalNet;
  };

  const chartPoints = useMemo(() => {
    return filteredExams.map((exam, idx, arr) => {
      const val = getMetricValue(exam);
      const prevVal = idx > 0 ? getMetricValue(arr[idx - 1]) : null;
      return {
        exam,
        val,
        delta: prevVal !== null ? val - prevVal : null,
      };
    });
  }, [filteredExams, kind, generalMetric, settings.targetScoreType]);

  const summary = useMemo(() => {
    if (chartPoints.length === 0) return null;
    const latest = chartPoints[chartPoints.length - 1];
    const first = chartPoints[0];
    const best = Math.max(...chartPoints.map((p) => p.val));
    return {
      latestVal: latest.val,
      lastDelta: latest.delta,
      overallDelta: chartPoints.length > 1 ? latest.val - first.val : null,
      bestVal: best,
      count: chartPoints.length,
    };
  }, [chartPoints]);

  const latestGeneralExam = useMemo(() => {
    const gens = activeExams.filter((e) => e.kind === 'general');
    return gens.length > 0 ? gens[gens.length - 1] : null;
  }, [activeExams]);

  const latestGeneralScore = latestGeneralExam ? getExamPrimaryScore(latestGeneralExam) : null;
  const gapToTarget =
    latestGeneralScore !== null
      ? Math.round((latestGeneralScore - settings.targetTusScore) * 100) / 100
      : null;

  const requiredNetEstimate = estimateTotalNetForTargetScore(
    settings.targetTusScore,
    settings.targetScoreType
  );

  // Live automatic TUS score preview in form
  const previewTemelNet = calcTusNet(Number(temelD) || 0, Number(temelY) || 0);
  const previewKlinikNet = calcTusNet(Number(klinikD) || 0, Number(klinikY) || 0);
  const previewScores = estimateTusScores(previewTemelNet, previewKlinikNet);
  const previewSubNet = calcTusNet(Number(subD) || 0, Number(subY) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const now = Date.now();

    if (kind === 'general') {
      const td = Math.max(0, Number(temelD) || 0);
      const ty = Math.max(0, Number(temelY) || 0);
      const kd = Math.max(0, Number(klinikD) || 0);
      const ky = Math.max(0, Number(klinikY) || 0);
      const temelNet = calcTusNet(td, ty);
      const klinikNet = calcTusNet(kd, ky);
      const totalNet = Math.round((temelNet + klinikNet) * 100) / 100;
      const estimated = estimateTusScores(temelNet, klinikNet);
      const parsedOverride = manualScoreOverride.trim() ? Number(manualScoreOverride) : undefined;
      const hasOverride = parsedOverride !== undefined && Number.isFinite(parsedOverride);

      const primaryScore = hasOverride
        ? parsedOverride
        : settings.targetScoreType === 'temel'
        ? estimated.temelScore
        : estimated.klinikScore;

      onAddExam({
        id: generateId('exm'),
        date,
        kind: 'general',
        title: title.trim() || `Genel TUS Denemesi #${filteredExams.length + 1}`,
        temelCorrect: td,
        temelWrong: ty,
        temelNet,
        klinikCorrect: kd,
        klinikWrong: ky,
        klinikNet,
        totalNet,
        score: primaryScore,
        klinikScore: hasOverride && settings.targetScoreType === 'klinik' ? parsedOverride : estimated.klinikScore,
        temelScore: hasOverride && settings.targetScoreType === 'temel' ? parsedOverride : estimated.temelScore,
        isEstimatedScore: !hasOverride,
        note: note.trim() || undefined,
        updatedAt: now,
      });

      setTitle('');
      setTemelD('');
      setTemelY('');
      setKlinikD('');
      setKlinikY('');
      setManualScoreOverride('');
      setNote('');
    } else {
      const d = Math.max(0, Number(subD) || 0);
      const y = Math.max(0, Number(subY) || 0);
      const net = calcTusNet(d, y);
      const subName = SUBJECT_MAP[subjectFilter].shortName;

      onAddExam({
        id: generateId('exm'),
        date,
        kind: 'subject',
        subjectId: subjectFilter,
        title: title.trim() || `${subName} Denemesi #${filteredExams.length + 1}`,
        correct: d,
        wrong: y,
        totalNet: net,
        note: note.trim() || undefined,
        updatedAt: now,
      });

      setTitle('');
      setSubD('');
      setSubY('');
      setNote('');
    }
  };

  // Lightweight pure-SVG chart geometry (includes Target Score reference line when plotting score)
  const svgW = 640;
  const svgH = 220;
  const padL = 46;
  const padR = 24;
  const padT = 24;
  const padB = 30;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const showTargetLine = kind === 'general' && generalMetric === 'score';

  const chartSvgData = useMemo(() => {
    if (chartPoints.length === 0) return null;
    const vals = chartPoints.map((p) => p.val);
    if (showTargetLine) vals.push(settings.targetTusScore);
    const minRaw = Math.min(...vals);
    const maxRaw = Math.max(...vals);
    const span = Math.max(5, maxRaw - minRaw);
    const yMin = Math.floor((minRaw - span * 0.15) * 10) / 10;
    const yMax = Math.ceil((maxRaw + span * 0.15) * 10) / 10;

    const toY = (v: number) => padT + plotH - ((v - yMin) / Math.max(1, yMax - yMin)) * plotH;

    const coords = chartPoints.map((pt, i) => {
      const x =
        chartPoints.length === 1
          ? padL + plotW / 2
          : padL + (i / (chartPoints.length - 1)) * plotW;
      const y = toY(pt.val);
      return { ...pt, x, y };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(
            1
          )} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
        : '';

    const yTicks = [yMin, (yMin + yMax) / 2, yMax].map((v) => ({
      val: Math.round(v * 10) / 10,
      y: toY(v),
    }));

    const targetY = showTargetLine ? toY(settings.targetTusScore) : null;

    return { coords, linePath, areaPath, yTicks, targetY };
  }, [chartPoints, plotW, plotH, showTargetLine, settings.targetTusScore]);

  return (
    <div className="exams-layout">
      {/* Target TUS Score Card */}
      <section className="card">
        <div className="goal-controls-row">
          <div className="goal-label-group">
            <Target size={18} className="text-emerald" />
            <div>
              <div className="goal-title">
                Hedef TUS Puanı{' '}
                {settings.targetBranchName ? `(${settings.targetBranchName})` : ''}
              </div>
              <div className="muted-sm">
                Gereken tahmini net: <strong>~{targetPlan.neededTotalNet} net</strong> (Temel ~
                {targetPlan.neededTemelNet} · Klinik ~{targetPlan.neededKlinikNet}) ·{' '}
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={onOpenTargetModal}
                >
                  Branş & Planı Düzenle
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <div className="mini-tabs">
              <button
                type="button"
                className={settings.targetScoreType === 'klinik' ? 'active' : ''}
                onClick={() => onUpdateSettings({ targetScoreType: 'klinik' })}
              >
                Klinik (K)
              </button>
              <button
                type="button"
                className={settings.targetScoreType === 'temel' ? 'active' : ''}
                onClick={() => onUpdateSettings({ targetScoreType: 'temel' })}
              >
                Temel (T)
              </button>
            </div>

            <div className="goal-stepper">
              <button
                type="button"
                className="btn-outline btn-sm"
                onClick={() =>
                  onUpdateSettings({
                    targetTusScore: Math.max(45, Math.round((settings.targetTusScore - 0.5) * 10) / 10),
                  })
                }
              >
                -0.5
              </button>
              <strong className="goal-value tabular-nums">
                {settings.targetTusScore.toFixed(1)}
              </strong>
              <button
                type="button"
                className="btn-outline btn-sm"
                onClick={() =>
                  onUpdateSettings({
                    targetTusScore: Math.min(85, Math.round((settings.targetTusScore + 0.5) * 10) / 10),
                  })
                }
              >
                +0.5
              </button>
            </div>
          </div>
        </div>

        {latestGeneralScore !== null && gapToTarget !== null && (
          <div className="target-score-status">
            <div className="progress-row">
              <span>
                Son Genel Deneme ({settings.targetScoreType === 'temel' ? 'T' : 'K'} Puanı):{' '}
                <strong className="tabular-nums">{latestGeneralScore.toFixed(2)}</strong>
              </span>
              <span className={`tabular-nums ${gapToTarget >= 0 ? 'delta-up' : 'delta-down'}`}>
                <strong>
                  {gapToTarget >= 0
                    ? `Hedefin +${gapToTarget.toFixed(2)} puan üstündesin!`
                    : `Hedefe ${Math.abs(gapToTarget).toFixed(2)} puan kaldı`}
                </strong>
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${Math.min(100, Math.max(0, Math.round((latestGeneralScore / settings.targetTusScore) * 100)))}%`,
                  backgroundColor: gapToTarget >= 0 ? '#22c55e' : '#f59e0b',
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Kind Switcher: Genel TUS vs Ders Bazlı */}
      <div className="segmented-control">
        <button
          type="button"
          className={kind === 'general' ? 'active' : ''}
          onClick={() => setKind('general')}
        >
          Genel TUS Denemeleri
        </button>
        <button
          type="button"
          className={kind === 'subject' ? 'active' : ''}
          onClick={() => setKind('subject')}
        >
          Ders Bazlı Denemeler
        </button>
      </div>

      {/* Subject filter pills when in Subject mode */}
      {kind === 'subject' && (
        <div className="subject-grid compact-grid">
          {TUS_SUBJECTS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`subject-chip ${subjectFilter === s.id ? 'selected' : ''}`}
              style={
                subjectFilter === s.id
                  ? { borderColor: s.color, backgroundColor: `${s.color}22` }
                  : undefined
              }
              onClick={() => setSubjectFilter(s.id)}
            >
              <span className="dot" style={{ backgroundColor: s.color }} />
              <span>{s.shortName}</span>
            </button>
          ))}
        </div>
      )}

      {/* Progress Graph & +/- Trend Card */}
      <section className="card">
        <div className="section-title-row">
          <div className="goal-label-group">
            <TrendingUp size={18} className="text-emerald" />
            <div>
              <h3>
                {kind === 'general'
                  ? 'Genel TUS Gelişim Grafiği'
                  : `${SUBJECT_MAP[subjectFilter].name} Gelişim Grafiği`}
              </h3>
              <span className="muted-sm">
                Denemeler arası yükselme / düşüş (+/-) ve hedef puan çizgisi
              </span>
            </div>
          </div>

          {kind === 'general' && (
            <div className="mini-tabs">
              {(
                [
                  ['score', 'TUS Puanı'],
                  ['totalNet', 'Toplam Net'],
                  ['temelNet', 'Temel'],
                  ['klinikNet', 'Klinik'],
                ] as const
              ).map(([mKey, label]) => (
                <button
                  key={mKey}
                  type="button"
                  className={generalMetric === mKey ? 'active' : ''}
                  onClick={() => setGeneralMetric(mKey)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Summary +/- KPIs */}
        {summary && (
          <div className="exam-summary-row">
            <div className="exam-kpi">
              <span className="muted-sm">Son Sonuç</span>
              <strong className="tabular-nums">{summary.latestVal.toFixed(2)}</strong>
            </div>
            <div className="exam-kpi">
              <span className="muted-sm">Öncekiye Göre</span>
              {(() => {
                const d = formatDelta(summary.lastDelta);
                return (
                  <strong className={`tabular-nums ${d.cls}`}>
                    {d.dir === 'up' && <ArrowUpRight size={15} />}
                    {d.dir === 'down' && <ArrowDownRight size={15} />}
                    {d.dir === 'flat' && <Minus size={14} />}
                    {d.text}
                  </strong>
                );
              })()}
            </div>
            <div className="exam-kpi">
              <span className="muted-sm">Toplam Değişim</span>
              {(() => {
                const d = formatDelta(summary.overallDelta);
                return <strong className={`tabular-nums ${d.cls}`}>{d.text}</strong>;
              })()}
            </div>
            <div className="exam-kpi">
              <span className="muted-sm">En Yüksek</span>
              <strong className="tabular-nums text-emerald">
                {summary.bestVal.toFixed(2)}
              </strong>
            </div>
          </div>
        )}

        {/* Lightweight SVG Line Graph */}
        {!chartSvgData ? (
          <div className="empty-state-box">
            Henüz bu kategoride deneme kaydı yok. Aşağıdan ilk denemeni ekle, puanın ve grafiğin otomatik hesaplansın.
          </div>
        ) : (
          <div className="svg-chart-wrap">
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="exam-svg-chart">
              <defs>
                <linearGradient id="examGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#635bff" stopOpacity="0.26" />
                  <stop offset="100%" stopColor="#635bff" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {chartSvgData.yTicks.map((t, i) => (
                <g key={i}>
                  <line
                    x1={padL}
                    y1={t.y}
                    x2={svgW - padR}
                    y2={t.y}
                    stroke="var(--chart-grid)"
                    strokeDasharray="3 4"
                  />
                  <text
                    x={padL - 8}
                    y={t.y + 4}
                    textAnchor="end"
                    fill="var(--chart-label)"
                    fontSize="11"
                  >
                    {t.val}
                  </text>
                </g>
              ))}

              {/* Target TUS Score Dashed Reference Line */}
              {chartSvgData.targetY !== null && (
                <g>
                  <line
                    x1={padL}
                    y1={chartSvgData.targetY}
                    x2={svgW - padR}
                    y2={chartSvgData.targetY}
                    stroke="#f59e0b"
                    strokeWidth="1.75"
                    strokeDasharray="6 4"
                  />
                  <text
                    x={svgW - padR}
                    y={chartSvgData.targetY - 6}
                    textAnchor="end"
                    fill="#d97706"
                    fontSize="10.5"
                    fontWeight="700"
                  >
                    Hedef: {settings.targetTusScore.toFixed(1)}
                  </text>
                </g>
              )}

              {chartSvgData.areaPath && (
                <path d={chartSvgData.areaPath} fill="url(#examGrad)" />
              )}

              {chartSvgData.coords.length > 1 && (
                <path
                  d={chartSvgData.linePath}
                  fill="none"
                  stroke="#635bff"
                  strokeWidth="2.8"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}

              {chartSvgData.coords.map((c) => {
                const dotColor =
                  c.delta === null
                    ? '#635bff'
                    : c.delta >= 0
                    ? '#16a34a'
                    : '#ef4444';
                return (
                  <g key={c.exam.id}>
                    <circle
                      cx={c.x}
                      cy={c.y}
                      r={5.5}
                      fill={dotColor}
                      stroke="var(--surface)"
                      strokeWidth="2.5"
                    />
                    <text
                      x={c.x}
                      y={c.y - 11}
                      textAnchor="middle"
                      fill="var(--text)"
                      fontSize="10.5"
                      fontWeight="700"
                    >
                      {c.val.toFixed(1)}
                    </text>
                    <text
                      x={c.x}
                      y={svgH - 8}
                      textAnchor="middle"
                      fill="var(--chart-label)"
                      fontSize="10"
                    >
                      {c.exam.date.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>

      <div className="exams-bottom-grid">
        {/* Add Exam Form with Live TUS Score Calculator */}
        <section className="card">
          <h3 style={{ marginBottom: '0.75rem' }}>
            {kind === 'general'
              ? 'Yeni Genel TUS Denemesi + Puan Hesaplayıcı'
              : `Yeni ${SUBJECT_MAP[subjectFilter].shortName} Denemesi Ekle`}
          </h3>

          <form className="exam-form" onSubmit={handleSubmit}>
            <div className="exam-form-row-2">
              <label className="num-field">
                <span>Deneme Adı / Yayın</span>
                <input
                  type="text"
                  placeholder="Örn. TUSTIME Deneme 4"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label className="num-field">
                <span>Tarih</span>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
            </div>

            {kind === 'general' ? (
              <>
                <div className="exam-form-row-2">
                  <div className="sub-box">
                    <div className="sub-box-title">
                      Temel Bilimler <strong className="text-emerald">Net: {previewTemelNet}</strong>
                    </div>
                    <div className="exam-form-row-2">
                      <label className="num-field">
                        <span>Doğru</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="0"
                          value={temelD}
                          onChange={(e) => setTemelD(e.target.value)}
                        />
                      </label>
                      <label className="num-field">
                        <span>Yanlış</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="0"
                          value={temelY}
                          onChange={(e) => setTemelY(e.target.value)}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="sub-box">
                    <div className="sub-box-title">
                      Klinik Bilimler <strong className="text-emerald">Net: {previewKlinikNet}</strong>
                    </div>
                    <div className="exam-form-row-2">
                      <label className="num-field">
                        <span>Doğru</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="0"
                          value={klinikD}
                          onChange={(e) => setKlinikD(e.target.value)}
                        />
                      </label>
                      <label className="num-field">
                        <span>Yanlış</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          placeholder="0"
                          value={klinikY}
                          onChange={(e) => setKlinikY(e.target.value)}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Live Automatic TUS Score Calculator Preview */}
                <div className="tus-calc-preview">
                  <div className="tus-calc-header">
                    <Calculator size={15} className="text-emerald" />
                    <span>Tahmini TUS Puanı (Otomatik Hesaplanan)</span>
                  </div>
                  <div className="tus-calc-grid">
                    <div>
                      <span className="muted-sm">Klinik Puanı (K)</span>
                      <strong className="tabular-nums text-emerald">
                        {previewScores.klinikScore.toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="muted-sm">Temel Puanı (T)</span>
                      <strong className="tabular-nums">
                        {previewScores.temelScore.toFixed(2)}
                      </strong>
                    </div>
                    <div>
                      <span className="muted-sm">Hedefe Fark</span>
                      {(() => {
                        const chosen =
                          settings.targetScoreType === 'temel'
                            ? previewScores.temelScore
                            : previewScores.klinikScore;
                        const diff = chosen - settings.targetTusScore;
                        return (
                          <strong className={`tabular-nums ${diff >= 0 ? 'delta-up' : 'delta-down'}`}>
                            {diff >= 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}
                          </strong>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="exam-form-row-2">
                  <label className="num-field">
                    <span>Kurum Puanı (ops. elle ez)</span>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      placeholder="Boşsa otomatik hesaplanır"
                      value={manualScoreOverride}
                      onChange={(e) => setManualScoreOverride(e.target.value)}
                    />
                  </label>
                  <label className="num-field">
                    <span>Not (opsiyonel)</span>
                    <input
                      type="text"
                      placeholder="Eksik konular..."
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                </div>
              </>
            ) : (
              <>
                <div className="sub-box">
                  <div className="sub-box-title">
                    {SUBJECT_MAP[subjectFilter].name}{' '}
                    <strong className="text-emerald">Net: {previewSubNet}</strong>
                  </div>
                  <div className="exam-form-row-2">
                    <label className="num-field">
                      <span>Doğru</span>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        placeholder="0"
                        value={subD}
                        onChange={(e) => setSubD(e.target.value)}
                      />
                    </label>
                    <label className="num-field">
                      <span>Yanlış</span>
                      <input
                        type="number"
                        min={0}
                        max={200}
                        placeholder="0"
                        value={subY}
                        onChange={(e) => setSubY(e.target.value)}
                      />
                    </label>
                  </div>
                </div>

                <label className="num-field">
                  <span>Not (opsiyonel)</span>
                  <input
                    type="text"
                    placeholder="Kaynak veya eksik konu notu..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
              </>
            )}

            <button type="submit" className="btn-primary">
              <Plus size={16} />
              <span>Denemeyi Kaydet</span>
            </button>
          </form>
        </section>

        {/* Exam History with +/- Badges */}
        <section className="card">
          <h3 style={{ marginBottom: '0.75rem' }}>Deneme Geçmişi (+/- Değişim)</h3>
          {chartPoints.length === 0 ? (
            <div className="empty-state-box">Kayıtlı deneme bulunmuyor.</div>
          ) : (
            <div className="exam-list">
              {[...chartPoints].reverse().map(({ exam, val, delta }) => {
                const d = formatDelta(delta);
                const kScore =
                  exam.klinikScore ??
                  (exam.temelNet !== undefined && exam.klinikNet !== undefined
                    ? estimateTusScores(exam.temelNet, exam.klinikNet).klinikScore
                    : exam.score);
                const tScore =
                  exam.temelScore ??
                  (exam.temelNet !== undefined && exam.klinikNet !== undefined
                    ? estimateTusScores(exam.temelNet, exam.klinikNet).temelScore
                    : undefined);
                return (
                  <div key={exam.id} className="exam-row">
                    <div className="exam-row-main">
                      <div className="exam-row-title">
                        <strong>{exam.title}</strong>
                        <span className="muted-sm">{exam.date}</span>
                      </div>
                      <div className="muted-sm">
                        {exam.kind === 'general' ? (
                          <>
                            T: <strong>{exam.temelNet?.toFixed(2)}</strong> · K:{' '}
                            <strong>{exam.klinikNet?.toFixed(2)}</strong> (Top:{' '}
                            {exam.totalNet.toFixed(2)})
                            {kScore !== undefined ? ` · K:${kScore.toFixed(1)}` : ''}
                            {tScore !== undefined ? ` / T:${tScore.toFixed(1)}` : ''}
                          </>
                        ) : (
                          <>
                            {exam.correct ?? 0}D / {exam.wrong ?? 0}Y
                          </>
                        )}
                        {exam.note ? ` · ${exam.note}` : ''}
                      </div>
                    </div>

                    <div className="exam-row-right">
                      <div className="exam-net-badge tabular-nums">{val.toFixed(2)}</div>
                      <span className={`delta-pill tabular-nums ${d.cls}`}>{d.text}</span>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => onDeleteExam(exam.id)}
                        title="Denemeyi sil"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
