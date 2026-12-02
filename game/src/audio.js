// audio.js — synthesized sound for Ember Circuit (WebAudio, no files).
// Engine hum follows speed, the handbrake/drift hisses, walls thud, the
// start lights beep, and the finish plays a short fanfare. Everything is
// built from oscillators and filtered noise; M toggles mute.

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidGain = null;
    this.skidSrc = null;
    this.muted = false;
    this.ready = false;
  }

  // Must be called from a user gesture (click / key) the first time.
  ensure() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);

      // Engine: two detuned saws through a lowpass.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 55;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 110;
      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = 0.4;
      this.engineOsc1.connect(filter);
      this.engineOsc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Skid: looped noise through a bandpass.
      const len = this.ctx.sampleRate * 1;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = buf;
      this.skidSrc.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 1.2;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(bp);
      bp.connect(this.skidGain);
      this.skidGain.connect(this.master);
      this.skidSrc.start();

      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  // Called every frame while racing.
  update(speedRatio, throttle, drifting, racing) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const engineLevel = racing ? 0.05 + throttle * 0.075 + speedRatio * 0.05 : 0;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.08);
    const freq = 52 + speedRatio * 175 + Math.sin(t * 31) * 2.5;
    this.engineOsc1.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 2.02, t, 0.06);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.11 : 0, t, 0.05);
  }

  beep(freq = 440, dur = 0.12, type = 'sine', vol = 0.22) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  countdownBeep(lightIndex) {
    this.beep(lightIndex === 3 ? 880 : 440, lightIndex === 3 ? 0.28 : 0.12);
  }

  thud() {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 0.18;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;
    const g = this.ctx.createGain();
    g.gain.value = 0.5;
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  fanfare() {
    if (!this.ready) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.22, 'triangle', 0.25), i * 130);
    });
  }
}
