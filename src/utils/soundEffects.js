// Web Audio API Synthesized Sound Effects for ChatTornado (Obsidian Acoustic Engine)
// Zero external audio files, 100% offline, dynamics-compressed, rate-limited for lag-free playback.

class SoundEngine {
    constructor() {
        this.ctx = null;
        this.masterGain = null;
        this.compressor = null;
        this.lastPlayed = new Map();
    }

    getAudioContext() {
        if (typeof window === "undefined") return null;
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            try {
                this.ctx = new AudioCtx({ latencyHint: "interactive" });
                this.compressor = this.ctx.createDynamicsCompressor();
                this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
                this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
                this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
                this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
                this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

                this.masterGain = this.ctx.createGain();
                this.masterGain.gain.setValueAtTime(this.getVolume(), this.ctx.currentTime);

                this.masterGain.connect(this.compressor);
                this.compressor.connect(this.ctx.destination);
            } catch {
                return null;
            }
        }
        if (this.ctx.state === "suspended") {
            this.ctx.resume().catch(() => {});
        }
        return this.ctx;
    }

    getOutputNode(ctx) {
        return this.masterGain || ctx.destination;
    }

    isMuted() {
        try {
            return localStorage.getItem("vortex_sfx_muted") === "true";
        } catch {
            return false;
        }
    }

    getVolume() {
        try {
            const raw = parseFloat(localStorage.getItem("vortex_sfx_volume") ?? "0.75");
            return Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.75;
        } catch {
            return 0.75;
        }
    }

    setVolume(val) {
        const clamped = Math.max(0, Math.min(1, Number(val) || 0));
        try {
            localStorage.setItem("vortex_sfx_volume", String(clamped));
        } catch {
            // ignore storage errors
        }
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.015);
        }
        window.dispatchEvent(new CustomEvent("vortex_sfx_changed", { detail: { volume: clamped, muted: this.isMuted() } }));
        return clamped;
    }

    toggleMute() {
        const next = !this.isMuted();
        try {
            localStorage.setItem("vortex_sfx_muted", next ? "true" : "false");
        } catch {
            // ignore storage errors
        }
        window.dispatchEvent(new CustomEvent("vortex_sfx_changed", { detail: { muted: next, volume: this.getVolume() } }));
        return next;
    }

    _shouldThrottle(soundType, minGapMs = 42) {
        const now = performance.now();
        const prev = this.lastPlayed.get(soundType) || 0;
        if (now - prev < minGapMs) return true;
        this.lastPlayed.set(soundType, now);
        return false;
    }

    _tone(ctx, { type = "sine", freq = 440, endFreq = null, start = 0, duration = 0.12, peak = 0.12, filterFreq = null }) {
        const t0 = ctx.currentTime + start;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t0);
        if (endFreq !== null) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
        }
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + Math.min(0.012, duration * 0.2));
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

        if (filterFreq) {
            const filter = ctx.createBiquadFilter();
            filter.type = "lowpass";
            filter.frequency.setValueAtTime(filterFreq, t0);
            osc.connect(filter);
            filter.connect(gain);
        } else {
            osc.connect(gain);
        }

        gain.connect(this.getOutputNode(ctx));
        osc.start(t0);
        osc.stop(t0 + duration + 0.02);
    }

    play(soundType) {
        if (this.isMuted()) return;
        if (this._shouldThrottle(soundType)) return;

        try {
            const ctx = this.getAudioContext();
            if (!ctx) return;

            switch (soundType) {
                // --- Refined Obsidian Studio UI Micro-Sounds ---
                case "click":
                    this._tone(ctx, { type: "sine", freq: 620, endFreq: 420, duration: 0.045, peak: 0.06, filterFreq: 1800 });
                    break;
                case "pop":
                    this._tone(ctx, { type: "triangle", freq: 380, endFreq: 690, duration: 0.075, peak: 0.09, filterFreq: 2200 });
                    break;
                case "hover":
                    this._tone(ctx, { type: "sine", freq: 520, endFreq: 560, duration: 0.03, peak: 0.028, filterFreq: 1400 });
                    break;
                case "nav":
                    this._tone(ctx, { type: "sine", freq: 440, endFreq: 587.33, duration: 0.06, peak: 0.055, filterFreq: 2000 });
                    break;
                case "send":
                    this._tone(ctx, { type: "sine", freq: 523.25, endFreq: 783.99, duration: 0.11, peak: 0.085, filterFreq: 2400 });
                    this._tone(ctx, { type: "triangle", freq: 1046.5, start: 0.03, duration: 0.09, peak: 0.035 });
                    break;
                case "receive":
                    this._tone(ctx, { type: "sine", freq: 659.25, duration: 0.13, peak: 0.07, filterFreq: 2200 });
                    this._tone(ctx, { type: "sine", freq: 880, start: 0.06, duration: 0.18, peak: 0.06, filterFreq: 2600 });
                    break;
                case "toggle_on":
                    this._tone(ctx, { type: "sine", freq: 420, endFreq: 660, duration: 0.07, peak: 0.07 });
                    break;
                case "toggle_off":
                    this._tone(ctx, { type: "sine", freq: 560, endFreq: 340, duration: 0.07, peak: 0.065 });
                    break;
                case "pin":
                    this._tone(ctx, { type: "triangle", freq: 740, duration: 0.06, peak: 0.075 });
                    this._tone(ctx, { type: "sine", freq: 1108.73, start: 0.045, duration: 0.14, peak: 0.06 });
                    break;
                case "orb_start":
                    this._tone(ctx, { type: "sine", freq: 329.63, endFreq: 659.25, duration: 0.24, peak: 0.09, filterFreq: 2000 });
                    this._tone(ctx, { type: "sine", freq: 493.88, start: 0.07, duration: 0.26, peak: 0.06, filterFreq: 2200 });
                    break;
                case "orb_stop":
                    this._tone(ctx, { type: "sine", freq: 587.33, endFreq: 293.66, duration: 0.2, peak: 0.08, filterFreq: 1600 });
                    break;
                case "success":
                    this._tone(ctx, { type: "sine", freq: 523.25, duration: 0.14, peak: 0.08 });
                    this._tone(ctx, { type: "sine", freq: 659.25, start: 0.07, duration: 0.16, peak: 0.08 });
                    this._tone(ctx, { type: "triangle", freq: 783.99, start: 0.14, duration: 0.26, peak: 0.07 });
                    break;
                case "error":
                    this._tone(ctx, { type: "triangle", freq: 260, endFreq: 190, duration: 0.16, peak: 0.09, filterFreq: 900 });
                    this._tone(ctx, { type: "triangle", freq: 200, endFreq: 145, start: 0.11, duration: 0.18, peak: 0.08, filterFreq: 800 });
                    break;

                // --- Classic Soundboard & Arcade Effects ---
                case "tada":
                case "fanfare":
                    this.playTada(ctx);
                    break;
                case "laser":
                case "pew":
                    this.playLaser(ctx);
                    break;
                case "coin":
                case "jump":
                    this.playCoin(ctx);
                    break;
                case "chime":
                case "magic":
                    this.playChime(ctx);
                    break;
                case "boing":
                case "bounce":
                    this.playBoing(ctx);
                    break;
                case "whoosh":
                case "tornado":
                    this.playWhoosh(ctx);
                    break;
                case "laugh":
                case "giggle":
                    this.playLaugh(ctx);
                    break;
                case "boom":
                case "explosion":
                    this.playBoom(ctx);
                    break;
                case "drum":
                case "rimshot":
                    this.playRimshot(ctx);
                    break;
                case "win":
                case "victory":
                    this.playWin(ctx);
                    break;
                case "meow":
                    this.playMeow(ctx);
                    break;
                case "woof":
                    this.playWoof(ctx);
                    break;
                case "cyber_chirp":
                case "holo":
                case "hologram":
                    this.playCyberChirp(ctx);
                    break;
                case "warp_drive":
                case "hyperspace":
                    this.playWarpDrive(ctx);
                    break;
                case "quantum_ping":
                case "radar":
                    this.playQuantumPing(ctx);
                    break;
                case "data_scan":
                case "matrix":
                    this.playDataScan(ctx);
                    break;
                default:
                    this.playChime(ctx);
            }
        } catch (e) {
            console.warn("Audio playback error:", e);
        }
    }

    playTada(ctx) {
        [261.63, 329.63, 392.0, 523.25].forEach((freq, idx) => {
            this._tone(ctx, { type: "triangle", freq, start: idx * 0.08, duration: idx === 3 ? 0.52 : 0.22, peak: 0.12 });
        });
    }

    playLaser(ctx) {
        this._tone(ctx, { type: "sawtooth", freq: 880, endFreq: 110, duration: 0.17, peak: 0.1, filterFreq: 2000 });
    }

    playCoin(ctx) {
        this._tone(ctx, { type: "triangle", freq: 987.77, duration: 0.09, peak: 0.1 });
        this._tone(ctx, { type: "triangle", freq: 1318.51, start: 0.07, duration: 0.28, peak: 0.1 });
    }

    playChime(ctx) {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
            this._tone(ctx, { type: "sine", freq, start: idx * 0.045, duration: 0.42, peak: 0.09 });
        });
    }

    playBoing(ctx) {
        this._tone(ctx, { type: "sine", freq: 180, endFreq: 540, duration: 0.14, peak: 0.12 });
        this._tone(ctx, { type: "sine", freq: 540, endFreq: 260, start: 0.12, duration: 0.18, peak: 0.08 });
    }

    playWhoosh(ctx) {
        this._tone(ctx, { type: "triangle", freq: 140, endFreq: 420, duration: 0.12, peak: 0.08, filterFreq: 1200 });
        this._tone(ctx, { type: "triangle", freq: 420, endFreq: 85, start: 0.1, duration: 0.2, peak: 0.09, filterFreq: 900 });
    }

    playLaugh(ctx) {
        [0, 0.09, 0.18, 0.27, 0.36].forEach((time, i) => {
            this._tone(ctx, { type: "triangle", freq: i % 2 === 0 ? 540 : 420, start: time, duration: 0.07, peak: 0.09, filterFreq: 1800 });
        });
    }

    playBoom(ctx) {
        this._tone(ctx, { type: "triangle", freq: 150, endFreq: 32, duration: 0.42, peak: 0.2, filterFreq: 600 });
    }

    playRimshot(ctx) {
        this._tone(ctx, { type: "triangle", freq: 310, endFreq: 65, duration: 0.11, peak: 0.15 });
        this._tone(ctx, { type: "square", freq: 680, start: 0.15, duration: 0.16, peak: 0.07, filterFreq: 1800 });
    }

    playWin(ctx) {
        let t = 0;
        [
            { f: 523.25, d: 0.11 },
            { f: 659.25, d: 0.11 },
            { f: 783.99, d: 0.11 },
            { f: 1046.5, d: 0.34 },
        ].forEach((item) => {
            this._tone(ctx, { type: "triangle", freq: item.f, start: t, duration: item.d, peak: 0.11 });
            t += item.d + 0.015;
        });
    }

    playMeow(ctx) {
        this._tone(ctx, { type: "triangle", freq: 440, endFreq: 640, duration: 0.14, peak: 0.09 });
        this._tone(ctx, { type: "triangle", freq: 640, endFreq: 320, start: 0.13, duration: 0.25, peak: 0.08 });
    }

    playWoof(ctx) {
        this._tone(ctx, { type: "sawtooth", freq: 250, endFreq: 110, duration: 0.14, peak: 0.1, filterFreq: 950 });
    }

    playCyberChirp(ctx) {
        [1046.5, 1396.91, 1760].forEach((freq, idx) => {
            this._tone(ctx, { type: "sine", freq, start: idx * 0.035, duration: 0.1, peak: 0.07, filterFreq: 3200 });
        });
    }

    playWarpDrive(ctx) {
        this._tone(ctx, { type: "sawtooth", freq: 85, endFreq: 1200, duration: 0.34, peak: 0.1, filterFreq: 1800 });
    }

    playQuantumPing(ctx) {
        this._tone(ctx, { type: "sine", freq: 1760, endFreq: 659.25, duration: 0.26, peak: 0.09, filterFreq: 3000 });
    }

    playDataScan(ctx) {
        [0, 0.03, 0.06, 0.09, 0.12].forEach((time, i) => {
            this._tone(ctx, { type: "triangle", freq: 1100 + (i % 2 === 0 ? 320 : -180), start: time, duration: 0.04, peak: 0.055 });
        });
    }
}

