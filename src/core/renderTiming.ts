interface DisjointTimer {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

class MovingTime {
  private readonly values = new Float64Array(90);
  private total = 0;
  count = 0;

  record(value: number) {
    const slot = this.count++ % this.values.length;
    this.total += value - this.values[slot];
    this.values[slot] = value;
  }

  get mean() {
    return this.count ? this.total / Math.min(this.count, this.values.length) : null;
  }
}

/** An opt-in profiler. It never waits for a pending GPU timer query. */
export class RenderTiming {
  private readonly gl: WebGL2RenderingContext | null;
  private readonly timer: DisjointTimer | null;
  private readonly pending: WebGLQuery[] = [];
  private readonly prepare = new MovingTime();
  private readonly submit = new MovingTime();
  private readonly gpu = new MovingTime();
  private started = 0;
  private shadowPasses = 0;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext, hardware: boolean) {
    this.gl = hardware && 'createQuery' in gl ? gl : null;
    this.timer = this.gl?.getExtension('EXT_disjoint_timer_query_webgl2') ?? null;
  }

  begin() {
    if (this.timer && this.pending.length) this.collect();
    this.started = performance.now();
  }

  render(draw: () => void, shadowsUpdated: boolean) {
    const begin = performance.now();
    this.prepare.record(begin - this.started);
    const {gl,timer} = this;
    const query = gl && timer && this.pending.length < 6 ? gl.createQuery() : null;
    if (gl && timer && query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    try {
      draw();
    } finally {
      this.submit.record(performance.now() - begin);
      if (shadowsUpdated) this.shadowPasses++;
      if (gl && timer && query) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        this.pending.push(query);
      }
    }
  }

  get stats() {
    return {
      frames: this.submit.count,
      prepareMs: this.prepare.mean,
      submitMs: this.submit.mean,
      gpuMs: this.gpu.mean,
      gpuSamples: this.gpu.count,
      shadowPasses: this.shadowPasses,
    };
  }

  private collect() {
    const timer = this.timer!;
    const gl = this.gl!;
    if (!gl.getQueryParameter(this.pending[0], gl.QUERY_RESULT_AVAILABLE)) return;
    const disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const query = this.pending[0];
      if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) this.gpu.record(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1_000_000);
      gl.deleteQuery(query);
    }
  }
}
