/* Blocky Cars v3.0 — Procedural Web Audio Synthesizer & Continuous Vehicle Soundscape */
(function (global) {
  'use strict';

  function clamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
  }

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.noiseBuf = null;
      this.loopNoiseBuf = null;
      this.muted = false;

      // Rate limiters to prevent audio stacking clipping during rapid fire / cascade breaks
      this._lastRapidAt = 0;
      this._lastFlamerAt = 0;
      this._lastBreakAt = 0;
      this._lastCollisionAt = 0;

      // Continuous vehicle engine/propulsion sound graph (lazily initialized on first active telemetry)
      this._eng = null;
    }

    unlock() {
      if (!this.ctx) {
        const Ctx = global.AudioContext || global.webkitAudioContext;
        if (!Ctx) return;
        try {
          this.ctx = new Ctx();
        } catch (e) {
          return;
        }

        // Master bus with gentle limiter/compressor so stacked explosions & miniguns never clip
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
        this.compressor.knee.setValueAtTime(14, this.ctx.currentTime);
        this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
        this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
        this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.88, this.ctx.currentTime);
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.ctx.destination);

        // One-shot white noise buffer (0.85s)
        const sr = this.ctx.sampleRate;
        const len = Math.floor(sr * 0.85);
        const buf = this.ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;

        // Longer seamless pink-ish noise buffer (2.0s) for continuous jet/rotor ambient sound
        const loopLen = Math.floor(sr * 2.0);
        const lbuf = this.ctx.createBuffer(1, loopLen, sr);
        const ld = lbuf.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < loopLen; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          ld[i] = clamp((b0 + b1 + b2 + w * 0.18) * 1.4, -1, 1);
        }
        // Short crossfade at seam for click-free looping
        const fade = Math.min(512, Math.floor(loopLen * 0.05));
        for (let i = 0; i < fade; i++) {
          const t = i / fade;
          ld[loopLen - fade + i] = ld[loopLen - fade + i] * (1 - t) + ld[i] * t;
        }
        this.loopNoiseBuf = lbuf;
      }

      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.88, now, 0.025);
      }
      if (this.muted) {
        this._silenceEngine(0.03);
      }
    }

    isMuted() {
      return this.muted;
    }

    _ok() {
      return !this.muted && this.ctx && this.ctx.state === 'running' && this.masterGain;
    }

    _tone(f0, f1, dur, type, vol, delay, attack) {
      if (!this._ok() || vol < 0.004) return;
      const dly = delay || 0;
      const atk = attack || 0.005;
      const t = this.ctx.currentTime + dly;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(20, f0), t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + Math.max(0.01, dur));
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }

    _noise(dur, freq0, freq1, q, vol, delay, ftype) {
      if (!this._ok() || !this.noiseBuf || vol < 0.004) return;
      const dly = delay || 0;
      const t = this.ctx.currentTime + dly;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = ftype || 'lowpass';
      flt.frequency.setValueAtTime(Math.max(30, freq0), t);
      if (freq1 && freq1 !== freq0) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(30, freq1), t + Math.max(0.01, dur));
      }
      flt.Q.setValueAtTime(q || 1.0, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(this.masterGain);
      src.start(t);
      src.stop(t + dur + 0.03);
    }

    /* Fire SFX covering all 9 v3.0 weapons + legacy aliases */
    fire(weaponId, gain) {
      const vol = clamp(gain === undefined ? 1 : gain, 0, 1.4);
      if (!this._ok() || vol < 0.03) return;
      const now = performance.now();
      const id = weaponId || 'mg';

      switch (id) {
        case 'tank_turret':
        case 'cannon':
          // Heavy 120mm tank cannon boom + sub punch + metallic breech clank
          this._tone(158, 28, 0.34, 'sawtooth', 0.24 * vol, 0, 0.004);
          this._tone(82, 24, 0.38, 'sine', 0.28 * vol, 0, 0.003);
          this._noise(0.36, 920, 180, 0.9, 0.26 * vol, 0, 'lowpass');
          this._tone(420, 220, 0.055, 'triangle', 0.06 * vol, 0.04);
          break;

        case 'twin_cannon':
          // Staggered dual-barrel heavy cannon salvo
          this._tone(175, 32, 0.28, 'sawtooth', 0.20 * vol, 0, 0.004);
          this._tone(88, 26, 0.30, 'sine', 0.22 * vol, 0, 0.003);
          this._noise(0.28, 1050, 210, 0.85, 0.22 * vol, 0, 'lowpass');
          this._tone(162, 30, 0.29, 'sawtooth', 0.19 * vol, 0.055, 0.004);
          this._noise(0.28, 980, 190, 0.9, 0.20 * vol, 0.055, 'lowpass');
          break;

        case 'mg':
          if (now - this._lastRapidAt < 52 && vol < 0.95) return;
          this._lastRapidAt = now;
          {
            const jitter = 0.94 + Math.random() * 0.12;
            this._tone(580 * jitter, 155, 0.065, 'square', 0.075 * vol);
            this._noise(0.06, 2400 * jitter, 900, 1.6, 0.10 * vol, 0, 'bandpass');
          }
          break;

        case 'minigun':
          if (now - this._lastRapidAt < 38) return;
          this._lastRapidAt = now;
          {
            const jitter = 0.9 + Math.random() * 0.2;
            this._tone(720 * jitter, 220, 0.045, 'sawtooth', 0.068 * vol, 0, 0.002);
            this._noise(0.048, 3100 * jitter, 1350, 2.0, 0.095 * vol, 0, 'bandpass');
          }
          break;

        case 'sniper':
          // Hyper-velocity electromagnetic railgun crack + resonant whine
          this._tone(2350, 145, 0.26, 'sawtooth', 0.20 * vol, 0, 0.002);
          this._tone(520, 65, 0.32, 'triangle', 0.19 * vol, 0.005);
          this._noise(0.24, 4200, 900, 0.8, 0.20 * vol, 0, 'highpass');
          this._tone(1280, 1780, 0.10, 'sine', 0.07 * vol, 0.02);
          break;

        case 'rocket_pod':
        case 'rocket':
          // Rocket ignition pop + ascending exhaust whoosh
          this._tone(210, 490, 0.20, 'triangle', 0.12 * vol);
          this._noise(0.38, 700, 2400, 1.4, 0.19 * vol, 0, 'bandpass');
          this._noise(0.16, 480, 180, 0.8, 0.14 * vol, 0, 'lowpass');
          break;

        case 'plasma':
          // Sci-fi dual-oscillator electromagnetic pulse
          this._tone(980, 210, 0.16, 'triangle', 0.16 * vol, 0, 0.003);
          this._tone(360, 1140, 0.095, 'sine', 0.10 * vol, 0, 0.003);
          this._noise(0.09, 3200, 1400, 2.2, 0.07 * vol, 0, 'bandpass');
          break;

        case 'flamer':
          if (now - this._lastFlamerAt < 58) return;
          this._lastFlamerAt = now;
          {
            const f = 680 + Math.random() * 340;
            this._noise(0.12, f, f * 0.62, 1.15, 0.11 * vol, 0, 'bandpass');
            this._noise(0.09, 280, 140, 0.7, 0.07 * vol, 0, 'lowpass');
          }
          break;

        case 'mortar':
          // Deep hollow tube "THOOMP" + rising shell whistle
          this._tone(132, 34, 0.32, 'sine', 0.30 * vol, 0, 0.004);
          this._tone(290, 88, 0.18, 'triangle', 0.16 * vol, 0, 0.004);
          this._noise(0.24, 520, 160, 1.3, 0.20 * vol, 0, 'bandpass');
          this._tone(520, 860, 0.24, 'sine', 0.055 * vol, 0.08, 0.04);
          break;

        default:
          this._tone(540, 165, 0.065, 'square', 0.07 * vol);
          this._noise(0.055, 2000, 900, 1.6, 0.08 * vol, 0, 'bandpass');
          break;
      }
    }

    hit(isKill) {
      if (!this._ok()) return;
      if (isKill) {
        this._tone(740, 1180, 0.11, 'triangle', 0.17, 0);
        this._tone(1108, 1660, 0.15, 'sine', 0.15, 0.055);
        this._tone(1480, 2217, 0.12, 'sine', 0.09, 0.11);
      } else {
        this._tone(1040, 620, 0.042, 'square', 0.065);
      }
    }

    blockBreak(gain) {
      const vol = clamp(gain === undefined ? 1 : gain, 0, 1.3);
      if (!this._ok() || vol < 0.03) return;
      const now = performance.now();
      if (now - this._lastBreakAt < 45) return;
      this._lastBreakAt = now;
      const p = 0.86 + Math.random() * 0.28;
      this._noise(0.16, 1500 * p, 420, 0.9, 0.15 * vol, 0, 'bandpass');
      this._tone(265 * p, 78, 0.10, 'triangle', 0.11 * vol);
    }

    explosion(gain) {
      const vol = clamp(gain === undefined ? 1 : gain, 0, 1.4);
      if (!this._ok() || vol < 0.03) return;
      this._tone(118, 22, 0.62, 'sawtooth', 0.28 * vol, 0, 0.004);
      this._tone(74, 20, 0.68, 'sine', 0.30 * vol, 0, 0.003);
      this._noise(0.68, 620, 110, 0.7, 0.32 * vol, 0, 'lowpass');
      this._noise(0.36, 1850, 480, 1.0, 0.16 * vol, 0.035, 'bandpass');
    }

    collision(intensity) {
      const amp = clamp(intensity === undefined ? 0.5 : intensity, 0, 1);
      if (!this._ok() || amp < 0.05) return;
      const now = performance.now();
      if (now - this._lastCollisionAt < 75) return;
      this._lastCollisionAt = now;

      const vol = 0.06 + amp * 0.22;
      this._tone(135 + amp * 45, 36, 0.13 + amp * 0.12, 'triangle', vol);
      this._noise(0.10 + amp * 0.14, 380 + amp * 750, 130, 0.9, vol * 0.95, 0, 'lowpass');
      if (amp > 0.45) {
        // Metallic crunch overtone on hard impacts
        this._noise(0.12, 2200, 900, 1.8, (amp - 0.35) * 0.14, 0.01, 'bandpass');
      }
    }

    boost(gain) {
      const vol = clamp(gain === undefined ? 1 : gain, 0, 1.3);
      if (!this._ok() || vol < 0.03) return;
      this._noise(0.28, 900, 2600, 1.5, 0.13 * vol, 0, 'bandpass');
      this._tone(210, 580, 0.22, 'sawtooth', 0.095 * vol);
      this._tone(420, 920, 0.18, 'sine', 0.05 * vol, 0.02);
    }

    jump(gain) {
      const vol = clamp(gain === undefined ? 1 : gain, 0, 1.3);
      if (!this._ok() || vol < 0.03) return;
      this._tone(165, 450, 0.16, 'triangle', 0.13 * vol);
      this._noise(0.12, 850, 1900, 1.2, 0.09 * vol, 0, 'bandpass');
    }

    ringPass() {
      if (!this._ok()) return;
      // Crisp ascending sci-fi major arpeggio chord
      this._tone(523.25, 528, 0.14, 'triangle', 0.13, 0.00);
      this._tone(659.25, 664, 0.15, 'triangle', 0.13, 0.05);
      this._tone(783.99, 790, 0.16, 'sine', 0.14, 0.10);
      this._tone(1046.5, 1054, 0.26, 'sine', 0.15, 0.15);
    }

    place() {
      this._tone(340, 590, 0.075, 'triangle', 0.11);
      this._tone(680, 760, 0.04, 'sine', 0.05, 0.02);
    }

    remove() {
      this._tone(460, 190, 0.085, 'sine', 0.10);
    }

    paint() {
      this._tone(620, 860, 0.058, 'sine', 0.085);
    }

    click() {
      this._tone(520, 690, 0.04, 'triangle', 0.068);
    }

    pickup() {
      this._tone(523.25, 659.25, 0.09, 'triangle', 0.12, 0.00);
      this._tone(659.25, 783.99, 0.09, 'triangle', 0.12, 0.065);
      this._tone(783.99, 1046.5, 0.15, 'triangle', 0.13, 0.13);
    }

    countdown(isGo) {
      if (isGo) {
        this._tone(880, 1174.66, 0.28, 'triangle', 0.19, 0);
        this._tone(1318.5, 1760, 0.24, 'sine', 0.11, 0.03);
      } else {
        this._tone(440, 440, 0.14, 'sine', 0.15, 0);
      }
    }

    lap() {
      this._tone(659.25, 880, 0.12, 'triangle', 0.15, 0);
      this._tone(880, 1318.5, 0.24, 'triangle', 0.15, 0.10);
    }

    chestOpen() {
      const notes = [329.63, 440, 554.37, 659.25, 880, 1108.73];
      for (let i = 0; i < notes.length; i++) {
        this._tone(notes[i], notes[i] * 1.03, 0.25, 'triangle', 0.14, i * 0.075);
      }
    }

    victory() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      for (let i = 0; i < notes.length; i++) {
        this._tone(notes[i], notes[i] * 1.02, 0.30, 'triangle', 0.15, i * 0.10);
      }
    }

    defeat() {
      const notes = [392.0, 349.23, 311.13, 261.63];
      for (let i = 0; i < notes.length; i++) {
        this._tone(notes[i], notes[i] * 0.97, 0.30, 'sawtooth', 0.10, i * 0.12);
      }
    }

    /* Continuous multi-modal vehicle propulsion audio graph */
    _ensureEngineGraph() {
      if (this._eng || !this.ctx || !this.masterGain || !this.loopNoiseBuf) return;
      const ctx = this.ctx;
      const now = ctx.currentTime;

      const bus = ctx.createGain();
      bus.gain.setValueAtTime(1.0, now);
      bus.connect(this.masterGain);

      // 1. Ground/chassis engine low-frequency rumble (dual oscillator -> lowpass)
      const engOsc = ctx.createOscillator();
      engOsc.type = 'sawtooth';
      engOsc.frequency.setValueAtTime(52, now);
      const engSub = ctx.createOscillator();
      engSub.type = 'triangle';
      engSub.frequency.setValueAtTime(26, now);
      const engFlt = ctx.createBiquadFilter();
      engFlt.type = 'lowpass';
      engFlt.frequency.setValueAtTime(210, now);
      engFlt.Q.setValueAtTime(1.6, now);
      const engGain = ctx.createGain();
      engGain.gain.setValueAtTime(0.0, now);
      engOsc.connect(engFlt);
      engSub.connect(engFlt);
      engFlt.connect(engGain);
      engGain.connect(bus);
      engOsc.start(now);
      engSub.start(now);

      // 2. Jet / afterburner turbine whoosh (looping pink noise -> bandpass) + subtle turbine whine
      const jetSrc = ctx.createBufferSource();
      jetSrc.buffer = this.loopNoiseBuf;
      jetSrc.loop = true;
      const jetFlt = ctx.createBiquadFilter();
      jetFlt.type = 'bandpass';
      jetFlt.frequency.setValueAtTime(900, now);
      jetFlt.Q.setValueAtTime(0.85, now);
      const jetGain = ctx.createGain();
      jetGain.gain.setValueAtTime(0.0, now);
      jetSrc.connect(jetFlt);
      jetFlt.connect(jetGain);
      jetGain.connect(bus);
      jetSrc.start(now);

      const turbOsc = ctx.createOscillator();
      turbOsc.type = 'sine';
      turbOsc.frequency.setValueAtTime(1100, now);
      const turbGain = ctx.createGain();
      turbGain.gain.setValueAtTime(0.0, now);
      turbOsc.connect(turbGain);
      turbGain.connect(bus);
      turbOsc.start(now);

      // 3. Helicopter rotor blade slap (lowpass noise amplitude-modulated by LFO)
      const rotSrc = ctx.createBufferSource();
      rotSrc.buffer = this.loopNoiseBuf;
      rotSrc.loop = true;
      const rotFlt = ctx.createBiquadFilter();
      rotFlt.type = 'lowpass';
      rotFlt.frequency.setValueAtTime(185, now);
      rotFlt.Q.setValueAtTime(1.2, now);
      const rotModGain = ctx.createGain();
      rotModGain.gain.setValueAtTime(0.55, now);
      const rotLfo = ctx.createOscillator();
      rotLfo.type = 'sine';
      rotLfo.frequency.setValueAtTime(10, now);
      const rotLfoDepth = ctx.createGain();
      rotLfoDepth.gain.setValueAtTime(0.42, now);
      rotLfo.connect(rotLfoDepth);
      rotLfoDepth.connect(rotModGain.gain);

      const rotOutGain = ctx.createGain();
      rotOutGain.gain.setValueAtTime(0.0, now);
      rotSrc.connect(rotFlt);
      rotFlt.connect(rotModGain);
      rotModGain.connect(rotOutGain);
      rotOutGain.connect(bus);
      rotSrc.start(now);
      rotLfo.start(now);

      // 4. Maglev / Hover electromagnetic harmonic hum
      const hovOsc1 = ctx.createOscillator();
      hovOsc1.type = 'sine';
      hovOsc1.frequency.setValueAtTime(112, now);
      const hovOsc2 = ctx.createOscillator();
      hovOsc2.type = 'triangle';
      hovOsc2.frequency.setValueAtTime(168, now);
      const hovFlt = ctx.createBiquadFilter();
      hovFlt.type = 'bandpass';
      hovFlt.frequency.setValueAtTime(220, now);
      hovFlt.Q.setValueAtTime(1.4, now);
      const hovGain = ctx.createGain();
      hovGain.gain.setValueAtTime(0.0, now);
      hovOsc1.connect(hovFlt);
      hovOsc2.connect(hovFlt);
      hovFlt.connect(hovGain);
      hovGain.connect(bus);
      hovOsc1.start(now);
      hovOsc2.start(now);

      this._eng = {
        bus,
        engOsc, engSub, engFlt, engGain,
        jetFlt, jetGain, turbOsc, turbGain,
        rotLfo, rotFlt, rotOutGain,
        hovOsc1, hovOsc2, hovFlt, hovGain,
      };
    }

    _silenceEngine(tau) {
      if (!this._eng || !this.ctx) return;
      const now = this.ctx.currentTime;
      const tc = tau || 0.06;
      this._eng.engGain.gain.setTargetAtTime(0, now, tc);
      this._eng.jetGain.gain.setTargetAtTime(0, now, tc);
      this._eng.turbGain.gain.setTargetAtTime(0, now, tc);
      this._eng.rotOutGain.gain.setTargetAtTime(0, now, tc);
      this._eng.hovGain.gain.setTargetAtTime(0, now, tc);
    }

    updateEngineSound(telemetry) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this.muted || !telemetry || !telemetry.active) {
        this._silenceEngine(0.05);
        return;
      }

      this._ensureEngineGraph();
      if (!this._eng) return;

      const now = this.ctx.currentTime;
      const tc = 0.065;

      const speed = clamp(Math.abs(telemetry.speed || 0), 0, 80);
      const speedNorm = clamp(speed / 45, 0, 1.3);
      const throttle = clamp(Math.abs(telemetry.throttle || 0), 0, 1);
      const boost = telemetry.boost ? 1 : 0;
      const rotorRpm = clamp(telemetry.rotorRpm || 0, 0, 1.2);
      const hoverLoad = clamp(telemetry.hoverLoad || 0, 0, 1.2);
      const jetLoad = clamp(telemetry.jetLoad || 0, 0, 1.2);

      // 1. Engine rumble: always gentle idle + scales with speed & throttle
      const engFreq = 46 + speedNorm * 58 + throttle * 32 + boost * 18;
      const engCutoff = 160 + speedNorm * 260 + throttle * 140;
      const engVol = clamp(0.022 + throttle * 0.036 + speedNorm * 0.028, 0, 0.095) * (1 - clamp(hoverLoad * 0.35, 0, 0.45));
      this._eng.engOsc.frequency.setTargetAtTime(engFreq, now, tc);
      this._eng.engSub.frequency.setTargetAtTime(engFreq * 0.5, now, tc);
      this._eng.engFlt.frequency.setTargetAtTime(engCutoff, now, tc);
      this._eng.engGain.gain.setTargetAtTime(engVol, now, tc);

      // 2. Jet exhaust & turbine whistle
      const effJet = clamp(jetLoad + boost * 0.65, 0, 1.4);
      const jetCutoff = 650 + effJet * 1450 + speedNorm * 450;
      const jetVol = effJet > 0.02 ? clamp(effJet * 0.115, 0, 0.16) : 0;
      const turbFreq = 920 + effJet * 1150 + speedNorm * 320;
      const turbVol = effJet > 0.05 ? clamp(effJet * 0.018, 0, 0.028) : 0;
      this._eng.jetFlt.frequency.setTargetAtTime(jetCutoff, now, tc);
      this._eng.jetGain.gain.setTargetAtTime(jetVol, now, tc);
      this._eng.turbOsc.frequency.setTargetAtTime(turbFreq, now, tc);
      this._eng.turbGain.gain.setTargetAtTime(turbVol, now, tc);

      // 3. Helicopter rotor slap
      const rotFreq = 5.5 + rotorRpm * 10.5;
      const rotCutoff = 135 + rotorRpm * 140;
      const rotVol = rotorRpm > 0.04 ? clamp(rotorRpm * 0.165, 0, 0.19) : 0;
      this._eng.rotLfo.frequency.setTargetAtTime(rotFreq, now, tc);
      this._eng.rotFlt.frequency.setTargetAtTime(rotCutoff, now, tc);
      this._eng.rotOutGain.gain.setTargetAtTime(rotVol, now, tc);

      // 4. Maglev / anti-gravity hum
      const hovBase = 104 + speedNorm * 54 + boost * 28;
      const hovVol = hoverLoad > 0.04 ? clamp(hoverLoad * 0.058 + speedNorm * 0.018 * hoverLoad, 0, 0.085) : 0;
      this._eng.hovOsc1.frequency.setTargetAtTime(hovBase, now, tc);
      this._eng.hovOsc2.frequency.setTargetAtTime(hovBase * 1.503, now, tc);
      this._eng.hovFlt.frequency.setTargetAtTime(180 + speedNorm * 240, now, tc);
      this._eng.hovGain.gain.setTargetAtTime(hovVol, now, tc);
    }
  }

  const audioInstance = new SoundEngine();
  global.BC_AUDIO = audioInstance;
})(window);
