// Synthesised sound for Sunset Ridge Grand Prix: no audio files, every sound
// is built with WebAudio oscillators and filtered noise, so the game ships no
// samples and loads nothing. The engine hum follows the car's speed, the tyres
// hiss when the car slides, and the countdown, nitro and finish each get a
// short cue. Sound starts only after the player's first key or click, as
// browsers require, and M mutes everything.

export class SoundEngine {
  constructor() {
    this.context = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.skidGain = null;
    this.skidSource = null;
    this.lastBeepAt = 0;
  }

  /** Create the context and the always-on engine and skid voices. Call from a user gesture. */
  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const context = new AudioContext();
    this.context = context;

    // Engine: two detuned saws through a low-pass, pitched by speed.
    this.engineOsc = context.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const secondOsc = context.createOscillator();
    secondOsc.type = 'sawtooth';
    secondOsc.frequency.value = 55 * 1.007;
    this.engineFilter = context.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = context.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter);
    secondOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(context.destination);
    this.engineOsc.start();
    secondOsc.start();
    this.engineSecond = secondOsc;

    // Skid: looped white noise through a band-pass, silent until sliding.
    const noiseLength = context.sampleRate;
    const buffer = context.createBuffer(1, noiseLength, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLength; i += 1) data[i] = Math.random() * 2 - 1;
    this.skidSource = context.createBufferSource();
    this.skidSource.buffer = buffer;
    this.skidSource.loop = true;
    const skidFilter = context.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 900;
    skidFilter.Q.value = 0.8;
    this.skidGain = context.createGain();
    this.skidGain.gain.value = 0;
    this.skidSource.connect(skidFilter);
    skidFilter.connect(this.skidGain);
    this.skidGain.connect(context.destination);
    this.skidSource.start();
  }

  /** Call every frame while racing: speedRatio 0..1, sliding true off-road or drifting. */
  update(speedRatio, sliding, nitro) {
    if (!this.context || this.muted) return;
    const now = this.context.currentTime;
    const rpm = 52 + speedRatio * 165 + (nitro ? 28 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, now, 0.06);
    this.engineSecond.frequency.setTargetAtTime(rpm * 1.007, now, 0.06);
    this.engineFilter.frequency.setTargetAtTime(380 + speedRatio * 1500, now, 0.1);
    this.engineGain.gain.setTargetAtTime(0.045 + speedRatio * 0.05, now, 0.1);
    this.skidGain.gain.setTargetAtTime(sliding ? 0.06 : 0, now, 0.08);
  }

  /** Silence the engine and skid voices (title screen, pause, finish). */
  idle() {
    if (!this.context) return;
    const now = this.context.currentTime;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, now, 0.08);
    if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, now, 0.08);
  }

  /** One short beep: the countdown ticks and the green-light go. */
  beep(frequency, seconds = 0.16, volume = 0.14) {
    if (!this.context || this.muted) return;
    const context = this.context;
    const osc = context.createOscillator();
    osc.type = 'square';
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + seconds);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start();
    osc.stop(context.currentTime + seconds + 0.02);
  }

  /** A rising whoosh for the nitro kick. */
  nitroWhoosh() {
    if (!this.context || this.muted) return;
    const context = this.context;
    const length = context.sampleRate * 0.5;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(500, context.currentTime);
    filter.frequency.exponentialRampToValueAtTime(3200, context.currentTime + 0.45);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.16, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.5);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start();
  }

  /** A small two-note fanfare for crossing the line. */
  fanfare() {
    if (!this.context || this.muted) return;
    this.beep(523, 0.18, 0.12);
    window.setTimeout(() => this.beep(784, 0.3, 0.12), 170);
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted) this.idle();
  }
}
