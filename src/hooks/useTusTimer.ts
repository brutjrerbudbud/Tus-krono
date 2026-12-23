import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  LiveTimerSyncState,
  ScheduleBlock,
  ScheduleConfig,
  StudySession,
  TimerMode,
  TusSubjectId,
} from '../types';
import { buildScheduleBlocks, toLocalDateKey } from '../utils/dateAndStats';
import { generateId } from '../utils/storage';
import {
  playTransitionChime,
  setScreenKeepAwake,
  triggerHapticFeedback,
} from '../utils/soundAndWakeLock';

export interface CompletedSessionDraft {
  sessionId: string;
  subjectId: TusSubjectId;
  durationSec: number;
  mode: TimerMode;
}

interface UseTusTimerProps {
  schedule: ScheduleConfig;
  subjectId: TusSubjectId;
  onSaveSession: (session: StudySession) => void;
  syncedLiveTimer?: LiveTimerSyncState;
  onLiveTimerChange?: (snapshot: LiveTimerSyncState) => void;
}

export function useTusTimer({
  schedule,
  subjectId,
  onSaveSession,
  syncedLiveTimer,
  onLiveTimerChange,
}: UseTusTimerProps) {
  const [mode, setMode] = useState<TimerMode>('pomodoro');
  const [examSimMin, setExamSimMin] = useState<number>(135);
  const [examSimLabel, setExamSimLabel] = useState<string>('TUS Temel Bilimler');

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [isActive, setIsActive] = useState<boolean>(false); // true once started until reset/finished
  const [currentBlockIndex, setCurrentBlockIndex] = useState<number>(0);
  const [waitingForNext, setWaitingForNext] = useState<boolean>(false);

  // Battery-efficient timestamp tracking: only 1Hz display tick while running
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const segmentStartMsRef = useRef<number | null>(null);
  const sessionStartEpochRef = useRef<number | null>(null);
  const lastTimerUpdateMsRef = useRef<number>(0);

  const [lastCompleted, setLastCompleted] = useState<CompletedSessionDraft | null>(null);

  // Freeze blocks once a pomodoro sequence starts so mid-session edits don't corrupt queue
  const liveBlocks = useMemo(() => buildScheduleBlocks(schedule), [schedule]);
  const [activeBlocks, setActiveBlocks] = useState<ScheduleBlock[]>(liveBlocks);

  const emitLiveTimer = useCallback(
    (overrides?: Partial<LiveTimerSyncState>) => {
      if (!onLiveTimerChange) return;
      const now = Date.now();
      lastTimerUpdateMsRef.current = now;
      onLiveTimerChange({
        mode: overrides?.mode ?? mode,
        subjectId: overrides?.subjectId ?? subjectId,
        examSimMin: overrides?.examSimMin ?? examSimMin,
        examSimLabel: overrides?.examSimLabel ?? examSimLabel,
        isActive: overrides?.isActive ?? isActive,
        isRunning: overrides?.isRunning ?? isRunning,
        waitingForNext: overrides?.waitingForNext ?? waitingForNext,
        currentBlockIndex: overrides?.currentBlockIndex ?? currentBlockIndex,
        accumulatedMs: overrides?.accumulatedMs ?? accumulatedMsRef.current,
        segmentStartMs:
          overrides && 'segmentStartMs' in overrides
            ? overrides.segmentStartMs ?? null
            : segmentStartMsRef.current,
        sessionStartEpoch:
          overrides && 'sessionStartEpoch' in overrides
            ? overrides.sessionStartEpoch ?? null
            : sessionStartEpochRef.current,
        activeBlocks: overrides?.activeBlocks ?? activeBlocks,
        updatedAt: now,
      });
    },
    [
      onLiveTimerChange,
      mode,
      subjectId,
      examSimMin,
      examSimLabel,
      isActive,
      isRunning,
      waitingForNext,
      currentBlockIndex,
      activeBlocks,
    ]
  );

  // Hydrate timer state when a strictly newer liveTimer arrives from peer sync (PC <-> Android)
  useEffect(() => {
    if (!syncedLiveTimer || syncedLiveTimer.updatedAt <= lastTimerUpdateMsRef.current) return;
    lastTimerUpdateMsRef.current = syncedLiveTimer.updatedAt;

    setMode(syncedLiveTimer.mode);
    setExamSimMin(syncedLiveTimer.examSimMin);
    setExamSimLabel(syncedLiveTimer.examSimLabel);
    setIsActive(syncedLiveTimer.isActive);
    setIsRunning(syncedLiveTimer.isRunning);
    setWaitingForNext(syncedLiveTimer.waitingForNext);
    setCurrentBlockIndex(syncedLiveTimer.currentBlockIndex);
    if (Array.isArray(syncedLiveTimer.activeBlocks) && syncedLiveTimer.activeBlocks.length > 0) {
      setActiveBlocks(syncedLiveTimer.activeBlocks);
    }
    accumulatedMsRef.current = syncedLiveTimer.accumulatedMs || 0;
    segmentStartMsRef.current = syncedLiveTimer.segmentStartMs ?? null;
    sessionStartEpochRef.current = syncedLiveTimer.sessionStartEpoch ?? null;

    const currentMs =
      syncedLiveTimer.isRunning && syncedLiveTimer.segmentStartMs !== null
        ? syncedLiveTimer.accumulatedMs + Math.max(0, Date.now() - syncedLiveTimer.segmentStartMs)
        : syncedLiveTimer.accumulatedMs || 0;
    setElapsedSec(Math.floor(currentMs / 1000));
  }, [syncedLiveTimer]);

  const blocks = isActive && mode === 'pomodoro' ? activeBlocks : liveBlocks;
  const currentBlock: ScheduleBlock | null =
    mode === 'pomodoro' ? blocks[currentBlockIndex] || blocks[0] || null : null;

  const targetSec = useMemo(() => {
    if (mode === 'pomodoro') return currentBlock ? currentBlock.durationSec : schedule.studyMin * 60;
    if (mode === 'exam_sim') return Math.max(1, examSimMin) * 60;
    return 0; // stopwatch counts up
  }, [mode, currentBlock, schedule.studyMin, examSimMin]);

  const displaySec = useMemo(() => {
    if (mode === 'stopwatch') return elapsedSec;
    return Math.max(0, targetSec - elapsedSec);
  }, [mode, targetSec, elapsedSec]);

  const progressRatio = useMemo(() => {
    if (mode === 'stopwatch' || targetSec <= 0) return 0;
    return Math.min(1, Math.max(0, elapsedSec / targetSec));
  }, [mode, targetSec, elapsedSec]);

  const getCurrentElapsedMs = useCallback(() => {
    if (segmentStartMsRef.current !== null) {
      return accumulatedMsRef.current + (Date.now() - segmentStartMsRef.current);
    }
    return accumulatedMsRef.current;
  }, []);

  const commitStudyDuration = useCallback(
    (durationSec: number, commitMode: TimerMode, openDraft: boolean) => {
      if (durationSec < 15) return; // Ignore accidental <15s taps
      const now = Date.now();
      const startTime = sessionStartEpochRef.current || now - durationSec * 1000;
      const id = generateId('ses');
      const session: StudySession = {
        id,
        date: toLocalDateKey(new Date(now)),
        startTime,
        endTime: now,
        durationSec: Math.round(durationSec),
        subjectId,
        mode: commitMode,
        note: commitMode === 'exam_sim' ? examSimLabel : undefined,
        updatedAt: now,
      };
      onSaveSession(session);
      if (openDraft) {
        setLastCompleted({
          sessionId: id,
          subjectId,
          durationSec: Math.round(durationSec),
          mode: commitMode,
        });
      }
    },
    [subjectId, examSimLabel, onSaveSession]
  );

  const handlePhaseComplete = useCallback(() => {
    const completedElapsed = Math.round(getCurrentElapsedMs() / 1000);

    if (mode === 'exam_sim') {
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = null;
      setIsRunning(false);
      setIsActive(false);
      setElapsedSec(0);
      commitStudyDuration(Math.max(completedElapsed, targetSec), 'exam_sim', true);
      if (schedule.soundEnabled) playTransitionChime('all_done', schedule.soundTheme);
      if (schedule.vibrateEnabled) void triggerHapticFeedback();
      return;
    }

    if (mode === 'pomodoro' && currentBlock) {
      const wasStudy = currentBlock.type === 'study';
      if (wasStudy) {
        commitStudyDuration(
          Math.max(completedElapsed, currentBlock.durationSec),
          'pomodoro',
          currentBlockIndex + 1 >= blocks.length
        );
      }

      const nextIndex = currentBlockIndex + 1;
      accumulatedMsRef.current = 0;
      setElapsedSec(0);

      if (nextIndex >= blocks.length) {
        // Entire sequence finished!
        segmentStartMsRef.current = null;
        setIsRunning(false);
        setIsActive(false);
        setCurrentBlockIndex(0);
        setWaitingForNext(false);
        if (schedule.soundEnabled) playTransitionChime('all_done', schedule.soundTheme);
        if (schedule.vibrateEnabled) void triggerHapticFeedback();
        return;
      }

      setCurrentBlockIndex(nextIndex);
      if (schedule.soundEnabled) {
        playTransitionChime(wasStudy ? 'study_done' : 'break_done', schedule.soundTheme);
      }
      if (schedule.vibrateEnabled) void triggerHapticFeedback();

      if (schedule.autoAdvance) {
        const now = Date.now();
        segmentStartMsRef.current = now;
        sessionStartEpochRef.current = now;
        setWaitingForNext(false);
        setIsRunning(true);
      } else {
        segmentStartMsRef.current = null;
        setIsRunning(false);
        setWaitingForNext(true);
      }
    }
  }, [
    mode,
    currentBlock,
    currentBlockIndex,
    blocks.length,
    targetSec,
    schedule.autoAdvance,
    schedule.soundEnabled,
    schedule.soundTheme,
    schedule.vibrateEnabled,
    subjectId,
    getCurrentElapsedMs,
    commitStudyDuration,
  ]);

  // Keep screen awake ONLY when timer is running
  useEffect(() => {
    void setScreenKeepAwake(isRunning);
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && isRunning) {
        void setScreenKeepAwake(true);
        const ms = getCurrentElapsedMs();
        const sec = Math.floor(ms / 1000);
        setElapsedSec(sec);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isRunning, getCurrentElapsedMs]);

  // Clean release on unmount
  useEffect(() => {
    return () => {
      void setScreenKeepAwake(false);
    };
  }, []);

  // Ultra-low-power 1Hz aligned tick (runs ONLY while isRunning is true)
  useEffect(() => {
    if (!isRunning) return;

    const tick = () => {
      const ms = getCurrentElapsedMs();
      const sec = Math.floor(ms / 1000);
      if (mode !== 'stopwatch' && targetSec > 0 && sec >= targetSec) {
        handlePhaseComplete();
        return;
      }
      setElapsedSec(sec);
    };

    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [isRunning, mode, targetSec, getCurrentElapsedMs, handlePhaseComplete]);

  const startOrResume = useCallback(() => {
    const now = Date.now();
    let nextBlocks = activeBlocks;
    let nextBlockIndex = currentBlockIndex;
    let nextSessionEpoch = sessionStartEpochRef.current;

    if (!isActive) {
      if (mode === 'pomodoro') {
        nextBlocks = buildScheduleBlocks(schedule);
        setActiveBlocks(nextBlocks);
        nextBlockIndex = 0;
        setCurrentBlockIndex(0);
      }
      accumulatedMsRef.current = 0;
      setElapsedSec(0);
      nextSessionEpoch = now;
      sessionStartEpochRef.current = now;
      setIsActive(true);
    } else if (waitingForNext) {
      nextSessionEpoch = now;
      sessionStartEpochRef.current = now;
      setWaitingForNext(false);
    }
    segmentStartMsRef.current = now;
    setIsRunning(true);
    emitLiveTimer({
      isActive: true,
      isRunning: true,
      waitingForNext: false,
      currentBlockIndex: nextBlockIndex,
      accumulatedMs: accumulatedMsRef.current,
      segmentStartMs: now,
      sessionStartEpoch: nextSessionEpoch,
      activeBlocks: nextBlocks,
    });
  }, [isActive, mode, schedule, waitingForNext, activeBlocks, currentBlockIndex, emitLiveTimer]);

  const pause = useCallback(() => {
    if (!isRunning) return;
    accumulatedMsRef.current = getCurrentElapsedMs();
    segmentStartMsRef.current = null;
    setElapsedSec(Math.floor(accumulatedMsRef.current / 1000));
    setIsRunning(false);
    emitLiveTimer({
      isRunning: false,
      accumulatedMs: accumulatedMsRef.current,
      segmentStartMs: null,
    });
  }, [isRunning, getCurrentElapsedMs, emitLiveTimer]);

  const toggleRunning = useCallback(() => {
    if (isRunning) pause();
    else startOrResume();
  }, [isRunning, pause, startOrResume]);

  const finishAndSave = useCallback(() => {
    const elapsed = Math.floor(getCurrentElapsedMs() / 1000);
    const shouldSaveStudy =
      mode === 'stopwatch' ||
      mode === 'exam_sim' ||
      (mode === 'pomodoro' && currentBlock?.type === 'study');

    if (shouldSaveStudy && elapsed >= 15) {
      commitStudyDuration(elapsed, mode, true);
    }

    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = null;
    sessionStartEpochRef.current = null;
    setIsRunning(false);
    setIsActive(false);
    setWaitingForNext(false);
    setCurrentBlockIndex(0);
    setElapsedSec(0);
    emitLiveTimer({
      isActive: false,
      isRunning: false,
      waitingForNext: false,
      currentBlockIndex: 0,
      accumulatedMs: 0,
      segmentStartMs: null,
      sessionStartEpoch: null,
    });
  }, [mode, currentBlock, getCurrentElapsedMs, commitStudyDuration, emitLiveTimer]);

  const resetWithoutSaving = useCallback(() => {
    accumulatedMsRef.current = 0;
    segmentStartMsRef.current = null;
    sessionStartEpochRef.current = null;
    setIsRunning(false);
    setIsActive(false);
    setWaitingForNext(false);
    setCurrentBlockIndex(0);
    setElapsedSec(0);
    emitLiveTimer({
      isActive: false,
      isRunning: false,
      waitingForNext: false,
      currentBlockIndex: 0,
      accumulatedMs: 0,
      segmentStartMs: null,
      sessionStartEpoch: null,
    });
  }, [emitLiveTimer]);

  const skipCurrentBlock = useCallback(() => {
    if (mode !== 'pomodoro' || !isActive) return;
    const elapsed = Math.floor(getCurrentElapsedMs() / 1000);
    if (currentBlock?.type === 'study' && elapsed >= 60) {
      commitStudyDuration(elapsed, 'pomodoro', false);
    }
    const nextIdx = currentBlockIndex + 1;
    accumulatedMsRef.current = 0;
    setElapsedSec(0);
    if (nextIdx >= blocks.length) {
      segmentStartMsRef.current = null;
      setIsRunning(false);
      setIsActive(false);
      setCurrentBlockIndex(0);
      setWaitingForNext(false);
      emitLiveTimer({
        isActive: false,
        isRunning: false,
        waitingForNext: false,
        currentBlockIndex: 0,
        accumulatedMs: 0,
        segmentStartMs: null,
        sessionStartEpoch: null,
      });
    } else {
      setCurrentBlockIndex(nextIdx);
      const now = Date.now();
      sessionStartEpochRef.current = now;
      segmentStartMsRef.current = isRunning ? now : null;
      setWaitingForNext(false);
      emitLiveTimer({
        currentBlockIndex: nextIdx,
        waitingForNext: false,
        accumulatedMs: 0,
        segmentStartMs: isRunning ? now : null,
        sessionStartEpoch: now,
      });
    }
  }, [
    mode,
    isActive,
    currentBlock,
    currentBlockIndex,
    blocks.length,
    isRunning,
    getCurrentElapsedMs,
    commitStudyDuration,
    emitLiveTimer,
  ]);

  const switchMode = useCallback(
    (nextMode: TimerMode) => {
      if (isActive) return;
      setMode(nextMode);
      setElapsedSec(0);
      setCurrentBlockIndex(0);
      setWaitingForNext(false);
      emitLiveTimer({ mode: nextMode, isActive: false, isRunning: false, accumulatedMs: 0 });
    },
    [isActive, emitLiveTimer]
  );

  const dismissCompletedDraft = useCallback(() => {
    setLastCompleted(null);
  }, []);

  return {
    mode,
    switchMode,
    examSimMin,
    setExamSimMin,
    examSimLabel,
    setExamSimLabel,
    isRunning,
    isActive,
    waitingForNext,
    elapsedSec,
    displaySec,
    targetSec,
    progressRatio,
    blocks,
    currentBlock,
    currentBlockIndex,
    lastCompleted,
    dismissCompletedDraft,
    startOrResume,
    pause,
    toggleRunning,
    finishAndSave,
    resetWithoutSaving,
    skipCurrentBlock,
  };
}
