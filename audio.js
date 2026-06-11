// ============================================================
// SPACE FURY II - Procedural Web Audio engine
// No asset files. Safari/iOS-safe: context is created lazily and
// unlocked on the first user gesture (resume + silent buffer).
// ============================================================

const AC = window.AudioContext || window.webkitAudioContext;

class AudioEngine {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.sfxGain = null;
        this.musicGain = null;
        this.muted = false;
        this.unlocked = false;
        this.musicTimer = null;
        this.musicStep = 0;
        this.noiseBuffer = null;
    }

    // Must be called from inside a user gesture (touchend/click) for iOS Safari.
    unlock() {
        if (!AC) return;
        if (!this.ctx) {
            this.ctx = new AC();
            this.master = this.ctx.createGain();
            this.master.gain.value = this.muted ? 0 : 1;
            this.master.connect(this.ctx.destination);

            this.sfxGain = this.ctx.createGain();
            this.sfxGain.gain.value = 0.5;
            this.sfxGain.connect(this.master);

            this.musicGain = this.ctx.createGain();
            this.musicGain.gain.value = 0.16;
            this.musicGain.connect(this.master);

            // Pre-render a shared noise buffer for explosions/hits.
            const len = this.ctx.sampleRate;
            this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            const data = this.noiseBuffer.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        }
        if (this.ctx.state === 'suspended') this.ctx.resume();
        if (!this.unlocked) {
            // iOS: play a silent buffer inside the gesture to fully unlock output.
            const buf = this.ctx.createBuffer(1, 1, 22050);
            const src = this.ctx.createBufferSource();
            src.buffer = buf;
            src.connect(this.ctx.destination);
            src.start(0);
            this.unlocked = true;
        }
    }

    setMuted(m) {
        this.muted = m;
        if (this.master) {
            this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.02);
        }
    }

    get ready() { return !!this.ctx && this.ctx.state === 'running'; }

    // --- Primitive helpers ---
    _osc(type, freq, t0, dur, vol, freqEnd, dest) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(freq, t0);
        if (freqEnd !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        o.connect(g).connect(dest || this.sfxGain);
        o.start(t0);
        o.stop(t0 + dur + 0.02);
    }

    _noise(t0, dur, vol, filterFreq, filterEnd) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(filterFreq, t0);
        if (filterEnd !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, filterEnd), t0 + dur);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        src.connect(f).connect(g).connect(this.sfxGain);
        src.start(t0);
        src.stop(t0 + dur + 0.02);
    }

    // --- SFX ---
    laser(level = 1) {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        this._osc('square', 880 + level * 120, t, 0.08, 0.12, 220);
        this._osc('sawtooth', 1760, t, 0.05, 0.05, 440);
    }

    enemyShot() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        this._osc('sawtooth', 320, t, 0.12, 0.08, 110);
    }

    hit() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        this._noise(t, 0.08, 0.15, 2400, 400);
    }

    explosion(big = false) {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        this._noise(t, big ? 0.9 : 0.4, big ? 0.5 : 0.3, big ? 1200 : 900, 60);
        this._osc('sine', big ? 110 : 90, t, big ? 0.7 : 0.35, big ? 0.5 : 0.3, 30);
    }

    playerHit() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        this._noise(t, 0.5, 0.4, 1000, 80);
        this._osc('sawtooth', 220, t, 0.4, 0.25, 55);
    }

    shieldHit() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        this._osc('sine', 660, t, 0.25, 0.25, 220);
        this._osc('sine', 990, t, 0.18, 0.15, 330);
    }

    powerup() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        [523, 659, 784, 1047].forEach((f, i) => {
            this._osc('triangle', f, t + i * 0.07, 0.18, 0.18);
        });
    }

    upgrade() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        [392, 523, 659, 784, 1047, 1319].forEach((f, i) => {
            this._osc('square', f, t + i * 0.05, 0.14, 0.1);
        });
    }

    waveUp() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        this._osc('triangle', 440, t, 0.3, 0.2, 880);
        this._osc('triangle', 554, t + 0.12, 0.3, 0.2, 1108);
    }

    bossWarn() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        for (let i = 0; i < 3; i++) {
            this._osc('sawtooth', 220, t + i * 0.45, 0.35, 0.22, 440);
        }
    }

    bossDeath() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        for (let i = 0; i < 4; i++) {
            this._noise(t + i * 0.18, 0.6, 0.35, 1000, 50);
        }
        this._osc('sine', 80, t, 1.4, 0.5, 25);
    }

    gameOver() {
        if (!this.ready) return;
        const t = this.ctx.currentTime;
        [440, 349, 294, 220].forEach((f, i) => {
            this._osc('triangle', f, t + i * 0.28, 0.5, 0.22);
        });
    }

    // --- Music: minimal dark synthwave loop (16-step sequencer) ---
    // Am - F - C - G progression; bass on quarters, arp on eighths.
    startMusic() {
        if (!this.ctx || this.musicTimer) return;
        const CHORDS = [
            [220.0, 261.63, 329.63],  // Am
            [174.61, 220.0, 261.63],  // F
            [261.63, 329.63, 392.0],  // C
            [196.0, 246.94, 293.66],  // G
        ];
        const STEP = 0.22; // seconds per 8th note
        this.musicStep = 0;
        let nextTime = this.ctx.currentTime + 0.1;

        const tick = () => {
            if (!this.ctx) return;
            // Schedule ahead while within 0.3s lookahead window.
            while (nextTime < this.ctx.currentTime + 0.3) {
                const step = this.musicStep % 32;
                const chord = CHORDS[Math.floor(step / 8) % 4];
                const t = nextTime;

                // Bass on every 4th step
                if (step % 4 === 0) {
                    this._osc('triangle', chord[0] / 2, t, STEP * 3.5, 0.5, undefined, this.musicGain);
                }
                // Arpeggio on every other step
                if (step % 2 === 0) {
                    const note = chord[(step / 2) % 3];
                    this._osc('square', note * 2, t, STEP * 0.9, 0.12, undefined, this.musicGain);
                }
                // Hi-hat-ish tick
                if (step % 2 === 1) {
                    this._osc('triangle', 6000, t, 0.03, 0.04, 2000, this.musicGain);
                }
                nextTime += STEP;
                this.musicStep++;
            }
            this.musicTimer = setTimeout(tick, 60);
        };
        tick();
    }

    stopMusic() {
        if (this.musicTimer) {
            clearTimeout(this.musicTimer);
            this.musicTimer = null;
        }
    }
}

export const audio = new AudioEngine();
