// Only observed foreground intervals are emitted; the caller supplies trusted input.
export class ActivityClock {
  private start: number | null = null;
  private lastActivity = 0;
  private lastTick: number;
  private lastMono: number;
  constructor(private save: (start: number, end: number) => void, now: number, mono: number) { this.lastTick = now; this.lastMono = mono; }
  get active() { return this.start !== null; }
  private flush(now: number) {
    if (this.start === null) return;
    const end = Math.min(now, this.lastActivity + 60000);
    if (end > this.start) this.save(this.start, end);
    this.start = end;
  }
  private interrupted(now: number, mono: number) { return now < this.lastTick || now - this.lastTick > 20000 || Math.abs(now - this.lastTick - (mono - this.lastMono)) > 2000; }
  operation(now: number, mono: number) {
    if (this.interrupted(now, mono)) this.start = null;
    if (this.start !== null && now - this.lastActivity >= 60000) { this.flush(now); this.start = null; }
    if (this.start === null) this.start = now;
    this.lastActivity = now; this.lastTick = now; this.lastMono = mono;
  }
  tick(now: number, mono: number, available: boolean) {
    if (this.interrupted(now, mono)) this.start = null;
    else this.flush(now);
    if (!available || now >= this.lastActivity + 60000) this.start = null;
    this.lastTick = now; this.lastMono = mono;
  }
  stop(now: number, mono: number) {
    if (!this.interrupted(now, mono)) this.flush(now);
    this.start = null; this.lastTick = now; this.lastMono = mono;
  }
}
