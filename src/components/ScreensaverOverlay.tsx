import React, { useEffect, useState } from 'react';
import { Minimize2, Pause, Play, Sun } from 'lucide-react';
import { SUBJECT_MAP } from '../data/tusSubjects';
import { ScheduleBlock, TimerMode, TusSubjectId } from '../types';
import { formatClockHMS, getTusCountdown } from '../utils/dateAndStats';
import { setScreensaverSystemBars } from '../utils/soundAndWakeLock';

interface ScreensaverOverlayProps {
  visible: boolean;
  displaySec: number;
  progressRatio: number;
  isRunning: boolean;
  mode: TimerMode;
  subjectId: TusSubjectId;
  currentBlock: ScheduleBlock | null;
  totalBlocks: number;
  examSimLabel: string;
  tusExamDate: string;
  dimLevel: number;
  onChangeDimLevel: (level: number) => void;
  onToggleRunning: () => void;
  onExit: () => void;
}

export const ScreensaverOverlay: React.FC<ScreensaverOverlayProps> = React.memo(
  ({
    visible,
    displaySec,
    progressRatio,
    isRunning,
    mode,
    subjectId,
    currentBlock,
    examSimLabel,
    tusExamDate,
    dimLevel,
    onChangeDimLevel,
    onToggleRunning,
    onExit,
  }) => {
    const [showControls, setShowControls] = useState(false);
    // Subtle anti-OLED-burn-in pixel shift updated only once per minute (zero battery impact)
    const [shift, setShift] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

    useEffect(() => {
      if (!visible) return;
      void setScreensaverSystemBars(true);

      const shiftTimer = window.setInterval(() => {
        const offsets = [
          { x: 0, y: 0 },
          { x: 4, y: -3 },
          { x: -4, y: 3 },
          { x: 3, y: 4 },
          { x: -3, y: -4 },
        ];
        const next = offsets[Math.floor(Date.now() / 60000) % offsets.length];
        setShift(next);
      }, 60000);

      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') onExit();
        if (e.key === ' ') {
          e.preventDefault();
          onToggleRunning();
        }
      };
      window.addEventListener('keydown', onKey);

      return () => {
        window.clearInterval(shiftTimer);
        window.removeEventListener('keydown', onKey);
        void setScreensaverSystemBars(false);
      };
    }, [visible, onExit, onToggleRunning]);

    useEffect(() => {
      if (!showControls) return;
      const t = window.setTimeout(() => setShowControls(false), 4000);
      return () => window.clearTimeout(t);
    }, [showControls]);

    if (!visible) return null;

    const subject = SUBJECT_MAP[subjectId];
    const isBreak = mode === 'pomodoro' && currentBlock?.type === 'break';
    const countdown = getTusCountdown(tusExamDate);

    const subtitle =
      mode === 'pomodoro' && currentBlock
        ? `${subject.shortName} · ${currentBlock.label}`
        : mode === 'exam_sim'
        ? `${examSimLabel} · Sınav Simülasyonu`
        : `${subject.shortName} · Serbest Kronometre`;

    return (
      <div
        className="screensaver-overlay"
        onClick={() => setShowControls((v) => !v)}
        role="dialog"
        aria-label="Odak ve Screensaver Modu"
      >
        <div
          className="screensaver-content"
          style={{
            opacity: dimLevel,
            transform: `translate(${shift.x}px, ${shift.y}px)`,
          }}
        >
          <div className="screensaver-top-meta">
            <span
              className="screensaver-dot"
              style={{ backgroundColor: isBreak ? '#38bdf8' : subject.color }}
            />
            <span>{subtitle}</span>
            {!countdown.isPast && (
              <span className="screensaver-tus-badge">TUS: {countdown.days} gün</span>
            )}
          </div>

          <div
            className={`screensaver-clock tabular-nums ${
              isBreak ? 'screensaver-clock-break' : ''
            } ${!isRunning ? 'screensaver-clock-paused' : ''}`}
          >
            {formatClockHMS(displaySec)}
          </div>

          {!isRunning && <div className="screensaver-paused-tag">DURAKLATILDI</div>}

          {mode !== 'stopwatch' && (
            <div className="screensaver-progress-track">
              <div
                className="screensaver-progress-fill"
                style={{
                  width: `${Math.round(progressRatio * 100)}%`,
                  backgroundColor: isBreak ? '#38bdf8' : '#22c55e',
                }}
              />
            </div>
          )}
        </div>

        {/* Undisruptive auto-hiding controls on tap */}
        <div
          className={`screensaver-controls ${showControls ? 'visible' : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="ss-btn"
            onClick={onToggleRunning}
            title={isRunning ? 'Duraklat' : 'Devam Et'}
          >
            {isRunning ? <Pause size={18} /> : <Play size={18} />}
            <span>{isRunning ? 'Duraklat' : 'Başlat'}</span>
          </button>

          <label className="ss-dim-control" title="OLED Parlaklık">
            <Sun size={15} />
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.05}
              value={dimLevel}
              onChange={(e) => onChangeDimLevel(Number(e.target.value))}
            />
          </label>

          <button type="button" className="ss-btn ss-btn-ghost" onClick={onExit}>
            <Minimize2 size={18} />
            <span>Çıkış</span>
          </button>
        </div>
      </div>
    );
  }
);
