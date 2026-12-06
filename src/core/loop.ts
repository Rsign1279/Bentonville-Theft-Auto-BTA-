import { STEP } from './time';

export class Loop {
  frames = 0;
  average = 0;
  private readonly samples = new Float64Array(120);
  private sum = 0;
  private accumulator = 0;
  private last: number | undefined;

  constructor(
    private readonly tick: (dt: number) => void,
    private readonly draw: (dt: number, alpha: number) => void,
    private readonly prepare?: () => void,
  ) {}

  start() {
    requestAnimationFrame(this.frame);
  }

  private frame = (time: number) => {
    const ms = this.last === undefined ? STEP * 1000 : time - this.last;
    this.last = time;
    const i = this.frames % this.samples.length;
    this.sum += ms - this.samples[i];
    this.samples[i] = ms;
    this.frames++;
    this.average = this.sum / Math.min(this.samples.length, this.frames);

    this.prepare?.();
    const elapsed = Math.min(.25, ms * .001);
    this.accumulator += elapsed;
    while (this.accumulator + 1e-9 >= STEP) {
      this.tick(STEP);
      this.accumulator = Math.max(0, this.accumulator - STEP);
    }

    this.draw(elapsed, this.accumulator / STEP);
    requestAnimationFrame(this.frame);
  };
}
