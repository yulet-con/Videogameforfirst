// Procedural Web Audio API synthesizer — zero external files / 404s

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  public unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay: number = 0
  ) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public coin() {
    this.playTone(880, 1320, 0.09, 'triangle', 0.14);
    this.playTone(1320, 1760, 0.12, 'sine', 0.11, 0.055);
  }

  public hit() {
    this.playTone(190, 55, 0.14, 'sawtooth', 0.18);
    this.playTone(90, 40, 0.1, 'square', 0.08);
  }

  public laserZap() {
    this.playTone(620, 110, 0.24, 'sawtooth', 0.16);
    this.playTone(940, 220, 0.18, 'square', 0.08, 0.02);
  }

  public emp() {
    this.playTone(420, 55, 0.42, 'sawtooth', 0.2);
    this.playTone(210, 38, 0.55, 'sine', 0.22);
  }

  public purchase() {
    this.playTone(520, 660, 0.08, 'triangle', 0.12);
    this.playTone(660, 990, 0.13, 'triangle', 0.12, 0.06);
  }

  public keyFanfare() {
    this.playTone(523.25, 523.25, 0.15, 'triangle', 0.18, 0);
    this.playTone(659.25, 659.25, 0.15, 'triangle', 0.18, 0.12);
    this.playTone(783.99, 783.99, 0.18, 'triangle', 0.18, 0.24);
    this.playTone(1046.5, 1046.5, 0.42, 'triangle', 0.22, 0.36);
  }

  public alarm() {
    this.playTone(680, 490, 0.18, 'sine', 0.08, 0);
    this.playTone(490, 680, 0.18, 'sine', 0.08, 0.18);
  }

  public escapeWin() {
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      this.playTone(f, f, 0.26, 'triangle', 0.18, i * 0.09);
    });
  }

  public step() {
    this.playTone(95, 42, 0.045, 'triangle', 0.035);
  }
}

export const sound = new SoundEngine();
