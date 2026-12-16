import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  doublePrecision,
  boolean,
  integer,
  vector,
  index,
} from 'drizzle-orm/pg-core';
import { now } from './_shared';
import { workspaces } from './core';
import { repos } from './repos';
import { skills } from './skills';

// ============================================================ Knowledge / RAG

export const memory = pgTable(
  'memory',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id').references(() => repos.id, { onDelete: 'cascade' }),
    scope: text('scope', { enum: ['repo', 'global', 'team'] }).notNull(),
    kind: text('kind', {
      enum: ['decision', 'convention', 'preference', 'fact', 'learning'],
    }).notNull(),
    content: text('content').notNull(),
    embedding: vector('embedding', { dimensions: 1536 }),
    confidence: doublePrecision('confidence'),
    sources: jsonb('sources'),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => ({ wsIdx: index('memory_ws_idx').on(t.workspaceId) }),
);

export const CONVENTION_CATEGORIES = [
  'naming',
  'structure',
  'errors',
  'testing',
  'imports',
  'typing',
  'api',
  'general',
] as const;
export const CONVENTION_STATUSES = ['pending', 'accepted', 'rejected'] as const;
export const CONVENTION_SCAN_STATUSES = ['queued', 'running', 'done', 'failed'] as const;

/**
 * One Conventions Extractor run over a repo (L02 homework). Drives the UI's
 * polling and the "detected from N sample files · last scan …" header; the
 * extraction itself runs as a `conventions.extract` job.
 */
export const conventionScans = pgTable(
  'convention_scans',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id')
      .notNull()
      .references(() => repos.id, { onDelete: 'cascade' }),
    status: text('status', { enum: CONVENTION_SCAN_STATUSES }).notNull().default('queued'),
    jobId: uuid('job_id'),
    model: text('model'),
    costUsd: doublePrecision('cost_usd'),
    sampledFiles: jsonb('sampled_files').$type<string[]>().notNull().default([]),
    proposed: integer('proposed').notNull().default(0),
    droppedUngrounded: integer('dropped_ungrounded').notNull().default(0),
    droppedDuplicate: integer('dropped_duplicate').notNull().default(0),
    error: text('error'),
    createdAt: now(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => ({ repoCreatedIdx: index('convention_scans_repo_created_idx').on(t.repoId, t.createdAt) }),
);

export const conventions = pgTable(
  'conventions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    repoId: uuid('repo_id').references(() => repos.id, { onDelete: 'cascade' }),
    rule: text('rule').notNull(),
    evidencePath: text('evidence_path'),
    evidenceSnippet: text('evidence_snippet'),
    confidence: doublePrecision('confidence'),
    /** Legacy flag, kept in sync with `status === 'accepted'`. */
    accepted: boolean('accepted').notNull().default(false),
    category: text('category', { enum: CONVENTION_CATEGORIES }).notNull().default('general'),
    rationale: text('rationale'),
    /** 1-based line of `evidence_snippet` in `evidence_path`, verified in code. */
    evidenceLine: integer('evidence_line'),
    status: text('status', { enum: CONVENTION_STATUSES }).notNull().default('pending'),
    scanId: uuid('scan_id').references(() => conventionScans.id, { onDelete: 'set null' }),
    /**
     * The skill this candidate was last saved into, as it reads now. Cleared
     * when its rule is edited afterwards; deleting the skill frees it.
     */
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'set null' }),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ repoCreatedIdx: index('conventions_repo_created_idx').on(t.repoId, t.createdAt) }),
);
