import { createHash } from 'node:crypto';
import { v7 as uuidv7 } from 'uuid';

export interface Clock {
  now(): Date;
}
export const systemClock: Clock = { now: () => new Date() };

export interface IdGenerator {
  next(): string;
}
export const uuidV7Generator: IdGenerator = { next: () => uuidv7() };

export const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');

export const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
