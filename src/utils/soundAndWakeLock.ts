import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { StatusBar } from '@capacitor/status-bar';

let wakeLockSentinel: WakeLockSentinel | null = null;
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

import { SoundTheme } from '../types';

/**
 * Ultra-lightweight gentle chime synthesized via Web Audio (no asset loading or memory overhead).
 */
export function playTransitionChime(
  type: 'study_done' | 'break_done' | 'all_done',
  theme: SoundTheme = 'chime'
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  if (theme === 'minimal') {
    const pulses = type === 'all_done' ? [0, 0.14, 0.28] : [0, 0.14];
    pulses.forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(type === 'break_done' ? 660 : 880, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.11, now + offset + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.13);
    });
    return;
  }

  if (theme === 'digital') {
    const freqs =
      type === 'all_done'
        ? [880, 880, 1174.66]
        : type === 'study_done'
        ? [987.77, 1318.51]
        : [659.25, 987.77];
    freqs.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.0001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.055, now + i * 0.14 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.11);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.12);
    });
    return;
  }

  const notes =
    type === 'all_done'
      ? [523.25, 659.25, 783.99, 1046.5]
      : type === 'study_done'
      ? [587.33, 880.0]
      : [440.0, 587.33];

  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.16);
    gain.gain.setValueAtTime(0.0001, now + i * 0.16);
    gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.16 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.32);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.16);
    osc.stop(now + i * 0.16 + 0.35);
  });
}

export async function triggerHapticFeedback(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Medium });
      return;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([120, 60, 120]);
    }
  } catch {
    // Ignore on desktop devices without haptics
  }
}

/**
 * Battery-aware screen WakeLock: acquired ONLY while timer is actively running.
 */
export async function setScreenKeepAwake(keepAwake: boolean): Promise<void> {
  try {
    // Electron desktop powerSaveBlocker bridge if available
    const api = (window as unknown as { tusDesktop?: { setKeepAwake?: (v: boolean) => void } })
      .tusDesktop;
    if (api?.setKeepAwake) {
      api.setKeepAwake(keepAwake);
    }

    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      if (keepAwake) {
        if (!wakeLockSentinel) {
          wakeLockSentinel = await navigator.wakeLock.request('screen');
          wakeLockSentinel.addEventListener('release', () => {
            wakeLockSentinel = null;
          });
        }
      } else if (wakeLockSentinel) {
        await wakeLockSentinel.release();
        wakeLockSentinel = null;
      }
    }
  } catch {
    // WakeLock unsupported or denied
  }
}

export async function setScreensaverSystemBars(fullscreen: boolean): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform()) return;
    if (fullscreen) {
      await StatusBar.hide();
    } else {
      await StatusBar.show();
    }
  } catch {
    // Ignore if unavailable
  }
}
