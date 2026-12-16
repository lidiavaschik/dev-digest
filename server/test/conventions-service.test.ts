import { describe, it, expect, beforeEach } from 'vitest';
import type { ChatMessage, Skill } from '@devdigest/shared';
import { ConventionsService } from '../src/modules/conventions/service.js';
import type {
  ConventionRecord,
  ConventionScanRecord,
  ConventionsRepositoryPort,
  SkillWriter,
} from '../src/modules/conventions/ports.js';
import type { Extraction } from '../src/modules/conventions/prompt.js';
import {
  NOTHING_TO_SAMPLE,
  REPO_CLONE_FAILED_PREFIX,
  REPO_NOT_CLONED,
  SCAN_INTERRUPTED,
  SCAN_TIMED_OUT,
  STALE_SCAN_MS,
} from '../src/modules/conventions/constants.js';

/**
 * ConventionsService over in-memory ports — the scan lifecycle (queue → run →
 * done/failed), the evidence gate wired into it, and skill save. Hermetic: no
 * Postgres, no model, no filesystem.
 */

const WS = 'ws-1';
const REPO = { id: 'repo-1', owner: 'acme', name: 'billing', fullName: 'acme/billing', clonePath: '/clones/acme/billing' as string | null };
const USERS_TS = [
  'export async function getUser(id: string) {',
  '  const user = await db.users.find(id);',
  '  if (!user) throw new NotFoundError("User not found");',
  '  return user;',
  '}',
].join('\n');

function candidate(over: Partial<Extraction['candidates'][number]> = {}) {
  return {
    rule: 'Throw NotFoundError for a missing row',
    rationale: 'Callers rely on the throw.',
    evidence_path: 'src/users.ts',
    evidence_line: 3,
    evidence_snippet: '  if (!user) throw new NotFoundError("User not found");',
    category: 'errors' as const,
    occurrences: 3,
    confidence: 0.8,
    ...over,
  };
}

class MemRepo implements ConventionsRepositoryPort {
  rows: ConventionRecord[] = [];
  scans: (ConventionScanRecord & { jobId?: string })[] = [];
  private n = 0;
  async listForRepo(ws: string, repoId: string) {
    return this.rows
      .filter((r) => r.workspaceId === ws && r.repoId === repoId)
      .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0));
  }
  async listByIds(ws: string, ids: string[]) {
    return ids.flatMap((id) => this.rows.filter((r) => r.id === id && r.workspaceId === ws));
  }
  async update(ws: string, id: string, patch: Partial<ConventionRecord>) {
    const r = this.rows.find((x) => x.id === id && x.workspaceId === ws);
    if (!r) return undefined;
    Object.assign(r, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    return r;
  }
  async replacePending(ws: string, repoId: string, _scanId: string, rows: Parameters<ConventionsRepositoryPort['replacePending']>[3]) {
    this.rows = this.rows.filter((r) => !(r.workspaceId === ws && r.repoId === repoId && r.status === 'pending'));
    for (const c of rows) {
      this.rows.push({ ...c, id: `c${++this.n}`, workspaceId: ws, repoId, status: 'pending', createdAt: new Date(), skill: null });
    }
  }
  links: { skillId: string; ids: string[] }[] = [];
  async linkToSkill(_ws: string, _repoId: string, skillId: string, ids: string[]) {
    this.links.push({ skillId, ids });
  }
  async createScan(ws: string, repoId: string) {
    const s: ConventionScanRecord = {
      id: `s${++this.n}`, workspaceId: ws, repoId, status: 'queued', model: null, costUsd: null,
      sampledFiles: [], proposed: 0, droppedUngrounded: 0, droppedDuplicate: 0, error: null,
      createdAt: new Date(Date.now() + this.n), finishedAt: null,
    };
    this.scans.push(s);
    return { ...s };
  }
  async getScan(id: string) {
    const s = this.scans.find((x) => x.id === id);
    return s ? { ...s } : undefined;
  }
  async latestScan(ws: string, repoId: string) {
    const s = this.scans.filter((x) => x.workspaceId === ws && x.repoId === repoId).at(-1);
    return s ? { ...s } : undefined;
  }
  async updateScan(id: string, patch: Record<string, unknown>) {
    const s = this.scans.find((x) => x.id === id)!;
    const { finished, ...rest } = patch;
    Object.assign(s, Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)));
    if (finished) s.finishedAt = new Date();
  }
}