export const soundEngine = new SoundEngine();
export const soundEffects = soundEngine;
export default soundEngine;

export const UI_SOUND_PRESETS = [
    { id: "click", name: "Soft Click", desc: "Subtle tactile press" },
    { id: "pop", name: "Silk Pop", desc: "Card & menu reveal" },
    { id: "send", name: "Send", desc: "Outgoing message lift" },
    { id: "receive", name: "Receive", desc: "Incoming dual-chime" },
    { id: "orb_start", name: "Voice Start", desc: "Gemini Live orb wake" },
    { id: "orb_stop", name: "Voice End", desc: "Gemini Live orb rest" },
    { id: "pin", name: "Pin", desc: "Save favorite style" },
    { id: "success", name: "Success", desc: "Clean harmonic triad" },
];

export const SOUND_EFFECTS_LIST = [
    { id: "tada", name: "Ta-da!", emoji: "🎉", desc: "Victory fanfare" },
    { id: "laser", name: "Laser Pew", emoji: "🚀", desc: "Sci-fi blaster" },
    { id: "coin", name: "Super Coin", emoji: "🪙", desc: "Arcade coin" },
    { id: "chime", name: "Magic Chime", emoji: "✨", desc: "Sparkle sound" },
    { id: "boing", name: "Cartoon Boing", emoji: "🦘", desc: "Spring bounce" },
    { id: "whoosh", name: "Tornado Spin", emoji: "🌪️", desc: "Wind vortex" },
    { id: "laugh", name: "Cartoon Giggle", emoji: "😂", desc: "Happy laugh" },
    { id: "boom", name: "Mega Boom", emoji: "💥", desc: "Cartoon blast" },
    { id: "drum", name: "Ba-Dum Tss!", emoji: "🥁", desc: "Punchline drum" },
    { id: "win", name: "Winner Fanfare", emoji: "🏆", desc: "Trophy sound" },
    { id: "meow", name: "Kitty Meow", emoji: "🐱", desc: "Cute cat" },
    { id: "woof", name: "Puppy Woof", emoji: "🐶", desc: "Friendly dog" },
    { id: "cyber_chirp", name: "Cyber Chirp", emoji: "📡", desc: "Soft studio chime" },
    { id: "warp_drive", name: "Warp Drive", emoji: "🌀", desc: "Hyperspace jump" },
    { id: "quantum_ping", name: "Quantum Ping", emoji: "⚡", desc: "Precision sonar ping" },
    { id: "data_scan", name: "Matrix Scan", emoji: "🧬", desc: "Digital scan pulse" },
];
