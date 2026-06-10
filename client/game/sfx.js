// Synthesized sound effects via WebAudio — no audio assets needed.

let ctx = null;

function audioContext() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ freq, endFreq, type = 'square', duration = 0.15, volume = 0.15 }) {
  const audio = audioContext();
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audio.currentTime);
  osc.frequency.exponentialRampToValueAtTime(endFreq ?? freq, audio.currentTime + duration);
  gain.gain.setValueAtTime(volume, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duration);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + duration);
}

function noiseBurst({ duration = 0.3, volume = 0.25, filterFreq = 900 }) {
  const audio = audioContext();
  const length = audio.sampleRate * duration;
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq;
  const gain = audio.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
}

export const sfx = {
  unlock() { audioContext(); },
  shoot() { tone({ freq: 880, endFreq: 220, type: 'sawtooth', duration: 0.12, volume: 0.1 }); },
  shootHeavy() { tone({ freq: 320, endFreq: 70, type: 'sawtooth', duration: 0.3, volume: 0.16 }); },
  dash() { noiseBurst({ duration: 0.18, volume: 0.08, filterFreq: 2400 }); },
  hit() { tone({ freq: 200, endFreq: 90, type: 'square', duration: 0.12, volume: 0.16 }); noiseBurst({ duration: 0.1, volume: 0.1 }); },
  melee() { tone({ freq: 1400, endFreq: 300, type: 'sawtooth', duration: 0.2, volume: 0.14 }); },
  explosion() { noiseBurst({ duration: 0.7, volume: 0.3, filterFreq: 500 }); tone({ freq: 110, endFreq: 35, type: 'triangle', duration: 0.6, volume: 0.2 }); },
  roundStart() { tone({ freq: 440, type: 'square', duration: 0.1, volume: 0.1 }); setTimeout(() => tone({ freq: 880, type: 'square', duration: 0.25, volume: 0.12 }), 140); },
  buy() { tone({ freq: 660, endFreq: 990, type: 'triangle', duration: 0.18, volume: 0.12 }); },
  click() { tone({ freq: 520, type: 'triangle', duration: 0.05, volume: 0.07 }); },
  error() { tone({ freq: 180, endFreq: 140, type: 'square', duration: 0.2, volume: 0.1 }); },
};
