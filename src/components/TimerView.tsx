import React, { useState } from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  Flame,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Square,
  Target,
  Timer,
  Volume2,
  VolumeX,
  Vibrate,
} from 'lucide-react';
import { buildGoogleCalendarEventUrl } from '../utils/googleCalendar';
import { TargetScorePlan } from '../utils/targetScoreEngine';
import {
  DEFAULT_PRESETS,
  SUBJECT_MAP,
  TUS_EXAM_SIM_PRESETS,
  TUS_SUBJECTS,
} from '../data/tusSubjects';
import {
  ScheduleBlock,
  ScheduleConfig,
  SoundTheme,
  TimerMode,
  TusSubjectId,
} from '../types';
import { formatClockHMS, formatDurationHM } from '../utils/dateAndStats';
import { playTransitionChime } from '../utils/soundAndWakeLock';
import { CompletedSessionDraft } from '../hooks/useTusTimer';

interface TimerViewProps {
  mode: TimerMode;
  onSwitchMode: (m: TimerMode) => void;
  subjectId: TusSubjectId;
  onSelectSubject: (id: TusSubjectId) => void;
  schedule: ScheduleConfig;
  onUpdateSchedule: (patch: Partial<ScheduleConfig>) => void;
  examSimMin: number;
  onChangeExamSimMin: (m: number) => void;
  examSimLabel: string;
  onChangeExamSimLabel: (l: string) => void;
  isRunning: boolean;
  isActive: boolean;
  waitingForNext: boolean;
  displaySec: number;
  progressRatio: number;
  blocks: ScheduleBlock[];
  currentBlock: ScheduleBlock | null;
  currentBlockIndex: number;
  todaySec: number;
  dailyGoalMin: number;
  streakDays: number;
  lastCompleted: CompletedSessionDraft | null;
  onSaveSessionMeta: (sessionId: string, questions?: number, note?: string) => void;
  onDismissCompleted: () => void;
  onToggleRunning: () => void;
  onFinishAndSave: () => void;
  onReset: () => void;
  onSkipBlock: () => void;
  onOpenScreensaver: () => void;
  targetPlan: TargetScorePlan;
  prioritySubjects: TusSubjectId[];
  onOpenTargetModal: () => void;
  onApplyTargetSchedule: () => void;
}

