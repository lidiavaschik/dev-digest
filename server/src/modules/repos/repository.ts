import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import { CLONE_JOB_KIND } from './constants.js';
import { describeCloneError } from './helpers.js';

/**
 * F1 — repos data-access layer. The ONLY place that touches the `repos`
 * table. Every query is scoped by `workspaceId` (tenancy guard).
 */

export type RepoRow = typeof t.repos.$inferSelect;

export interface InsertRepo {
  workspaceId: string;
  owner: string;
  name: string;
  fullName: string;
  createdBy: string;
}

export class RepoRepository {
  constructor(private db: Db) {}

  /** Find a repo in a workspace by its `owner/name` full name (dedupe on add). */
  async findByFullName(workspaceId: string, fullName: string): Promise<RepoRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.fullName, fullName)));
    return row;
  }

  async list(workspaceId: string): Promise<RepoRow[]> {
    return this.db.select().from(t.repos).where(eq(t.repos.workspaceId, workspaceId));
  }

  async getById(workspaceId: string, id: string): Promise<RepoRow | undefined> {
    const [row] = await this.db
      .select()
      .from(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, id)));
    return row;
  }

  async insert(values: InsertRepo): Promise<RepoRow> {
    const [row] = await this.db
      .insert(t.repos)
      .values({
        workspaceId: values.workspaceId,
        owner: values.owner,
        name: values.name,
        fullName: values.fullName,
        createdBy: values.createdBy,
      })
      .returning();
    return row!;
  }

  /**
   * Look up the workspace owning a repo (by repo id, no tenancy scope —
   * the JobRunner's `runCloneJob` is the only caller and it already trusted
   * the payload that came out of an authenticated `add()`). Returns null
   * if the repo was deleted before the followup ran.
   */
  async workspaceIdFor(repoId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ workspaceId: t.repos.workspaceId })
      .from(t.repos)
      .where(eq(t.repos.id, repoId));
    return row?.workspaceId ?? null;
  }

  /** Persist the clone path and bump `last_polled_at` once a clone job completes. */
  async updateClonePath(repoId: string, clonePath: string): Promise<void> {
    await this.db
      .update(t.repos)
      .set({ clonePath, lastPolledAt: new Date() })
      .where(eq(t.repos.id, repoId));
  }

  /**
   * Why each repo's LATEST clone job failed, as a user-facing message — keyed
   * by repo id. A repo whose latest clone is queued/running/done is absent, so
   * a successful Refresh clears the error. Pass `repoId` to look up just one.
   */
  async cloneFailures(workspaceId: string, repoId?: string): Promise<Map<string, string>> {
    const jobRepoId = sql<string>`${t.jobs.payload}->>'repoId'`;
    const rows = await this.db
      .selectDistinctOn([jobRepoId], { repoId: jobRepoId, status: t.jobs.status, error: t.jobs.error })
      .from(t.jobs)
      .where(
        and(
          eq(t.jobs.workspaceId, workspaceId),
          eq(t.jobs.kind, CLONE_JOB_KIND),
          repoId ? sql`${jobRepoId} = ${repoId}` : undefined,
        ),
      )
      .orderBy(jobRepoId, desc(t.jobs.scheduledAt));
    const out = new Map<string, string>();
    for (const r of rows) {
      if (r.repoId && r.status === 'failed') out.set(r.repoId, describeCloneError(r.error));
    }
    return out;
  }

  /** The latest clone failure for one repo (user-facing), or null. */
  async latestCloneError(workspaceId: string, repoId: string): Promise<string | null> {
    return (await this.cloneFailures(workspaceId, repoId)).get(repoId) ?? null;
  }

  async remove(workspaceId: string, id: string): Promise<boolean> {
    const deleted = await this.db
      .delete(t.repos)
      .where(and(eq(t.repos.workspaceId, workspaceId), eq(t.repos.id, id)))
      .returning({ id: t.repos.id });
    return deleted.length > 0;
  }
}
