import { and, desc, eq, inArray, notInArray, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  ConventionPatch,
  ConventionRecord,
  ConventionScanRecord,
  ConventionsRepositoryPort,
  NewConvention,
  ScanResultPatch,
  Tx,
  UnitOfWork,
} from './ports.js';
import { toConventionRecord, toScanRecord } from './mappers.js';

/**
 * Conventions data-access: the `conventions` and `convention_scans` tables.
 * Every candidate query is workspace-scoped. Scans are read by id only from
 * the job handler, whose payload came from an authenticated enqueue.
 */
export class ConventionsRepository implements ConventionsRepositoryPort, UnitOfWork {
  constructor(private db: Db) {}

  /** Unit of work: the tx handle is a Drizzle transaction, opaque to the service. */
  run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction((tx) => fn(tx));
  }

  /** The caller's transaction when given, else the pool. */
  private q(tx?: Tx): Db {
    return (tx as Db | undefined) ?? this.db;
  }

  /** Candidates with the skill they link to (left join, workspace-scoped). */
  private async select(where: SQL | undefined): Promise<ConventionRecord[]> {
    const rows = await this.db
      .select({
        c: t.conventions,
        skill: { id: t.skills.id, name: t.skills.name, version: t.skills.version },
      })
      .from(t.conventions)
      .leftJoin(t.skills, eq(t.conventions.skillId, t.skills.id))
      .where(where)
      .orderBy(desc(t.conventions.confidence), desc(t.conventions.createdAt));
    return rows.map((r) => toConventionRecord(r.c, r.skill));
  }

  async listForRepo(workspaceId: string, repoId: string): Promise<ConventionRecord[]> {
    return this.select(and(eq(t.conventions.workspaceId, workspaceId), eq(t.conventions.repoId, repoId)));
  }

  async listByIds(workspaceId: string, ids: string[]): Promise<ConventionRecord[]> {
    if (ids.length === 0) return [];
    const rows = await this.select(
      and(eq(t.conventions.workspaceId, workspaceId), inArray(t.conventions.id, ids)),
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    return ids.flatMap((id) => {
      const r = byId.get(id);
      return r ? [r] : [];
    });
  }

  async update(
    workspaceId: string,
    id: string,
    patch: ConventionPatch,
  ): Promise<ConventionRecord | undefined> {
    const c = t.conventions;
    // Changed content → the linked skill no longer holds this text.
    const contentChanged = [
      patch.rule !== undefined ? sql`${c.rule} is distinct from ${patch.rule}` : null,
      patch.rationale !== undefined ? sql`${c.rationale} is distinct from ${patch.rationale}` : null,
      patch.category !== undefined ? sql`${c.category} is distinct from ${patch.category}` : null,
    ].filter((x): x is SQL => x !== null);
    const [row] = await this.db
      .update(c)
      .set({
        ...(patch.rule !== undefined ? { rule: patch.rule } : {}),
        ...(patch.rationale !== undefined ? { rationale: patch.rationale } : {}),
        ...(patch.category !== undefined ? { category: patch.category } : {}),
        ...(patch.status !== undefined
          ? { status: patch.status, accepted: patch.status === 'accepted' }
          : {}),
        ...(contentChanged.length > 0
          ? { skillId: sql`case when ${sql.join(contentChanged, sql` or `)} then null else ${c.skillId} end` }
          : {}),
        // DB clock, like the column default (server/INSIGHTS.md).
        updatedAt: sql`now()`,
      })
      .where(and(eq(c.workspaceId, workspaceId), eq(c.id, id)))
      .returning({ id: c.id });
    if (!row) return undefined;
    const [rec] = await this.listByIds(workspaceId, [row.id]);
    return rec;
  }

  async linkToSkill(
    workspaceId: string,
    repoId: string,
    skillId: string,
    candidateIds: string[],
    outer?: Tx,
  ): Promise<void> {
    const c = t.conventions;
    const inRepo = and(eq(c.workspaceId, workspaceId), eq(c.repoId, repoId));
    // Inside a caller's transaction this nests as a savepoint.
    await this.q(outer).transaction(async (tx) => {
      await tx
        .update(c)
        .set({ skillId: null })
        .where(
          and(
            inRepo,
            eq(c.skillId, skillId),
            candidateIds.length > 0 ? notInArray(c.id, candidateIds) : undefined,
          ),
        );
      if (candidateIds.length > 0) {
        await tx.update(c).set({ skillId }).where(and(inRepo, inArray(c.id, candidateIds)));
      }
    });
  }

  /**
   * Replace this repo's PENDING candidates with a fresh scan's results, in one
   * transaction so the board never shows a half-replaced list. Accepted and
   * rejected rows survive untouched.
   */
  async replacePending(
    workspaceId: string,
    repoId: string,
    scanId: string,
    rows: NewConvention[],
    outer?: Tx,
  ): Promise<void> {
    await this.q(outer).transaction(async (tx) => {
      await tx
        .delete(t.conventions)
        .where(
          and(
            eq(t.conventions.workspaceId, workspaceId),
            eq(t.conventions.repoId, repoId),
            eq(t.conventions.status, 'pending'),
          ),
        );
      if (rows.length === 0) return;
      await tx.insert(t.conventions).values(
        rows.map((c) => ({
          workspaceId,
          repoId,
          scanId,
          category: c.category,
          rule: c.rule,
          rationale: c.rationale,
          evidencePath: c.evidencePath,
          evidenceLine: c.evidenceLine,
          evidenceSnippet: c.evidenceSnippet,
          confidence: c.confidence,
          status: 'pending' as const,
          accepted: false,
        })),
      );
    });
  }

  async createScan(workspaceId: string, repoId: string): Promise<ConventionScanRecord> {
    const [row] = await this.db
      .insert(t.conventionScans)
      .values({ workspaceId, repoId, status: 'queued' })
      .returning();
    return toScanRecord(row!);
  }

  async getScan(scanId: string): Promise<ConventionScanRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(t.conventionScans)
      .where(eq(t.conventionScans.id, scanId));
    return row ? toScanRecord(row) : undefined;
  }

  async latestScan(workspaceId: string, repoId: string): Promise<ConventionScanRecord | undefined> {
    const [row] = await this.db
      .select()
      .from(t.conventionScans)
      .where(
        and(eq(t.conventionScans.workspaceId, workspaceId), eq(t.conventionScans.repoId, repoId)),
      )
      .orderBy(desc(t.conventionScans.createdAt))
      .limit(1);
    return row ? toScanRecord(row) : undefined;
  }

  async updateScan(
    scanId: string,
    patch: ScanResultPatch & { jobId?: string },
    tx?: Tx,
  ): Promise<void> {
    const { finished, ...rest } = patch;
    const set = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined));
    await this.q(tx)
      .update(t.conventionScans)
      .set({ ...set, ...(finished ? { finishedAt: sql`now()` } : {}) })
      .where(eq(t.conventionScans.id, scanId));
  }
}