function makeSkill(over: Partial<Skill> = {}): Skill {
  return {
    id: 'sk-1', name: 'repo-conventions', description: '', type: 'convention', source: 'extracted',
    body: 'b', enabled: true, version: 1, evidence_files: null, tokens: 1, agent_count: 0,
    updated_at: new Date().toISOString(), ...over,
  } as Skill;
}

describe('ConventionsService', () => {
  let repo: MemRepo;
  let files: Record<string, string>;
  let extraction: Extraction;
  let modelCalls: ChatMessage[][];
  let modelError: Error | null;
  let enqueued: unknown[];
  let skillCalls: string[];
  let existingSkill: { id: string; version: number } | undefined;
  let agents: Set<string>;
  let modelDelay: Promise<void> | null;
  let clonePath: string | null;
  let cloneError: string | null;
  let now: number;
  let service: ConventionsService;
  /** Transaction log + the tx handle each write received (fake UnitOfWork). */
  let txLog: string[];
  let txSeen: unknown[];
  const TX = { fake: 'tx' };

  beforeEach(() => {
    repo = new MemRepo();
    files = { 'src/users.ts': USERS_TS, 'package.json': '{ "type": "module" }' };
    extraction = { candidates: [candidate()] };
    modelCalls = [];
    modelError = null;
    enqueued = [];
    skillCalls = [];
    existingSkill = undefined;
    agents = new Set(['agent-1']);
    modelDelay = null;
    clonePath = REPO.clonePath;
    cloneError = null;
    now = Date.now();
    txLog = [];
    txSeen = [];
    const skills: SkillWriter = {
      findByName: async () => existingSkill,
      create: async (_ws, input, tx) => {
        skillCalls.push(`create:${input.name}`);
        txSeen.push(tx);
        return makeSkill({ name: input.name });
      },
      update: async (_ws, id, patch, tx) => {
        skillCalls.push(`update:${id}:${patch.message}`);
        txSeen.push(tx);
        return makeSkill({ id, version: 2 });
      },
      agentExists: async (_ws, id) => agents.has(id),
      linkToAgent: async (_ws, agentId, skillId, tx) => {
        skillCalls.push(`link:${agentId}:${skillId}`);
        txSeen.push(tx);
        return agents.has(agentId);
      },
    };
    service = new ConventionsService({
      repo,
      repos: {
        getById: async (ws, id) => (ws === WS && id === REPO.id ? { ...REPO, clonePath } : undefined),
        latestCloneError: async () => cloneError,
      },
      samples: { getConventionSamples: async () => ['src/users.ts', '../escape.ts'] },
      files: {
        readFile: async (_ref, path) => {
          const f = files[path];
          if (f === undefined) throw new Error('ENOENT');
          return f;
        },
      },
      model: {
        extract: async (_ws, messages) => {
          modelCalls.push(messages);
          if (modelDelay) await modelDelay;
          if (modelError) throw modelError;
          return { data: extraction, model: 'cheap-model', costUsd: 0.001 };
        },
      },
      jobs: {
        enqueue: async (_ws, _kind, payload) => {
          enqueued.push(payload);
          return { id: '00000000-0000-0000-0000-000000000001' };
        },
      },
      skills,
      uow: {
        run: async (fn) => {
          txLog.push('begin');
          try {
            const res = await fn(TX);
            txLog.push('commit');
            return res;
          } catch (err) {
            txLog.push('rollback');
            throw err;
          }
        },
      },
      scanDeadlineMs: 50,
      now: () => now,
    });
  });

  it('startScan queues one job and returns the same scan while it is in flight', async () => {
    const a = await service.startScan(WS, REPO.id);
    const b = await service.startScan(WS, REPO.id);
    expect(a.status).toBe('queued');
    expect(b.id).toBe(a.id);
    expect(enqueued).toEqual([{ scanId: a.id }]);
  });

  it('startScan on a repo outside the workspace is a 404', async () => {
    await expect(service.startScan('other-ws', REPO.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('runScan grounds, persists pending candidates and records the counts', async () => {
    extraction = {
      candidates: [
        candidate(),
        candidate({ rule: 'Invented', evidence_snippet: 'return Result.err(new ApiError());' }),
      ],
    };
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });

    const board = await service.board(WS, REPO.id);
    expect(board.candidates.map((c) => c.rule)).toEqual(['Throw NotFoundError for a missing row']);
    expect(board.candidates[0]).toMatchObject({ status: 'pending', evidence_line: 3, accepted: false });
    expect(board.last_scan).toMatchObject({
      status: 'done',
      proposed: 2,
      dropped_ungrounded: 1,
      model: 'cheap-model',
      sampled_files: ['package.json', 'src/users.ts'],
    });
  });

  it('never reads a climbing path from the sample source', async () => {
    const read: string[] = [];
    const orig = files;
    files = new Proxy(orig, { get: (t, p: string) => (read.push(p), t[p]) });
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    expect(read).not.toContain('../escape.ts');
  });

  it('a re-scan keeps decided rows, skips their rules, and feeds rejected ones to the prompt', async () => {
    let scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    const [first] = (await service.board(WS, REPO.id)).candidates;
    await service.update(WS, first!.id, { status: 'rejected' });

    scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });

    const board = await service.board(WS, REPO.id);
    expect(board.candidates).toHaveLength(1);
    expect(board.candidates[0]!.status).toBe('rejected');
    expect(board.last_scan!.dropped_duplicate).toBe(1);
    expect(modelCalls[1]![1]!.content).toContain('ALREADY REJECTED');
    expect(modelCalls[1]![1]!.content).toContain('- Throw NotFoundError for a missing row');
  });

  it('a provider error fails the scan with its message instead of throwing (no paid retry)', async () => {
    modelError = new Error('OpenRouter 429');
    const scan = await service.startScan(WS, REPO.id);
    await expect(service.runScan({ scanId: scan.id })).resolves.toBeUndefined();
    expect(await service.latestScan(WS, REPO.id)).toMatchObject({ status: 'failed', error: 'OpenRouter 429' });
  });

  it('a cloned but unindexed repo fails with an actionable message and no model call', async () => {
    files = {};
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    expect(modelCalls).toHaveLength(0);
    expect((await service.latestScan(WS, REPO.id))!.error).toBe(NOTHING_TO_SAMPLE);
  });

  it('a repo whose clone failed says so, carrying the clone error', async () => {
    files = {};
    clonePath = null;
    cloneError = 'GitHub refused access to this repository.';
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    expect(modelCalls).toHaveLength(0);
    expect((await service.latestScan(WS, REPO.id))!.error).toBe(
      REPO_CLONE_FAILED_PREFIX + 'GitHub refused access to this repository.',
    );
  });

  it('a repo not cloned yet (no failed clone) asks to wait or Refresh', async () => {
    files = {};
    clonePath = null;
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    expect((await service.latestScan(WS, REPO.id))!.error).toBe(REPO_NOT_CLONED);
  });

  it('runScan is a no-op for a scan that already finished (JobRunner retry)', async () => {
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    await service.runScan({ scanId: scan.id });
    expect(modelCalls).toHaveLength(1);
  });

  it('skillDraft needs at least one accepted candidate', async () => {
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    await expect(service.skillDraft(WS, REPO.id)).rejects.toMatchObject({ statusCode: 422 });

    const [c] = (await service.board(WS, REPO.id)).candidates;
    await service.update(WS, c!.id, { status: 'accepted' });
    existingSkill = { id: 'sk-9', version: 4 };
    const draft = await service.skillDraft(WS, REPO.id);
    expect(draft).toMatchObject({
      name: 'repo-conventions',
      type: 'convention',
      candidate_ids: [c!.id],
      existing_skill_id: 'sk-9',
      existing_version: 4,
    });
    expect(draft.body).toContain('Detected in `src/users.ts:3`');
  });

  const save = (over: Record<string, unknown> = {}) =>
    service.saveSkill(WS, REPO.id, {
      candidate_ids: ['c1'], name: 'repo-conventions', description: 'd', type: 'convention', body: '# x',
      enabled: true, agent_id: 'agent-1', ...over,
    });

  it('saveSkill creates the skill, then links it to the agent', async () => {
    const res = await save();
    expect(res).toMatchObject({ created: true, linked_agent_id: 'agent-1' });
    expect(skillCalls).toEqual(['create:repo-conventions', 'link:agent-1:sk-1']);
    // The candidates the body came from are remembered as being in that skill.
    expect(repo.links).toEqual([{ skillId: 'sk-1', ids: ['c1'] }]);
  });

  it('saveSkill writes the skill and the agent link in ONE transaction, rolled back as a whole', async () => {
    await save();
    expect(txLog).toEqual(['begin', 'commit']);
    expect(txSeen).toEqual([TX, TX]);

    // The agent vanishes between the existence check and the link → the
    // already-written skill version is rolled back with it.
    txLog = [];
    agents.delete('agent-1');
    const check = agents.has.bind(agents);
    agents.has = (id: string) => (txLog.length === 0 ? true : check(id));
    await expect(save()).rejects.toMatchObject({ statusCode: 404 });
    expect(txLog).toEqual(['begin', 'rollback']);
  });

  it('saveSkill updates an existing skill with that name as a new version', async () => {
    existingSkill = { id: 'sk-9', version: 1 };
    const res = await save();
    expect(res.created).toBe(false);
    expect(skillCalls[0]).toBe('update:sk-9:Re-extracted from conventions');
  });

  it('saveSkill with an unknown agent writes nothing', async () => {
    await expect(save({ agent_id: 'nope' })).rejects.toMatchObject({ statusCode: 404 });
    expect(skillCalls).toEqual([]);
    expect(repo.links).toEqual([]);
  });

  it('saveSkill without an agent only writes the skill', async () => {
    await save({ agent_id: null });
    expect(skillCalls).toEqual(['create:repo-conventions']);
  });

  it('a model slower than the deadline fails the scan, and its late answer is discarded', async () => {
    let release!: () => void;
    modelDelay = new Promise((r) => (release = r));
    const scan = await service.startScan(WS, REPO.id);
    await service.runScan({ scanId: scan.id });
    expect(await service.latestScan(WS, REPO.id)).toMatchObject({ status: 'failed', error: SCAN_TIMED_OUT });

    release();
    await new Promise((r) => setTimeout(r, 10));
    expect((await service.latestScan(WS, REPO.id))!.status).toBe('failed');
    expect((await service.board(WS, REPO.id)).candidates).toHaveLength(0);
  });

  it('an abandoned running scan is settled as interrupted and a new scan can start', async () => {
    const first = await service.startScan(WS, REPO.id);
    now += STALE_SCAN_MS + 60_000;
    expect(await service.latestScan(WS, REPO.id)).toMatchObject({ status: 'failed', error: SCAN_INTERRUPTED });
    const second = await service.startScan(WS, REPO.id);
    expect(second.id).not.toBe(first.id);
    expect(enqueued).toHaveLength(2);
  });
});
