import type { FastifyBaseLogger } from 'fastify';
import { ERROR_HINTS } from '@listinglift/shared';
import type { RunsRepository } from '../../db/repositories/runs.repo';
import type { Clock } from '../../lib/runtime';

/** Fails runs whose heartbeat (`updated_at`) is stale — crash/deploy safety net (ADR-0003). */
export class RunReaper {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly runs: RunsRepository,
    private readonly clock: Clock,
    private readonly staleAfterSeconds: number,
    private readonly logger: FastifyBaseLogger,
  ) {}

  async sweep(): Promise<string[]> {
    const now = this.clock.now();
    const before = new Date(now.getTime() - this.staleAfterSeconds * 1000);
    const reaped = await this.runs.reapStale(before, now, ERROR_HINTS.RUN_TIMEOUT);
    if (reaped.length) this.logger.warn({ runIds: reaped }, 'reaped stale runs');
    return reaped;
  }

  start(intervalSeconds: number): void {
    this.timer = setInterval(() => {
      this.sweep().catch((error: unknown) => this.logger.error({ err: error }, 'reaper sweep failed'));
    }, intervalSeconds * 1000);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
