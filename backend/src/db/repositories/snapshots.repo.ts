import { and, desc, eq, gt } from 'drizzle-orm';
import type { Db } from '../client';
import { listingSnapshots, type SnapshotRow } from '../schema';
import type { Executor } from './products.repo';

export type NewSnapshot = Omit<SnapshotRow, 'firstSeenAt' | 'lastSeenAt'>;

export class SnapshotsRepository {
  constructor(private readonly db: Db) {}

  /** Q4: latest snapshot seen after `since` (cache hit). */
  async findFresh(productId: string, since: Date): Promise<SnapshotRow | undefined> {
    const [row] = await this.db
      .select()
      .from(listingSnapshots)
      .where(and(eq(listingSnapshots.productId, productId), gt(listingSnapshots.lastSeenAt, since)))
      .orderBy(desc(listingSnapshots.lastSeenAt))
      .limit(1);
    return row;
  }

  async latestForProduct(productId: string): Promise<SnapshotRow | undefined> {
    const [row] = await this.db
      .select()
      .from(listingSnapshots)
      .where(eq(listingSnapshots.productId, productId))
      .orderBy(desc(listingSnapshots.lastSeenAt))
      .limit(1);
    return row;
  }

  async findById(id: string): Promise<SnapshotRow | undefined> {
    const [row] = await this.db.select().from(listingSnapshots).where(eq(listingSnapshots.id, id)).limit(1);
    return row;
  }

  /** Q5: content-addressed upsert; identical content only bumps last_seen_at. */
  async upsert(tx: Executor, snapshot: NewSnapshot, now: Date): Promise<SnapshotRow> {
    const [row] = await tx
      .insert(listingSnapshots)
      .values({ ...snapshot, firstSeenAt: now, lastSeenAt: now })
      .onConflictDoUpdate({ target: [listingSnapshots.productId, listingSnapshots.contentHash], set: { lastSeenAt: now } })
      .returning();
    return row!;
  }
}
