/**
 * Ports for the Conventions Extractor — what ConventionsService depends on.
 * Plain TypeScript over contracts: no Drizzle, no Fastify, no Container. The
 * records are the service's own view of persistence; mappers.ts maps rows onto
 * them, and routes.ts wires each port from `container.*`.
 */
import type {
  ChatMessage,
  ConventionCategory,
  ConventionScanStatus,
  ConventionStatus,
  RepoRef,
  Skill,
  SkillType,
} from '@devdigest/shared';
import type { Extraction } from './prompt.js';

/** Opaque transaction handle — only the repositories know what it is. */
export type Tx = unknown;

/** Transaction boundary owned by the use case (onion rule 8). */
export interface UnitOfWork {
  run<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
}

export interface ConventionRecord {
  id: string;
  workspaceId: string;
  repoId: string | null;
  category: ConventionCategory;
  rule: string;
  rationale: string | null;
  evidencePath: string | null;
  evidenceLine: number | null;
  evidenceSnippet: string | null;
  confidence: number | null;
  status: ConventionStatus;
  createdAt: Date;
  /** The skill this candidate is in (see `conventions.skill_id`), or null. */
  skill: { id: string; name: string; version: number } | null;
}

export interface ConventionScanRecord {
  id: string;
  workspaceId: string;
  repoId: string;
  status: ConventionScanStatus;
  model: string | null;
  costUsd: number | null;
  sampledFiles: string[];
  proposed: number;
  droppedUngrounded: number;
  droppedDuplicate: number;
  error: string | null;
  createdAt: Date;
  finishedAt: Date | null;
}

/** A candidate that passed the evidence gate, ready to persist as `pending`. */
export interface NewConvention {
  category: ConventionCategory;
  rule: string;
  rationale: string | null;
  evidencePath: string;
  evidenceLine: number;
  evidenceSnippet: string;
  confidence: number;
}

export interface ConventionPatch {
  rule?: string;
  rationale?: string | null;
  category?: ConventionCategory;
  status?: ConventionStatus;
}

export interface ScanResultPatch {
  status: ConventionScanStatus;
  model?: string | null;
  costUsd?: number | null;
  sampledFiles?: string[];
  proposed?: number;
  droppedUngrounded?: number;
  droppedDuplicate?: number;
  error?: string | null;
  finished?: boolean;
}

export interface ConventionsRepositoryPort {
  /** Highest confidence first. */
  listForRepo(workspaceId: string, repoId: string): Promise<ConventionRecord[]>;
  /** In the order of `ids`; unknown / foreign ids are skipped. */
  listByIds(workspaceId: string, ids: string[]): Promise<ConventionRecord[]>;
  /**
   * Apply a triage/edit patch. A CONTENT change (rule, rationale or category
   * actually different) also clears the skill link: the skill holds the old text.
   */
  update(workspaceId: string, id: string, patch: ConventionPatch): Promise<ConventionRecord | undefined>;
  /**
   * After a save: `candidateIds` now point at `skillId`; any other candidate of
   * the repo that pointed at it (deselected, rejected) is unlinked.
   */
  linkToSkill(
    workspaceId: string,
    repoId: string,
    skillId: string,
    candidateIds: string[],
    tx?: Tx,
  ): Promise<void>;
  /** Atomically replace the repo's `pending` rows; accepted/rejected survive. */
  replacePending(
    workspaceId: string,
    repoId: string,
    scanId: string,
    rows: NewConvention[],
    tx?: Tx,
  ): Promise<void>;

  createScan(workspaceId: string, repoId: string): Promise<ConventionScanRecord>;
  getScan(scanId: string): Promise<ConventionScanRecord | undefined>;
  latestScan(workspaceId: string, repoId: string): Promise<ConventionScanRecord | undefined>;
  updateScan(scanId: string, patch: ScanResultPatch & { jobId?: string }, tx?: Tx): Promise<void>;
}

/** The repo row fields the extractor needs; workspace-scoped lookup. */
export interface RepoSummary {
  id: string;
  owner: string;
  name: string;
  fullName: string;
  /** Local checkout path; null until a clone job succeeds. */
  clonePath: string | null;
}
export interface RepoLookup {
  getById(workspaceId: string, repoId: string): Promise<RepoSummary | undefined>;
  /** Why the repo's latest clone job failed (user-facing), or null. */
  latestCloneError(workspaceId: string, repoId: string): Promise<string | null>;
}

/** repo-intel's rank-ordered sample (paths only). */
export interface SampleSource {
  getConventionSamples(repoId: string, n: number): Promise<string[]>;
}

/** Reads a file from the repo's local clone (GitClient). */
export interface FileReader {
  readFile(repo: RepoRef, path: string): Promise<string>;
}

/**
 * One structured extraction call. The implementation resolves the workspace's
 * `conventions` feature model and the provider — the service never sees either.
 */
export interface ExtractionModel {
  extract(
    workspaceId: string,
    messages: ChatMessage[],
  ): Promise<{ data: Extraction; model: string; costUsd: number | null }>;
}

export interface JobQueue {
  enqueue(workspaceId: string, kind: string, payload: unknown): Promise<{ id: string }>;
}

export interface SkillDraftTarget {
  id: string;
  version: number;
}

/**
 * The slice of Skills Lab + Agents (L02) the extractor writes through. Write
 * methods take the caller's `tx` so a save commits or rolls back as a whole.
 */
export interface SkillWriter {
  findByName(workspaceId: string, name: string): Promise<SkillDraftTarget | undefined>;
  create(
    workspaceId: string,
    input: { name: string; description: string; type: SkillType; body: string; enabled: boolean; message?: string },
    tx?: Tx,
  ): Promise<Skill>;
  update(
    workspaceId: string,
    id: string,
    patch: { name: string; description: string; type: SkillType; body: string; enabled: boolean; message?: string },
    tx?: Tx,
  ): Promise<Skill>;
  agentExists(workspaceId: string, agentId: string): Promise<boolean>;
  /**
   * Additively link the skill to an agent (no-op when already linked). Returns
   * false when the agent is not in the workspace.
   */
  linkToAgent(workspaceId: string, agentId: string, skillId: string, tx?: Tx): Promise<boolean>;
}