export const TimerView: React.FC<TimerViewProps> = ({
  mode,
  onSwitchMode,
  subjectId,
  onSelectSubject,
  schedule,
  onUpdateSchedule,
  examSimMin,
  onChangeExamSimMin,
  examSimLabel,
  onChangeExamSimLabel,
  isRunning,
  isActive,
  waitingForNext,
  displaySec,
  progressRatio,
  blocks,
  currentBlock,
  currentBlockIndex,
  todaySec,
  dailyGoalMin,
  streakDays,
  lastCompleted,
  onSaveSessionMeta,
  onDismissCompleted,
  onToggleRunning,
  onFinishAndSave,
  onReset,
  onSkipBlock,
  onOpenScreensaver,
  targetPlan,
  prioritySubjects,
  onOpenTargetModal,
  onApplyTargetSchedule,
}) => {
  const [questionsInput, setQuestionsInput] = useState('');
  const [noteInput, setNoteInput] = useState('');

  const subject = SUBJECT_MAP[subjectId];
  const isBreak = mode === 'pomodoro' && currentBlock?.type === 'break';

  const totalPlannedStudyMin = schedule.studyMin * schedule.repeats;
  const totalPlannedBreakMin = schedule.breakMin * schedule.repeats;
  const totalPlannedMin = totalPlannedStudyMin + totalPlannedBreakMin;

  const estimatedEnd = new Date(Date.now() + totalPlannedMin * 60 * 1000);
  const estimatedEndStr = `${String(estimatedEnd.getHours()).padStart(2, '0')}:${String(
    estimatedEnd.getMinutes()
  ).padStart(2, '0')}`;

  const goalPct = Math.min(200, Math.round((todaySec / Math.max(60, dailyGoalMin * 60)) * 100));

  const temelSubjects = TUS_SUBJECTS.filter((s) => s.category === 'temel');
  const klinikSubjects = TUS_SUBJECTS.filter((s) => s.category === 'klinik');

  const handleConfirmMeta = (e: React.FormEvent) => {
    e.preventDefault();
    if (lastCompleted?.sessionId) {
      const q = questionsInput.trim() ? Number(questionsInput) : undefined;
      onSaveSessionMeta(
        lastCompleted.sessionId,
        Number.isFinite(q) ? q : undefined,
        noteInput.trim() || undefined
      );
    }
    setQuestionsInput('');
    setNoteInput('');
    onDismissCompleted();
  };

  return (
    <div className="timer-layout">
      {/* Top Today Quick Strip */}
      <div className="quick-strip">
        <div className="quick-stat">
          <span className="quick-label">Bugün</span>
          <strong className="tabular-nums">{formatDurationHM(todaySec)}</strong>
          <span className="quick-sub">
            / {formatDurationHM(dailyGoalMin * 60)} (%{goalPct})
          </span>
        </div>
        <button
          type="button"
          className="quick-target-btn"
          onClick={onOpenTargetModal}
          title="Hedef puanına göre tüm programı özelleştir"
        >
          <Target size={14} />
          <span>
            Hedef {targetPlan.targetScore.toFixed(1)}{' '}
            {targetPlan.scoreType === 'temel' ? 'T' : 'K'} · ~{targetPlan.neededTotalNet} net
          </span>
        </button>
        <div className="quick-stat">
          <Flame size={15} className="text-amber" />
          <strong className="tabular-nums">{streakDays} gün</strong>
          <span className="quick-sub">seri</span>
        </div>
        <button
          type="button"
          className="btn-outline btn-sm"
          onClick={onOpenScreensaver}
          title="Dikkat dağıtmayan OLED Tam Ekran Modu (Kısayol: F)"
        >
          <Maximize2 size={14} />
          <span>Odak / Screensaver</span>
        </button>
      </div>

      {/* Mode Selector */}
      <div className="segmented-control">
        <button
          type="button"
          disabled={isActive}
          className={mode === 'pomodoro' ? 'active' : ''}
          onClick={() => onSwitchMode('pomodoro')}
        >
          <Timer size={15} />
          <span>Etüt Döngüsü</span>
        </button>
        <button
          type="button"
          disabled={isActive}
          className={mode === 'stopwatch' ? 'active' : ''}
          onClick={() => onSwitchMode('stopwatch')}
        >
          <Clock size={15} />
          <span>Serbest Kronometre</span>
        </button>
        <button
          type="button"
          disabled={isActive}
          className={mode === 'exam_sim' ? 'active' : ''}
          onClick={() => onSwitchMode('exam_sim')}
        >
          <Sparkles size={15} />
          <span>TUS Simülasyonu</span>
        </button>
      </div>

      {/* Main Hero Clock Card */}
      <section className={`card clock-card ${isBreak ? 'clock-card-break' : ''}`}>
        <span className="hero-orb hero-orb-1" aria-hidden="true" />
        <span className="hero-orb hero-orb-2" aria-hidden="true" />
        <div className="clock-header-row">
          <span className="subject-pill">
            <span
              className="dot"
              style={{ backgroundColor: isBreak ? '#bae6fd' : '#ffffff' }}
            />
            {isBreak ? 'Mola Zamanı' : subject.name}
          </span>

          {mode === 'pomodoro' && currentBlock && (
            <span className="phase-pill">
              {currentBlock.label} · {currentBlockIndex + 1}/{blocks.length}
            </span>
          )}
          {mode === 'exam_sim' && <span className="phase-pill">{examSimLabel}</span>}
          {mode === 'stopwatch' && <span className="phase-pill">Serbest Kayıt</span>}
        </div>

        <div className="clock-readout tabular-nums">{formatClockHMS(displaySec)}</div>

        {mode !== 'stopwatch' && (
          <div className="clock-progress-bar">
            <div
              className="clock-progress-fill"
              style={{
                width: `${Math.round(progressRatio * 100)}%`,
              }}
            />
          </div>
        )}

        {waitingForNext && (
          <div className="info-banner">
            Sıradaki blok hazır: <strong>{currentBlock?.label}</strong> — devam etmek için Başlat'a bas.
          </div>
        )}

        <div className="clock-actions">
          <button
            type="button"
            className={`btn-primary btn-lg ${isRunning ? 'btn-pause' : ''}`}
            onClick={onToggleRunning}
          >
            {isRunning ? <Pause size={20} /> : <Play size={20} />}
            <span>
              {isRunning
                ? 'Duraklat'
                : waitingForNext
                ? 'Sonraki Bloğu Başlat'
                : isActive
                ? 'Devam Et'
                : 'Başlat'}
            </span>
          </button>

          {isActive && (
            <>
              <button
                type="button"
                className="btn-success"
                onClick={onFinishAndSave}
                title="Geçen süreyi takvime kaydet ve bitir"
              >
                <Square size={16} />
                <span>Bitir & Kaydet</span>
              </button>

              {mode === 'pomodoro' && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={onSkipBlock}
                  title="Sıradaki etüt/mola bloğuna geç"
                >
                  <SkipForward size={16} />
                </button>
              )}

              <button
                type="button"
                className="btn-ghost"
                onClick={onReset}
                title="Kaydetmeden sıfırla"
              >
                <RotateCcw size={16} />
              </button>
            </>
          )}
        </div>
      </section>

      {/* Post-Session Optional Quick Note Banner */}
      {lastCompleted && (
        <form className="card completed-banner" onSubmit={handleConfirmMeta}>
          <div className="completed-header">
            <Check size={16} className="text-emerald" />
            <span>
              <strong>{SUBJECT_MAP[lastCompleted.subjectId].shortName}</strong> ·{' '}
              {formatDurationHM(lastCompleted.durationSec)} takvime kaydedildi!
            </span>
          </div>
          {lastCompleted.sessionId && (
            <div className="completed-inputs">
              <input
                type="number"
                min={0}
                max={2000}
                placeholder="Çözülen soru (ops.)"
                value={questionsInput}
                onChange={(e) => setQuestionsInput(e.target.value)}
              />
              <input
                type="text"
                placeholder="Konu / kısa not (ops.)"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
              />
              <button type="submit" className="btn-primary btn-sm">
                Kaydet
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={onDismissCompleted}
              >
                Kapat
              </button>
            </div>
          )}
        </form>
      )}

      {/* TUS Subject Picker */}
      <section className="card">
        <div className="section-title-row">
          <h3>TUS Dersi Seç</h3>
          <span className="muted-sm">Çalışma seçili derse işlenir</span>
        </div>

        <div className="subject-group-label">Temel Bilimler</div>
        <div className="subject-grid">
          {temelSubjects.map((s) => {
            const isPriority = prioritySubjects.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                className={`subject-chip ${subjectId === s.id ? 'selected' : ''}`}
                onClick={() => onSelectSubject(s.id)}
              >
                <span className="dot" style={{ backgroundColor: s.color }} />
                <span>{s.shortName}</span>
                {isPriority && <span className="priority-tag">Öncelik</span>}
              </button>
            );
          })}
        </div>

        <div className="subject-group-label" style={{ marginTop: '0.85rem' }}>
          Klinik Bilimler
        </div>
        <div className="subject-grid">
          {klinikSubjects.map((s) => {
            const isPriority = prioritySubjects.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                className={`subject-chip ${subjectId === s.id ? 'selected' : ''}`}
                onClick={() => onSelectSubject(s.id)}
              >
                <span className="dot" style={{ backgroundColor: s.color }} />
                <span>{s.shortName}</span>
                {isPriority && <span className="priority-tag">Öncelik</span>}
              </button>
            );
          })}
        </div>
      </section>

      {/* Pre-Start Schedule Configuration (Pomodoro Mode) */}
      {mode === 'pomodoro' && (
        <section className="card">
          <div className="section-title-row">
            <h3>Çalışma Düzeni & Tekrar Planı</h3>
            <span className="muted-sm">
              Toplam {formatDurationHM(totalPlannedStudyMin * 60)} etüt · Tahmini bitiş {estimatedEndStr}
            </span>
          </div>

          <div className="preset-row">
            <button
              type="button"
              disabled={isActive}
              className={`preset-pill ${
                schedule.studyMin === targetPlan.recommendedSchedule.studyMin &&
                schedule.breakMin === targetPlan.recommendedSchedule.breakMin &&
                schedule.repeats === targetPlan.recommendedSchedule.repeats
                  ? 'active'
                  : ''
              }`}
              onClick={onApplyTargetSchedule}
            >
              ✨ Hedef {targetPlan.targetScore.toFixed(1)} Önerisi (
              {targetPlan.recommendedSchedule.studyMin}/{targetPlan.recommendedSchedule.breakMin} ×
              {targetPlan.recommendedSchedule.repeats})
            </button>
            {DEFAULT_PRESETS.map((p) => {
              const isMatch =
                schedule.studyMin === p.studyMin &&
                schedule.breakMin === p.breakMin &&
                schedule.repeats === p.repeats;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={isActive}
                  className={`preset-pill ${isMatch ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateSchedule({
                      studyMin: p.studyMin,
                      breakMin: p.breakMin,
                      repeats: p.repeats,
                    })
                  }
                >
                  {p.name}
                </button>
              );
            })}
          </div>

          <div className="schedule-inputs-grid">
            <label className="num-field">
              <span>Çalışma (dk)</span>
              <input
                type="number"
                min={5}
                max={180}
                disabled={isActive}
                value={schedule.studyMin}
                onChange={(e) =>
                  onUpdateSchedule({ studyMin: Math.max(1, Number(e.target.value) || 50) })
                }
              />
            </label>
            <label className="num-field">
              <span>Mola (dk)</span>
              <input
                type="number"
                min={0}
                max={60}
                disabled={isActive}
                value={schedule.breakMin}
                onChange={(e) =>
                  onUpdateSchedule({ breakMin: Math.max(0, Number(e.target.value) || 0) })
                }
              />
            </label>
            <label className="num-field">
              <span>Tekrar Sayısı</span>
              <input
                type="number"
                min={1}
                max={15}
                disabled={isActive}
                value={schedule.repeats}
                onChange={(e) =>
                  onUpdateSchedule({
                    repeats: Math.max(1, Math.min(15, Number(e.target.value) || 1)),
                  })
                }
              />
            </label>
          </div>

          {/* Automatic Block Queue Preview */}
          <div className="block-queue">
            {blocks.map((blk, i) => {
              const stateClass =
                isActive && i < currentBlockIndex
                  ? 'done'
                  : isActive && i === currentBlockIndex
                  ? 'current'
                  : '';
              return (
                <div
                  key={blk.index}
                  className={`queue-chip ${blk.type} ${stateClass}`}
                >
                  <span>{blk.type === 'study' ? `${schedule.studyMin}dk` : `${schedule.breakMin}dk`}</span>
                  <small>{blk.type === 'study' ? `Etüt ${blk.round}` : 'Mola'}</small>
                </div>
              );
            })}
          </div>

          <div className="toggle-row">
            <label className="checkbox-pill">
              <input
                type="checkbox"
                checked={schedule.autoAdvance}
                onChange={(e) => onUpdateSchedule({ autoAdvance: e.target.checked })}
              />
              <span>Etüt/mola otomatik geçsin</span>
            </label>

            <button
              type="button"
              className={`icon-toggle ${schedule.soundEnabled ? 'on' : ''}`}
              onClick={() => onUpdateSchedule({ soundEnabled: !schedule.soundEnabled })}
            >
              {schedule.soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
              <span>Ses</span>
            </button>

            {schedule.soundEnabled && (
              <select
                className="sound-theme-select"
                value={schedule.soundTheme || 'chime'}
                onChange={(e) => {
                  const theme = e.target.value as SoundTheme;
                  onUpdateSchedule({ soundTheme: theme });
                  playTransitionChime('study_done', theme);
                }}
                title="Uyarı sesi teması"
              >
                <option value="chime">Yumuşak Çan</option>
                <option value="digital">Klasik Dijital</option>
                <option value="minimal">Minimal Tık</option>
              </select>
            )}

            <button
              type="button"
              className={`icon-toggle ${schedule.vibrateEnabled ? 'on' : ''}`}
              onClick={() => onUpdateSchedule({ vibrateEnabled: !schedule.vibrateEnabled })}
            >
              <Vibrate size={14} />
              <span>Titreşim</span>
            </button>

            <a
              href={buildGoogleCalendarEventUrl({
                title: `TUS Etüt: ${subject.shortName} (${schedule.studyMin}/${schedule.breakMin} ×${schedule.repeats})`,
                startMs: Date.now(),
                endMs: Date.now() + totalPlannedMin * 60 * 1000,
                details: `Planlanan etüt: ${schedule.repeats} tur × ${schedule.studyMin} dk çalışma / ${schedule.breakMin} dk mola\nDers: ${subject.name}`,
              })}
              target="_blank"
              rel="noreferrer"
              className="icon-toggle on"
              style={{ textDecoration: 'none' }}
              title="Bu etüt bloğunu Google Takvim'e planla"
            >
              <CalendarPlus size={14} />
              <span>Google Takvim'e Planla</span>
            </a>
          </div>
        </section>
      )}

      {/* TUS Exam Simulation Configuration */}
      {mode === 'exam_sim' && (
        <section className="card">
          <div className="section-title-row">
            <h3>TUS Sınav Simülasyonu</h3>
            <span className="muted-sm">Gerçek sınav süreleri</span>
          </div>
          <div className="sim-preset-grid">
            {TUS_EXAM_SIM_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={isActive}
                className={`sim-card ${
                  examSimLabel === preset.name && examSimMin === preset.durationMin
                    ? 'active'
                    : ''
                }`}
                onClick={() => {
                  onChangeExamSimMin(preset.durationMin);
                  onChangeExamSimLabel(preset.name);
                  onSelectSubject(preset.defaultSubjectId);
                }}
              >
                <strong>{preset.name}</strong>
                <span>{preset.description}</span>
              </button>
            ))}
          </div>
          <div className="custom-sim-row">
            <label className="num-field">
              <span>Özel Simülasyon Süresi (dk)</span>
              <input
                type="number"
                min={10}
                max={300}
                disabled={isActive}
                value={examSimMin}
                onChange={(e) => {
                  onChangeExamSimMin(Math.max(10, Number(e.target.value) || 135));
                  onChangeExamSimLabel('Özel Sınav Simülasyonu');
                }}
              />
            </label>
          </div>
        </section>
      )}
    </div>
  );
};
