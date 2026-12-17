import type { DonationEvent, DonationEventType, IntensityLevel, PublicAppSettings } from '../types/donation.ts';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function playToneSequence(
  notes: Array<{ freq: number; start: number; duration: number; type: OscillatorType; gain?: number }>,
  volume: number,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.setValueAtTime(Math.max(0.01, Math.min(1, volume)) * 0.45, now);
  master.connect(ctx.destination);

  for (const n of notes) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = n.type;
    osc.frequency.setValueAtTime(n.freq, now + n.start);

    const peak = n.gain ?? 0.6;
    g.gain.setValueAtTime(0.0001, now + n.start);
    g.gain.exponentialRampToValueAtTime(peak, now + n.start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);

    osc.connect(g);
    g.connect(master);
    osc.start(now + n.start);
    osc.stop(now + n.start + n.duration + 0.02);
  }
}

export function playSynthCelebrationSound(
  eventType: DonationEventType,
  intensity: IntensityLevel,
  volume: number,
): void {
  if (eventType === 'new_member' || eventType === 'member_milestone') {
    // Royal brass fanfare chord
    playToneSequence(
      [
        { freq: 392, start: 0, duration: 0.16, type: 'triangle' },
        { freq: 493.88, start: 0.12, duration: 0.16, type: 'triangle' },
        { freq: 587.33, start: 0.24, duration: 0.22, type: 'triangle' },
        { freq: 783.99, start: 0.38, duration: 0.55, type: 'sine', gain: 0.8 },
      ],
      volume,
    );
    return;
  }

  if (eventType === 'gift_membership') {
    // Multi-gift sparkling arpeggio
    playToneSequence(
      [
        { freq: 523.25, start: 0, duration: 0.12, type: 'sine' },
        { freq: 659.25, start: 0.09, duration: 0.12, type: 'sine' },
        { freq: 783.99, start: 0.18, duration: 0.14, type: 'sine' },
        { freq: 1046.5, start: 0.27, duration: 0.25, type: 'triangle' },
        { freq: 1318.5, start: 0.39, duration: 0.45, type: 'sine', gain: 0.7 },
      ],
      volume,
    );
    return;
  }

  if (eventType === 'super_sticker') {
    // Playful comic pop
    playToneSequence(
      [
        { freq: 440, start: 0, duration: 0.09, type: 'sine' },
        { freq: 880, start: 0.08, duration: 0.16, type: 'triangle' },
        { freq: 1174.66, start: 0.2, duration: 0.28, type: 'sine' },
      ],
      volume,
    );
    return;
  }

  // Super Chat scaled by intensity
  if (intensity === 'large') {
    playToneSequence(
      [
        // Low ceremonial hit, rising brass-like chord and a bright victory chime.
        { freq: 130.81, start: 0, duration: 0.32, type: 'sawtooth', gain: 0.24 },
        { freq: 261.63, start: 0.02, duration: 0.22, type: 'triangle', gain: 0.38 },
        { freq: 392.0, start: 0.13, duration: 0.2, type: 'triangle', gain: 0.52 },
        { freq: 523.25, start: 0.25, duration: 0.22, type: 'triangle', gain: 0.62 },
        { freq: 659.25, start: 0.37, duration: 0.25, type: 'sine', gain: 0.7 },
        { freq: 783.99, start: 0.49, duration: 0.28, type: 'sine', gain: 0.76 },
        { freq: 1046.5, start: 0.62, duration: 0.72, type: 'sine', gain: 0.86 },
        { freq: 1318.51, start: 0.78, duration: 0.52, type: 'sine', gain: 0.48 },
        { freq: 1567.98, start: 0.94, duration: 0.42, type: 'triangle', gain: 0.28 },
      ],
      volume,
    );
  } else if (intensity === 'medium') {
    playToneSequence(
      [
        { freq: 523.25, start: 0, duration: 0.14, type: 'triangle' },
        { freq: 659.25, start: 0.11, duration: 0.14, type: 'triangle' },
        { freq: 783.99, start: 0.22, duration: 0.38, type: 'sine', gain: 0.75 },
      ],
      volume,
    );
  } else {
    playToneSequence(
      [
        { freq: 659.25, start: 0, duration: 0.12, type: 'sine' },
        { freq: 987.77, start: 0.1, duration: 0.3, type: 'sine', gain: 0.65 },
      ],
      volume,
    );
  }
}

export function speakDonationAnnouncement(event: DonationEvent, settings: PublicAppSettings): void {
  if (!settings.ttsEnabled || settings.muted || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const isAr = settings.ttsLanguage.startsWith('ar');
    let text = '';
    if (event.eventType === 'super_chat' || event.eventType === 'super_sticker') {
      text = isAr
        ? `شكراً يا ${event.supporterName} على الدعم بمبلغ ${event.amountDisplay}. ${event.message || ''}`
        : `Thank you ${event.supporterName} for ${event.amountDisplay}. ${event.message || ''}`;
    } else if (event.eventType === 'gift_membership') {
      text = isAr
        ? `${event.supporterName} أهدى ${event.giftCount || 1} عضويات للقناة!`
        : `${event.supporterName} gifted ${event.giftCount || 1} channel memberships!`;
    } else {
      text = isAr
        ? `أهلاً بالعضو الجديد ${event.supporterName}!`
        : `Welcome new channel member ${event.supporterName}!`;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = settings.ttsLanguage;
    utterance.volume = Math.max(0, Math.min(1, settings.masterVolume));
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore browser speech synthesis restriction errors
  }
}

export async function playCelebrationAudio(event: DonationEvent, settings: PublicAppSettings): Promise<void> {
  if (!settings.soundEnabled || settings.muted) return;

  const customUrl = settings.customSounds?.[event.eventType];
  if (customUrl) {
    try {
      const audio = new Audio(customUrl);
      audio.volume = Math.max(0, Math.min(1, settings.masterVolume));
      await audio.play();
      setTimeout(() => speakDonationAnnouncement(event, settings), 900);
      return;
    } catch {
      // Fall back to synthesized Web Audio fanfare
    }
  }

  playSynthCelebrationSound(event.eventType, event.intensity, settings.masterVolume);
  setTimeout(() => speakDonationAnnouncement(event, settings), 750);
}
