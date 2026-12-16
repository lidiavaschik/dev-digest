import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import { MockGitClient, MockLLMProvider } from '../src/adapters/mocks.js';
import type { RepoIntel } from '../src/modules/repo-intel/types.js';
import * as t from '../src/db/schema.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;

if (!hasDocker) {
  // eslint-disable-next-line no-console
  console.warn('[conventions] Docker not available — skipping integration tests.');
}

/**
 * The Conventions Extractor end to end over real Postgres: POST /extract queues
 * a job, the JobRunner runs the scan (code-picked sample → fixture model →
 * evidence gate), the user triages, and the accepted rules are saved as the
 * `repo-conventions` skill and linked to an agent through the L02 mechanism.
 */
const USERS_TS = [
  'import { db } from "../db";',
  '',
  'export async function getUser(id: string) {',
  '  const user = await db.users.find(id);',
  '  if (!user) throw new NotFoundError("User not found");',
  '  return user;',
  '}',
].join('\n');

/** Two grounded candidates and one invented one — the gate must split them. */
const EXTRACTION = {
  candidates: [
    {
      rule: 'Throw NotFoundError for a missing row instead of returning null',
      rationale: 'Callers rely on the throw, never on a null check.',
      evidence_path: 'src/api/users.ts',
      evidence_line: 5,
      evidence_snippet: '  if (!user) throw new NotFoundError("User not found");',
      category: 'errors',
      occurrences: 4,
      confidence: 0.9,
    },
    {
      rule: 'Relative imports omit the file extension',
      rationale: 'Matches the bundler resolution the repo assumes.',
      evidence_path: 'src/api/users.ts',
      evidence_line: 1,
      evidence_snippet: 'import { db } from "../db";',
      category: 'imports',
      occurrences: 2,
      confidence: 0.7,
    },
    {
      rule: 'All route handlers return Result<T, ApiError>',
      rationale: 'Invented — this code is nowhere in the sample.',
      evidence_path: 'src/api/users.ts',
      evidence_line: 4,
      evidence_snippet: 'function handler(): Result<Item[], ApiError> {',
      category: 'api',
      occurrences: 6,
      confidence: 0.95,
    },
  ],
};

type Candidate = { id: string; rule: string; status: string; confidence: number; evidence_line: number };

