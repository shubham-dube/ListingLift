import type { FastifyBaseLogger } from 'fastify';

/** Port (ADR-0003): hands a queued run to something that will execute it. */
export interface RunDispatcher {
  dispatch(runId: string): void;
  /** Stops accepting work and waits up to `timeoutMs` for in-flight runs. */
  drain(timeoutMs: number): Promise<void>;
}

/**
 * Executes runs on this instance with bounded concurrency. Queued items that
 * never start (crash, deploy) are failed by the reaper; the user can retry.
 */
export class InProcessDispatcher implements RunDispatcher {
  private readonly queue: string[] = [];
  private readonly inFlight = new Set<Promise<void>>();
  private accepting = true;

  constructor(
    private readonly execute: (runId: string) => Promise<void>,
    private readonly maxConcurrency: number,
    private readonly logger: FastifyBaseLogger,
  ) {}

  dispatch(runId: string): void {
    if (!this.accepting) {
      this.logger.warn({ runId }, 'dispatcher draining; run left for reaper');
      return;
    }
    this.queue.push(runId);
    this.pump();
  }

  private pump(): void {
    while (this.inFlight.size < this.maxConcurrency && this.queue.length) {
      const runId = this.queue.shift()!;
      const task = this.execute(runId)
        .catch((error: unknown) => this.logger.error({ err: error, runId }, 'run execution crashed'))
        .finally(() => {
          this.inFlight.delete(task);
          this.pump();
        });
      this.inFlight.add(task);
    }
  }

  get activeCount(): number {
    return this.inFlight.size + this.queue.length;
  }

  async drain(timeoutMs: number): Promise<void> {
    this.accepting = false;
    this.queue.length = 0;
    await Promise.race([Promise.allSettled([...this.inFlight]), new Promise((r) => setTimeout(r, timeoutMs).unref())]);
  }
}
