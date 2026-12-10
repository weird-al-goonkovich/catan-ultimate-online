class TabletopAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'triangle', gainVal = 0.08, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  public playWoodClack() {
    this.tone(190, 0.06, 'triangle', 0.12);
    this.tone(320, 0.04, 'sine', 0.06, 0.015);
  }

  public playDiceRattle() {
    for (let i = 0; i < 4; i++) {
      this.tone(240 + i * 75, 0.045, 'square', 0.04, i * 0.045);
    }
  }

  public playCardFlick() {
    this.tone(520, 0.05, 'sine', 0.06);
    this.tone(740, 0.04, 'triangle', 0.04, 0.03);
  }

  public playTradeChime() {
    this.tone(523.25, 0.12, 'sine', 0.08, 0);
    this.tone(659.25, 0.16, 'sine', 0.08, 0.09);
  }

  public playHorn() {
    this.tone(146.8, 0.35, 'sawtooth', 0.07, 0);
    this.tone(110, 0.45, 'sawtooth', 0.06, 0.12);
  }

  public playVictoryFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.1, i * 0.12));
  }
}

export const sfx = new TabletopAudio();