d('conventions module (Testcontainers pg)', () => {
  let pg: PgFixture;
  let app: FastifyInstance;
  let llm: MockLLMProvider;
  let workspaceId: string;
  let repoId: string;
  let agentId: string;

  /** Only `getConventionSamples` is exercised; the rest of the facade is unused here. */
  const repoIntel = { getConventionSamples: async () => ['src/api/users.ts'] } as unknown as RepoIntel;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces).where(eq(t.workspaces.name, 'default'));
    workspaceId = ws!.id;
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'billing-api', fullName: 'acme/billing-api' })
      .returning();
    repoId = repo!.id;
    const [agent] = await pg.handle.db
      .select()
      .from(t.agents)
      .where(and(eq(t.agents.workspaceId, workspaceId), eq(t.agents.name, 'General Reviewer')));
    agentId = agent!.id;

    // The seeded default for `conventions` is openrouter; mock every provider.
    llm = new MockLLMProvider('openai', { structuredBySchema: { ConventionExtraction: EXTRACTION } });
    app = await buildApp({
      config: loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv),
      db: pg.handle.db,
      overrides: {
        repoIntel,
        git: new MockGitClient({
          files: { 'src/api/users.ts': USERS_TS, 'package.json': '{ "type": "module" }' },
        }),
        llm: { openai: llm, anthropic: llm, openrouter: llm },
      },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  async function scan() {
    const res = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/extract` });
    expect(res.statusCode).toBe(202);
    await app.container.jobs.onIdle();
    return res.json() as { id: string; status: string };
  }

  async function board() {
    const res = await app.inject({ url: `/repos/${repoId}/conventions` });
    expect(res.statusCode).toBe(200);
    return res.json() as { candidates: Candidate[]; last_scan: Record<string, unknown> };
  }

  it('queues a scan, runs it as a job and drops the candidate the gate cannot ground', async () => {
    const queued = await scan();
    expect(queued.status).toBe('queued');

    const latest = (await app.inject({ url: `/repos/${repoId}/conventions/scans/latest` })).json();
    expect(latest).toMatchObject({ id: queued.id, status: 'done', proposed: 3, dropped_ungrounded: 1 });
    expect(latest.sampled_files).toEqual(['package.json', 'src/api/users.ts']);

    const { candidates } = await board();
    expect(candidates.map((c) => c.rule)).not.toContain('All route handlers return Result<T, ApiError>');
    expect(candidates).toHaveLength(2);
    expect(candidates[0]!.confidence).toBeGreaterThanOrEqual(candidates[1]!.confidence);
    expect(candidates[0]!.evidence_line).toBe(5);
    expect(candidates.every((c) => c.status === 'pending')).toBe(true);
  });

  it('keeps the user’s decisions across a re-scan and never re-proposes them', async () => {
    const [accept, reject] = (await board()).candidates;
    const ok = await app.inject({ method: 'PATCH', url: `/conventions/${accept!.id}`, payload: { status: 'accepted' } });
    expect(ok.json()).toMatchObject({ status: 'accepted', accepted: true });
    await app.inject({ method: 'PATCH', url: `/conventions/${reject!.id}`, payload: { status: 'rejected' } });

    await scan();
    const after = await board();
    expect(after.last_scan).toMatchObject({ dropped_duplicate: 2 });
    const byId = new Map(after.candidates.map((c) => [c.id, c]));
    expect(byId.get(accept!.id)!.status).toBe('accepted');
    expect(byId.get(reject!.id)!.status).toBe('rejected');
    expect(after.candidates).toHaveLength(2);
  });

  it('edits a rule; an empty patch is rejected at the edge', async () => {
    const accepted = (await board()).candidates.find((c) => c.status === 'accepted')!;
    const edited = await app.inject({
      method: 'PATCH',
      url: `/conventions/${accepted.id}`,
      payload: { rule: 'Throw NotFoundError for a missing row', category: 'api' },
    });
    expect(edited.json()).toMatchObject({ rule: 'Throw NotFoundError for a missing row', category: 'api' });
    const empty = await app.inject({ method: 'PATCH', url: `/conventions/${accepted.id}`, payload: {} });
    expect(empty.statusCode).toBeGreaterThanOrEqual(400);
    expect(empty.statusCode).toBeLessThan(500);
  });

  it('builds a draft from accepted rows (writes nothing), saves v1, links the agent, then v2 on re-save', async () => {
    const draftRes = await app.inject({ method: 'POST', url: `/repos/${repoId}/conventions/skill-draft`, payload: {} });
    expect(draftRes.statusCode).toBe(200);
    const draft = draftRes.json();
    expect(draft).toMatchObject({ name: 'repo-conventions', type: 'convention', existing_skill_id: null });
    expect(draft.body).toContain('Throw NotFoundError for a missing row');
    expect(draft.body).toContain('Detected in `src/api/users.ts:5`:');
    expect(draft.candidate_ids).toHaveLength(1);
    const before = (await app.inject({ url: '/skills' })).json();
    expect(before.some((s: { name: string }) => s.name === 'repo-conventions')).toBe(false);

    const [agentBefore] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.id, agentId));
    const save = (body: string) =>
      app.inject({
        method: 'POST',
        url: `/repos/${repoId}/conventions/skill`,
        payload: { candidate_ids: draft.candidate_ids, name: draft.name, description: draft.description, type: 'convention', body, enabled: true, agent_id: agentId },
      });

    const first = await save(draft.body);
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({ created: true, linked_agent_id: agentId });
    expect(first.json().skill).toMatchObject({ source: 'extracted', type: 'convention', version: 1 });

    const links = (await app.inject({ url: `/agents/${agentId}/skills` })).json();
    expect(links.map((l: { name: string }) => l.name)).toContain('repo-conventions');
    const [agentAfter] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.id, agentId));
    expect(agentAfter!.version).toBeGreaterThan(agentBefore!.version);

    const second = await save(`${draft.body}\n\nEdited.`);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toMatchObject({ created: false });
    expect(second.json().skill.version).toBe(2);
    // Already linked → not linked twice, agent version unchanged.
    const linksAgain = (await app.inject({ url: `/agents/${agentId}/skills` })).json();
    expect(linksAgain.filter((l: { name: string }) => l.name === 'repo-conventions')).toHaveLength(1);
    const [agentFinal] = await pg.handle.db.select().from(t.agents).where(eq(t.agents.id, agentId));
    expect(agentFinal!.version).toBe(agentAfter!.version);
  });

  it('remembers which candidates are in the skill; an edit or deleting the skill frees them', async () => {
    type WithSkill = Candidate & { skill: { name: string; version: number } | null };
    const accepted = () =>
      (board() as Promise<{ candidates: WithSkill[] }>).then((b) => b.candidates.find((c) => c.status === 'accepted')!);

    const inSkill = await accepted();
    expect(inSkill.skill).toMatchObject({ name: 'repo-conventions', version: 2 });
    // The rejected one was never saved into it.
    expect((await board()).candidates.find((c) => c.status === 'rejected')).toMatchObject({ skill: null });

    // Saving an unchanged rule keeps the link; changing its text drops it.
    await app.inject({ method: 'PATCH', url: `/conventions/${inSkill.id}`, payload: { rule: inSkill.rule } });
    expect((await accepted()).skill).not.toBeNull();
    await app.inject({ method: 'PATCH', url: `/conventions/${inSkill.id}`, payload: { rule: `${inSkill.rule}!` } });
    expect((await accepted()).skill).toBeNull();

    // Re-link, then delete the skill: the candidate is free again.
    const skills = (await app.inject({ url: '/skills' })).json() as { id: string; name: string }[];
    const skillId = skills.find((x) => x.name === 'repo-conventions')!.id;
    await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/skill`,
      payload: { candidate_ids: [inSkill.id], name: 'repo-conventions', body: '# v3' },
    });
    expect((await accepted()).skill).toMatchObject({ version: 3 });
    await app.inject({ method: 'DELETE', url: `/skills/${skillId}` });
    expect((await accepted()).skill).toBeNull();
  });

  it('a save with an unknown agent is a 404', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/repos/${repoId}/conventions/skill`,
      payload: { name: 'other-conv', body: '# x', agent_id: '00000000-0000-0000-0000-000000000000' },
    });
    expect(res.statusCode).toBe(404);
    const skills = (await app.inject({ url: '/skills' })).json();
    expect(skills.some((s: { name: string }) => s.name === 'other-conv')).toBe(false);
  });

  it('refuses to draft a skill when nothing is accepted', async () => {
    const [other] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId, owner: 'acme', name: 'ledger', fullName: 'acme/ledger' })
      .returning();
    const res = await app.inject({ method: 'POST', url: `/repos/${other!.id}/conventions/skill-draft`, payload: {} });
    expect(res.statusCode).toBe(422);
  });

  it('answers 404 for a repo or convention in another workspace', async () => {
    const [ws] = await pg.handle.db.insert(t.workspaces).values({ name: 'other-ws' }).returning();
    const [foreignRepo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: ws!.id, owner: 'evil', name: 'x', fullName: 'evil/x' })
      .returning();
    const [foreignConv] = await pg.handle.db
      .insert(t.conventions)
      .values({ workspaceId: ws!.id, repoId: foreignRepo!.id, rule: 'secret rule' })
      .returning();

    for (const req of [
      { method: 'GET' as const, url: `/repos/${foreignRepo!.id}/conventions` },
      { method: 'POST' as const, url: `/repos/${foreignRepo!.id}/conventions/extract` },
      { method: 'GET' as const, url: `/repos/${foreignRepo!.id}/conventions/scans/latest` },
      { method: 'POST' as const, url: `/repos/${foreignRepo!.id}/conventions/skill-draft`, payload: {} },
      { method: 'PATCH' as const, url: `/conventions/${foreignConv!.id}`, payload: { status: 'accepted' } },
    ]) {
      const res = await app.inject(req);
      expect(res.statusCode, `${req.method} ${req.url}`).toBe(404);
    }
  });
});
