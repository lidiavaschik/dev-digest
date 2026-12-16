import type {
  ConventionCandidate,
  ConventionScan,
  ConventionSkillDraft,
  ConventionsBoard,
  RepoRef,
  SaveConventionSkillInput,
  SaveConventionSkillResult,
  UpdateConventionInput,
} from '@devdigest/shared';
import { NotFoundError, ValidationError } from '../../platform/errors.js';
import type {
  ConventionsRepositoryPort,
  ExtractionModel,
  FileReader,
  JobQueue,
  NewConvention,
  RepoLookup,
  ConventionScanRecord,
  RepoSummary,
  SampleSource,
  SkillWriter,
  UnitOfWork,
} from './ports.js';
import {
  buildSkillBody,
  dedupeCandidates,
  renderSamples,
  ruleKey,
  safeRepoPath,
  skillDescription,
  toCandidateDto,
  toSampledFile,
  toScanDto,
  verifyCandidate,
  type SampledFile,
} from './helpers.js';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompt.js';
import {
  CONFIG_SAMPLE_PATHS,
  CONVENTIONS_SKILL_NAME,
  EXTRACT_JOB_KIND,
  MAX_REJECTED_IN_PROMPT,
  MAX_SAMPLE_CHARS,
  NOTHING_TO_SAMPLE,
  REPO_CLONE_FAILED_PREFIX,
  REPO_NOT_CLONED,
  RE_EXTRACTED_MESSAGE,
  SCAN_DEADLINE_MS,
  SCAN_INTERRUPTED,
  SCAN_TIMED_OUT,
  STALE_SCAN_MS,
  TOP_CODE_SAMPLES,
} from './constants.js';

export interface ConventionsServiceDeps {
  repo: ConventionsRepositoryPort;
  repos: RepoLookup;
  samples: SampleSource;
  files: FileReader;
  model: ExtractionModel;
  jobs: JobQueue;
  skills: SkillWriter;
  /** Transaction boundary for use cases that write more than one table. */
  uow: UnitOfWork;
  /** Overridable for tests. */
  scanDeadlineMs?: number;
  now?: () => number;
}

class ScanDeadlineError extends Error {}

/** Payload of an EXTRACT_JOB_KIND job. */
export interface ExtractJobPayload {
  scanId: string;
}

/**
 * Conventions Extractor.
 *
 * Three stages, and only the middle one is a model:
 *   1. SAMPLE  — code picks the files (configs + repo-intel's top-ranked
 *                source files). The model never browses the repo.
 *   2. PROPOSE — one cheap structured call over that sample. Candidates are
 *                proposals with a citation, nothing more.
 *   3. VERIFY  — code re-reads the cited file and drops any candidate whose
 *                snippet is not really there (see helpers.verifyCandidate).
 *
 * A scan runs as a background job (`startScan` enqueues, `runScan` is the
 * handler); the UI polls the scan row. Survivors are persisted as `pending`
 * for the user to accept or reject; accepted rules become a skill linked to
 * an agent through the Skills Lab / Agents (L02) use cases.
 */
export class ConventionsService {
  constructor(private deps: ConventionsServiceDeps) {}

  private async mustGetRepo(workspaceId: string, repoId: string): Promise<RepoSummary> {
    const repo = await this.deps.repos.getById(workspaceId, repoId);
    if (!repo) throw new NotFoundError('Repository not found');
    return repo;
  }

  async board(workspaceId: string, repoId: string): Promise<ConventionsBoard> {
    await this.mustGetRepo(workspaceId, repoId);
    const [rows, scan] = await Promise.all([
      this.deps.repo.listForRepo(workspaceId, repoId),
      this.settledLatestScan(workspaceId, repoId),
    ]);
    return { candidates: rows.map(toCandidateDto), last_scan: scan ? toScanDto(scan) : null };
  }

  async latestScan(workspaceId: string, repoId: string): Promise<ConventionScan | null> {
    await this.mustGetRepo(workspaceId, repoId);
    const scan = await this.settledLatestScan(workspaceId, repoId);
    return scan ? toScanDto(scan) : null;
  }

  /**
   * The latest scan, with an abandoned one (queued/running far past any
   * deadline — the process died mid-scan) settled as failed, so the UI stops
   * polling and a re-scan is allowed.
   */
  private async settledLatestScan(
    workspaceId: string,
    repoId: string,
  ): Promise<ConventionScanRecord | undefined> {
    const scan = await this.deps.repo.latestScan(workspaceId, repoId);
    if (!scan || (scan.status !== 'queued' && scan.status !== 'running')) return scan;
    const now = this.deps.now?.() ?? Date.now();
    if (now - scan.createdAt.getTime() < STALE_SCAN_MS) return scan;
    await this.deps.repo.updateScan(scan.id, { status: 'failed', error: SCAN_INTERRUPTED, finished: true });
    return this.deps.repo.getScan(scan.id);
  }

