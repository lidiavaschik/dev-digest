import type { Container } from '../../platform/container.js';
import { SkillsService } from '../skills/index.js';
import { AgentsService } from '../agents/index.js';
import { resolveFeatureModel } from '../settings/index.js';
import { ConventionsService } from './service.js';
import type { ExtractionModel, SkillWriter } from './ports.js';
import { ExtractionSchema } from './prompt.js';
import { EXTRACT_MAX_TOKENS, EXTRACT_TEMPERATURE, EXTRACT_TIMEOUT_MS } from './constants.js';

/**
 * Wires ConventionsService's ports from the container (composition, presentation
 * side of the onion — routes.ts calls this; the service never sees Container).
 */
export function buildConventionsService(container: Container): ConventionsService {
  const model: ExtractionModel = {
    async extract(workspaceId, messages) {
      const choice = await resolveFeatureModel(container, workspaceId, 'conventions');
      const llm = await container.llm(choice.provider);
      const res = await llm.completeStructured({
        model: choice.model,
        schema: ExtractionSchema,
        // Matches the fixture key `MockLLMOptions.structuredBySchema` documents
        // for this feature, so a test can target this call by name.
        schemaName: 'ConventionExtraction',
        messages,
        temperature: EXTRACT_TEMPERATURE,
        maxTokens: EXTRACT_MAX_TOKENS,
        timeoutMs: EXTRACT_TIMEOUT_MS,
      });
      return { data: res.data, model: res.model, costUsd: res.costUsd };
    },
  };

  const skillsService = new SkillsService({
    repo: container.skillsRepo,
    uow: container.skillsRepo,
    tokenizer: container.tokenizer,
    fetcher: container.skillFetcher,
  });
  const agentsService = new AgentsService(container);

  const skills: SkillWriter = {
    async findByName(workspaceId, name) {
      const all = await skillsService.list(workspaceId);
      const hit = all.find((s) => s.name === name);
      return hit ? { id: hit.id, version: hit.version } : undefined;
    },
    create: (workspaceId, input) =>
      skillsService.create(workspaceId, {
        ...input,
        source: 'extracted',
      }),
    update: (workspaceId, id, patch) => skillsService.update(workspaceId, id, patch),
    async agentExists(workspaceId, agentId) {
      return !!(await agentsService.get(workspaceId, agentId));
    },
    async linkToAgent(workspaceId, agentId, skillId) {
      const links = await agentsService.agentSkills(workspaceId, agentId);
      if (!links) return false;
      const current = links.find((l) => l.id === skillId);
      if (current?.link_enabled) return true; // already linked and on — keep its order
      if (current) {
        // Linked but switched off for this agent: turn it on, keep everyone's order.
        const res = await agentsService.replaceSkills(
          workspaceId,
          agentId,
          links.map((l) => ({ skill_id: l.id, enabled: l.id === skillId ? true : l.link_enabled })),
        );
        return !!res;
      }
      return !!(await agentsService.linkSkill(workspaceId, agentId, skillId));
    },
  };

  return new ConventionsService({
    repo: container.conventionsRepo,
    repos: container.reposRepo,
    samples: container.repoIntel,
    files: container.git,
    model,
    jobs: {
      async enqueue(workspaceId, kind, payload) {
        const job = await container.jobs.enqueue(workspaceId, kind, payload);
        // The scan row is the outcome channel (runScan records every failure on
        // it). A job that still ends up rejected — the JobRunner's own timeout —
        // must not become an unhandled rejection, which kills the Node process.
        job.done.catch(() => undefined);
        return job;
      },
    },
    skills,
  });
}
