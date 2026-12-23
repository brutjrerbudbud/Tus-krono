import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { SUBJECT_MAP, TUS_SUBJECTS } from '../data/tusSubjects';
import { AppSettings, StudySession, TusSubjectId } from '../types';
import {
  TURKISH_MONTHS,
  TURKISH_WEEKDAYS_SHORT,
  formatDurationCompact,
  formatDurationHM,
  getActiveSessions,
  getGoalGradientStyle,
  getTotalsByDate,
  toLocalDateKey,
} from '../utils/dateAndStats';
import { buildSessionGoogleCalendarUrl } from '../utils/googleCalendar';
import { generateId } from '../utils/storage';
import { TargetScorePlan } from '../utils/targetScoreEngine';

interface CalendarViewProps {
  sessions: StudySession[];
  settings: AppSettings;
  targetPlan: TargetScorePlan;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onAddSession: (session: StudySession) => void;
  onEditSession: (sessionId: string, patch: Partial<StudySession>) => void;
  onDeleteSession: (sessionId: string) => void;
  onOpenTargetModal: () => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  sessions,
  settings,
  targetPlan,
  onUpdateSettings,
  onAddSession,
  onEditSession,
  onDeleteSession,
  onOpenTargetModal,
}) => {
  const todayKey = toLocalDateKey();
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);

  // Manual session form state
  const [manualSubject, setManualSubject] = useState<TusSubjectId>('patoloji');
  const [manualHours, setManualHours] = useState('1');
  const [manualMins, setManualMins] = useState('0');
  const [manualQuestions, setManualQuestions] = useState('');
  const [manualNote, setManualNote] = useState('');

  // Inline session edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState<TusSubjectId>('patoloji');
  const [editHours, setEditHours] = useState('0');
  const [editMins, setEditMins] = useState('50');
  const [editQuestions, setEditQuestions] = useState('');
  const [editNote, setEditNote] = useState('');

  const startEditingSession = (ses: StudySession) => {
    setEditingId(ses.id);
    setEditSubject(ses.subjectId);
    const totalMin = Math.round(ses.durationSec / 60);
    setEditHours(String(Math.floor(totalMin / 60)));
    setEditMins(String(totalMin % 60));
    setEditQuestions(ses.questionsSolved !== undefined ? String(ses.questionsSolved) : '');
    setEditNote(ses.note || '');
  };

  const saveEditSession = (ses: StudySession) => {
    const hrs = Math.max(0, Number(editHours) || 0);
    const mins = Math.max(0, Number(editMins) || 0);
    const nextSec = Math.max(60, Math.round((hrs * 60 + mins) * 60));
    const q = editQuestions.trim() ? Number(editQuestions) : undefined;
    onEditSession(ses.id, {
      subjectId: editSubject,
      durationSec: nextSec,
      endTime: ses.startTime + nextSec * 1000,
      questionsSolved: Number.isFinite(q) ? q : undefined,
      note: editNote.trim() || undefined,
    });
    setEditingId(null);
  };

  const activeSessions = useMemo(() => getActiveSessions(sessions), [sessions]);
  const totalsByDate = useMemo(() => getTotalsByDate(activeSessions), [activeSessions]);

  const firstTrackedDate = useMemo(() => {
    const dates = Object.keys(totalsByDate).sort();
    return dates.length > 0 ? dates[0] : todayKey;
  }, [totalsByDate, todayKey]);

  // Calendar grid cells (Monday-first)
  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Mon=0..Sun=6

    const cells: Array<{ day: number | null; dateKey: string | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ day: null, dateKey: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(
        2,
        '0'
      )}`;
      cells.push({ day: d, dateKey: key });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthTotalSec = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
    let sum = 0;
    for (const [date, sec] of Object.entries(totalsByDate)) {
      if (date.startsWith(prefix)) sum += sec;
    }
    return sum;
  }, [totalsByDate, viewYear, viewMonth]);

  const selectedDaySessions = useMemo(() => {
    return activeSessions
      .filter((s) => s.date === selectedDate)
      .sort((a, b) => b.startTime - a.startTime);
  }, [activeSessions, selectedDate]);

  const selectedDayTotalSec = totalsByDate[selectedDate] || 0;

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const t = new Date();
    setViewYear(t.getFullYear());
    setViewMonth(t.getMonth());
    setSelectedDate(todayKey);
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    const hrs = Math.max(0, Number(manualHours) || 0);
    const mins = Math.max(0, Number(manualMins) || 0);
    const durationSec = Math.round((hrs * 60 + mins) * 60);
    if (durationSec < 60) return;

    const [y, m, d] = selectedDate.split('-').map(Number);
    const refEnd = new Date(y, m - 1, d, 18, 0, 0).getTime();
    const q = manualQuestions.trim() ? Number(manualQuestions) : undefined;

    onAddSession({
      id: generateId('man'),
      date: selectedDate,
      startTime: refEnd - durationSec * 1000,
      endTime: refEnd,
      durationSec,
      subjectId: manualSubject,
      mode: 'manual',
      questionsSolved: Number.isFinite(q) ? q : undefined,
      note: manualNote.trim() || undefined,
      updatedAt: Date.now(),
    });

    setManualHours('1');
    setManualMins('0');
    setManualQuestions('');
    setManualNote('');
  };

  const goalHoursFloat = Math.round((settings.dailyGoalMin / 60) * 10) / 10;

  return (
    <div className="calendar-layout">
      {/* Daily Goal & Gradient Legend Card */}
      <section className="card goal-bar-card">
        <div className="goal-controls-row">
          <div className="goal-label-group">
            <Target size={18} className="text-emerald" />
            <div>
              <div className="goal-title">Günlük Çalışma Hedefi</div>
              <div className="muted-sm">
                Hedef {targetPlan.targetScore.toFixed(1)}{' '}
                {targetPlan.scoreType === 'temel' ? 'T' : 'K'} önerisi:{' '}
                <strong>{formatDurationHM(targetPlan.recommendedDailyMin * 60)}</strong>
                {' · '}
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={onOpenTargetModal}
                >
                  Hedef Puanı Ayarla
                </button>
              </div>
            </div>
          </div>

          <div className="goal-stepper">
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() =>
                onUpdateSettings({
                  dailyGoalMin: Math.max(60, settings.dailyGoalMin - 30),
                })
              }
            >
              -30 dk
            </button>
            <strong className="goal-value tabular-nums">
              {formatDurationHM(settings.dailyGoalMin * 60)}
            </strong>
            <button
              type="button"
              className="btn-outline btn-sm"
              onClick={() =>
                onUpdateSettings({
                  dailyGoalMin: Math.min(1080, settings.dailyGoalMin + 30),
                })
              }
            >
              +30 dk
            </button>
          </div>
        </div>

        {/* Continuous Red -> White -> Green Gradient Legend */}
        <div className="gradient-legend">
          <div className="gradient-strip" />
          <div className="gradient-ticks">
            <span>0 sa (Çok uzak)</span>
            <span>{(goalHoursFloat * 0.5).toFixed(1)} sa</span>
            <span className="legend-white-mark">
              {goalHoursFloat} sa (Hedef · Beyaz)
            </span>
            <span>{(goalHoursFloat * 1.5).toFixed(1)} sa+ (Hedef üstü)</span>
          </div>
        </div>

        <label className="checkbox-pill" style={{ marginTop: '0.6rem' }}>
          <input
            type="checkbox"
            checked={settings.showEmptyPastDaysRed}
            onChange={(e) =>
              onUpdateSettings({ showEmptyPastDaysRed: e.target.checked })
            }
          />
          <span>Hiç çalışılmayan geçmiş günleri de koyu kırmızı göster</span>
        </label>
      </section>

      <div className="calendar-main-grid">
        {/* Monthly Calendar Grid */}
        <section className="card calendar-card">
          <div className="calendar-header">
            <div className="calendar-month-nav">
              <button type="button" className="icon-btn" onClick={prevMonth} aria-label="Önceki ay">
                <ChevronLeft size={18} />
              </button>
              <h3>
                {TURKISH_MONTHS[viewMonth]} {viewYear}
              </h3>
              <button type="button" className="icon-btn" onClick={nextMonth} aria-label="Sonraki ay">
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="calendar-header-right">
              <span className="muted-sm">
                Ay toplamı: <strong>{formatDurationHM(monthTotalSec)}</strong>
              </span>
              <button type="button" className="btn-outline btn-sm" onClick={goToday}>
                Bugün
              </button>
            </div>
          </div>

          <div className="weekday-row">
            {TURKISH_WEEKDAYS_SHORT.map((wd) => (
              <div key={wd} className="weekday-label">
                {wd}
              </div>
            ))}
          </div>

          <div className="days-grid">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateKey || !cell.day) {
                return <div key={`empty-${idx}`} className="day-cell-empty" />;
              }

              const studiedSec = totalsByDate[cell.dateKey] || 0;
              const isFuture = cell.dateKey > todayKey;
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === selectedDate;

              const shouldShowUnlogged =
                studiedSec === 0 &&
                !isToday &&
                !(settings.showEmptyPastDaysRed && cell.dateKey >= firstTrackedDate);

              const styleObj = getGoalGradientStyle(studiedSec, settings.dailyGoalMin, {
                isFuture,
                isUnloggedEmpty: shouldShowUnlogged,
              });

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  className={`day-cell ${isToday ? 'today' : ''} ${
                    isSelected ? 'selected' : ''
                  }`}
                  style={{
                    backgroundColor: styleObj.background,
                    color: styleObj.textColor,
                    borderColor: isSelected ? '#38bdf8' : styleObj.borderColor,
                  }}
                  onClick={() => setSelectedDate(cell.dateKey!)}
                >
                  <span className="day-num">{cell.day}</span>
                  <span
                    className="day-hours tabular-nums"
                    style={{ color: styleObj.subTextColor }}
                  >
                    {studiedSec > 0 ? formatDurationCompact(studiedSec) : isFuture ? '' : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Selected Day Details & Manual Log Panel */}
        <section className="card day-detail-card">
          <div className="section-title-row">
            <div>
              <h3>{selectedDate}</h3>
              <span className="muted-sm">
                Toplam: <strong>{formatDurationHM(selectedDayTotalSec)}</strong> /{' '}
                {formatDurationHM(settings.dailyGoalMin * 60)} (
                {Math.round(
                  (selectedDayTotalSec / Math.max(60, settings.dailyGoalMin * 60)) * 100
                )}
                %)
              </span>
            </div>
          </div>

          {selectedDaySessions.length === 0 ? (
            <div className="empty-state-box">
              Bu gün için kayıtlı çalışma yok. Aşağıdan manuel ekleyebilirsin.
            </div>
          ) : (
            <div className="session-list">
              {selectedDaySessions.map((ses) => {
                const sub = SUBJECT_MAP[ses.subjectId];
                const isEditing = editingId === ses.id;

                if (isEditing) {
                  return (
                    <div key={ses.id} className="session-edit-box">
                      <select
                        value={editSubject}
                        onChange={(e) => setEditSubject(e.target.value as TusSubjectId)}
                      >
                        {TUS_SUBJECTS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                      <div className="manual-time-row">
                        <label className="num-field">
                          <span>Saat</span>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={editHours}
                            onChange={(e) => setEditHours(e.target.value)}
                          />
                        </label>
                        <label className="num-field">
                          <span>Dakika</span>
                          <input
                            type="number"
                            min={0}
                            max={59}
                            value={editMins}
                            onChange={(e) => setEditMins(e.target.value)}
                          />
                        </label>
                        <label className="num-field">
                          <span>Soru</span>
                          <input
                            type="number"
                            min={0}
                            max={2000}
                            value={editQuestions}
                            onChange={(e) => setEditQuestions(e.target.value)}
                          />
                        </label>
                      </div>
                      <input
                        type="text"
                        placeholder="Not"
                        value={editNote}
                        onChange={(e) => setEditNote(e.target.value)}
                      />
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          onClick={() => saveEditSession(ses)}
                        >
                          <Check size={14} /> Kaydet
                        </button>
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={() => setEditingId(null)}
                        >
                          <X size={14} /> İptal
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={ses.id} className="session-item">
                    <div className="session-left">
                      <span
                        className="dot"
                        style={{ backgroundColor: sub?.color || '#71717a' }}
                      />
                      <div>
                        <div className="session-title">
                          <strong>{sub?.shortName || ses.subjectId}</strong>
                          <span className="session-dur tabular-nums">
                            {formatDurationHM(ses.durationSec)}
                          </span>
                        </div>
                        <div className="muted-sm">
                          {ses.mode === 'pomodoro'
                            ? 'Etüt'
                            : ses.mode === 'exam_sim'
                            ? 'TUS Simülasyonu'
                            : ses.mode === 'manual'
                            ? 'Manuel'
                            : 'Kronometre'}
                          {ses.questionsSolved ? ` · ${ses.questionsSolved} soru` : ''}
                          {ses.note ? ` · ${ses.note}` : ''}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => startEditingSession(ses)}
                        title="Kaydı düzenle"
                      >
                        <Pencil size={13} />
                      </button>
                      <a
                        href={buildSessionGoogleCalendarUrl(ses)}
                        target="_blank"
                        rel="noreferrer"
                        className="icon-btn"
                        title="Google Takvim'e ekle"
                      >
                        <CalendarPlus size={14} />
                      </a>
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => onDeleteSession(ses.id)}
                        title="Kaydı sil"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Manual Entry Form */}
          <form className="manual-form" onSubmit={handleAddManual}>
            <div className="manual-form-title">
              <Plus size={15} />
              <span>Bu Güne Manuel Kayıt Ekle</span>
            </div>

            <select
              value={manualSubject}
              onChange={(e) => setManualSubject(e.target.value as TusSubjectId)}
            >
              {TUS_SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <div className="manual-time-row">
              <label className="num-field">
                <span>Saat</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={manualHours}
                  onChange={(e) => setManualHours(e.target.value)}
                />
              </label>
              <label className="num-field">
                <span>Dakika</span>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={manualMins}
                  onChange={(e) => setManualMins(e.target.value)}
                />
              </label>
              <label className="num-field">
                <span>Soru (ops.)</span>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  placeholder="0"
                  value={manualQuestions}
                  onChange={(e) => setManualQuestions(e.target.value)}
                />
              </label>
            </div>

            <input
              type="text"
              placeholder="Konu veya kısa not (isteğe bağlı)"
              value={manualNote}
              onChange={(e) => setManualNote(e.target.value)}
            />

            <button type="submit" className="btn-primary">
              <Plus size={16} />
              <span>Kaydı Ekle</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
};