  /**
   * Queue a scan. Idempotent while one is in flight: a second click (or a
   * second tab) gets the running scan back instead of paying for another call.
   */
  async startScan(workspaceId: string, repoId: string): Promise<ConventionScan> {
    await this.mustGetRepo(workspaceId, repoId);
    const latest = await this.settledLatestScan(workspaceId, repoId);
    if (latest && (latest.status === 'queued' || latest.status === 'running')) {
      return toScanDto(latest);
    }
    const scan = await this.deps.repo.createScan(workspaceId, repoId);
    try {
      const payload: ExtractJobPayload = { scanId: scan.id };
      const job = await this.deps.jobs.enqueue(workspaceId, EXTRACT_JOB_KIND, payload);
      await this.deps.repo.updateScan(scan.id, { status: 'queued', jobId: job.id });
    } catch (err) {
      await this.deps.repo.updateScan(scan.id, {
        status: 'failed',
        error: (err as Error).message,
        finished: true,
      });
    }
    const fresh = await this.deps.repo.getScan(scan.id);
    return toScanDto(fresh ?? scan);
  }

  /**
   * Job handler body. Never throws for an expected failure (nothing to sample,
   * provider error): it records the error on the scan row so the UI can show
   * it, and returning normally keeps the JobRunner from retrying a paid call.
   */
  async runScan(payload: ExtractJobPayload): Promise<void> {
    const scan = await this.deps.repo.getScan(payload.scanId);
    if (!scan || scan.status === 'done' || scan.status === 'failed') return;
    await this.deps.repo.updateScan(scan.id, { status: 'running' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ScanDeadlineError()), this.deps.scanDeadlineMs ?? SCAN_DEADLINE_MS);
    });
    try {
      await Promise.race([this.extract(scan.id, scan.workspaceId, scan.repoId), deadline]);
    } catch (err) {
      const error = err instanceof ScanDeadlineError ? SCAN_TIMED_OUT : (err as Error).message;
      await this.deps.repo.updateScan(scan.id, {
        status: 'failed',
        error: error || 'Extraction failed',
        finished: true,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async extract(scanId: string, workspaceId: string, repoId: string): Promise<void> {
    const repo = await this.mustGetRepo(workspaceId, repoId);
    const ref: RepoRef = { owner: repo.owner, name: repo.name };

    const files = await this.sample(repoId, ref);
    if (files.length === 0) throw new ValidationError(await this.whyNothingToSample(workspaceId, repo));

    const { text, included } = renderSamples(files, MAX_SAMPLE_CHARS);
    // Only files that actually reached the prompt may be cited.
    const byPath = new Map(included.map((f) => [f.path, f]));
    const sampledPaths = included.map((f) => f.path);

    const existing = await this.deps.repo.listForRepo(workspaceId, repoId);
    const rejected = existing
      .filter((r) => r.status === 'rejected')
      .slice(0, MAX_REJECTED_IN_PROMPT)
      .map((r) => r.rule);

    const result = await this.deps.model.extract(workspaceId, [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: buildUserPrompt(repo.fullName, text, sampledPaths, rejected) },
    ]);

    const proposed = result.data.candidates;
    const verified: NewConvention[] = [];
    let ungrounded = 0;
    for (const raw of proposed) {
      const check = verifyCandidate(byPath, raw);
      if (check.ok) verified.push(check.candidate);
      else ungrounded += 1;
    }
    verified.sort((a, b) => b.confidence - a.confidence);

    // Rules the user already ruled on stay ruled on: a re-scan must not
    // re-propose something accepted (it is already in a skill) or rejected.
    const decided = existing.filter((r) => r.status !== 'pending').map((r) => ruleKey(r.rule));
    const { kept, dropped } = dedupeCandidates(verified, decided);

    // The deadline may have fired while the model was still answering; a late
    // result must not overwrite the failure the user has already been shown.
    const current = await this.deps.repo.getScan(scanId);
    if (current?.status !== 'running') return;

    // One boundary: the new candidates and the scan's 'done' land together, so
    // a failure can't leave replaced candidates under a scan still 'running'.
    await this.deps.uow.run(async (tx) => {
      await this.deps.repo.replacePending(workspaceId, repoId, scanId, kept, tx);
      await this.deps.repo.updateScan(
        scanId,
        {
          status: 'done',
          model: result.model,
          costUsd: result.costUsd,
          sampledFiles: sampledPaths,
          proposed: proposed.length,
          droppedUngrounded: ungrounded,
          droppedDuplicate: dropped,
          error: null,
          finished: true,
        },
        tx,
      );
    });
  }

  /**
   * Stage 1 — pick and read the sample, entirely in code.
   *
   * Configs come first (they state conventions outright and are cheap), then
   * repo-intel's top-ranked source files, which already exclude tests, configs
   * and migrations. A file that cannot be read is skipped rather than fatal:
   * `CONFIG_SAMPLE_PATHS` is a wish-list, and most repos have only a few of them.
   */
  /** Empty sample → name the cause: a failed clone, a clone still pending, or no index yet. */
  private async whyNothingToSample(workspaceId: string, repo: RepoSummary): Promise<string> {
    if (repo.clonePath) return NOTHING_TO_SAMPLE;
    const cloneError = await this.deps.repos.latestCloneError(workspaceId, repo.id);
    return cloneError ? REPO_CLONE_FAILED_PREFIX + cloneError : REPO_NOT_CLONED;
  }

  private async sample(repoId: string, ref: RepoRef): Promise<SampledFile[]> {
    const codePaths = await this.deps.samples
      .getConventionSamples(repoId, TOP_CODE_SAMPLES)
      .catch(() => [] as string[]);
    const files: SampledFile[] = [];
    const seen = new Set<string>();
    for (const candidate of [...CONFIG_SAMPLE_PATHS, ...codePaths]) {
      const path = safeRepoPath(candidate);
      if (!path || seen.has(path)) continue;
      seen.add(path);
      let raw: string;
      try {
        raw = await this.deps.files.readFile(ref, path);
      } catch {
        continue; // not in this repo (config wish-list) or unreadable — skip
      }
      if (!raw.trim()) continue;
      files.push(toSampledFile(path, raw));
    }
    return files;
  }

  async update(
    workspaceId: string,
    id: string,
    patch: UpdateConventionInput,
  ): Promise<ConventionCandidate> {
    const row = await this.deps.repo.update(workspaceId, id, patch);
    if (!row) throw new NotFoundError('Convention not found');
    return toCandidateDto(row);
  }

  /**
   * Build a skill draft from the selected (or all accepted) candidates.
   * Persists NOTHING — the user edits it in the modal and saves via `saveSkill`,
   * the same preview-then-confirm flow skill import uses.
   */
  async skillDraft(
    workspaceId: string,
    repoId: string,
    ids?: string[],
  ): Promise<ConventionSkillDraft> {
    const repo = await this.mustGetRepo(workspaceId, repoId);
    const rows = ids?.length
      ? (await this.deps.repo.listByIds(workspaceId, ids)).filter((r) => r.repoId === repoId)
      : (await this.deps.repo.listForRepo(workspaceId, repoId)).filter((r) => r.status === 'accepted');
    if (rows.length === 0) {
      throw new ValidationError('Accept at least one convention before creating a skill');
    }
    const existing = await this.deps.skills.findByName(workspaceId, CONVENTIONS_SKILL_NAME);
    return {
      name: CONVENTIONS_SKILL_NAME,
      description: skillDescription(rows.length, repo.fullName),
      type: 'convention',
      body: buildSkillBody(CONVENTIONS_SKILL_NAME, repo.fullName, rows),
      candidate_ids: rows.map((r) => r.id),
      existing_skill_id: existing?.id ?? null,
      existing_version: existing?.version ?? null,
    };
  }

  /**
   * Save the edited draft. A skill with the same name is updated (a new
   * version, history kept) instead of colliding on the unique name; then the
   * skill is linked to the chosen agent additively, so the agent keeps its
   * other skills. The agent is checked first so a bad id writes nothing.
   */
  async saveSkill(
    workspaceId: string,
    repoId: string,
    input: SaveConventionSkillInput,
  ): Promise<SaveConventionSkillResult> {
    await this.mustGetRepo(workspaceId, repoId);
    if (input.agent_id && !(await this.deps.skills.agentExists(workspaceId, input.agent_id))) {
      throw new NotFoundError('Agent not found');
    }
    const content = {
      name: input.name,
      description: input.description,
      type: input.type,
      body: input.body,
      enabled: input.enabled,
    };
    const existing = await this.deps.skills.findByName(workspaceId, input.name);
    // One boundary: skill write, agent link and candidate links commit or roll
    // back together — a failed link must not leave an orphan skill version.
    const skill = await this.deps.uow.run(async (tx) => {
      const saved = existing
        ? await this.deps.skills.update(
            workspaceId,
            existing.id,
            { ...content, message: input.message?.trim() || RE_EXTRACTED_MESSAGE },
            tx,
          )
        : await this.deps.skills.create(workspaceId, { ...content, message: input.message }, tx);

      if (input.agent_id) {
        const linked = await this.deps.skills.linkToAgent(workspaceId, input.agent_id, saved.id, tx);
        if (!linked) throw new NotFoundError('Agent not found');
      }
      // Remember what went in, so the board can tell "already in the skill" from
      // "new since the last save" (and Create skill has nothing to do until then).
      await this.deps.repo.linkToSkill(workspaceId, repoId, saved.id, input.candidate_ids, tx);
      return saved;
    });
    return { skill, created: !existing, linked_agent_id: input.agent_id };
  }
}
