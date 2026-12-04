// Sound, with no files: short WebAudio bleeps for the moments that should land —
// a scan completing, a discovery, a hit, a harvest, a warp. Created lazily on the
// first user gesture, so a browser never complains about autoplay.
export function createSound() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context) {
      if (context.state === 'suspended') void context.resume();
      return context;
    }
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      return null;
    }
    return context;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (muted) return;
    const ctx = ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    setMuted(value) {
      muted = value;
    },
    isMuted() {
      return muted;
    },
    click() {
      tone(660, 0.06, 'sine', 0.08);
    },
    scan() {
      tone(520, 0.12, 'sine', 0.1, 780);
    },
    discover() {
      tone(523, 0.14, 'triangle', 0.12);
      setTimeout(() => tone(784, 0.2, 'triangle', 0.12), 90);
    },
    harvest() {
      tone(880, 0.08, 'square', 0.05, 660);
    },
    hit() {
      tone(140, 0.18, 'sawtooth', 0.14, 70);
    },
    warp() {
      tone(220, 0.5, 'sine', 0.12, 1320);
    },
    dock() {
      tone(392, 0.1, 'sine', 0.1);
      setTimeout(() => tone(523, 0.14, 'sine', 0.1), 100);
    },
    flare() {
      tone(196, 0.4, 'sawtooth', 0.07, 98);
    },
  };
}
