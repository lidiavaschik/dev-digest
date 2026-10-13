import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  ConventionSkillDraftInput,
  SaveConventionSkillInput,
  UpdateConventionInput,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { buildConventionsService } from './composition.js';
import { EXTRACT_JOB_KIND, EXTRACT_JOB_TIMEOUT_MS } from './constants.js';

const ExtractJobPayload = z.object({ scanId: z.string().uuid() });

/**
 * Conventions Extractor — scan a repo for its house rules, triage them, turn
 * the accepted ones into a skill linked to an agent. All routes are
 * workspace-scoped; an unknown or other-workspace repo/convention is a 404
 * (asserted by the service before any repo-id use).
 *
 *   GET   /repos/:id/conventions               → ConventionsBoard (candidates + last scan)
 *   POST  /repos/:id/conventions/extract       → 202 ConventionScan (queues a job; idempotent while running)
 *   GET   /repos/:id/conventions/scans/latest  → ConventionScan | null (polling target)
 *   PATCH /conventions/:id                     → ConventionCandidate (accept / reject / edit)
 *   POST  /repos/:id/conventions/skill-draft   → ConventionSkillDraft (writes nothing)
 *   POST  /repos/:id/conventions/skill         → SaveConventionSkillResult (create/update + link)
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = buildConventionsService(container);

  // Registered once at plugin load; the JobRunner keeps the closure.
  container.jobs.register(
    EXTRACT_JOB_KIND,
    (payload) => service.runScan(ExtractJobPayload.parse(payload)),
    { timeoutMs: EXTRACT_JOB_TIMEOUT_MS, retries: 0 },
  );

  app.get('/repos/:id/conventions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.board(workspaceId, req.params.id);
  });

  app.post('/repos/:id/conventions/extract', { schema: { params: IdParams } }, async (req, reply) => {
    const { workspaceId } = await getContext(container, req);
    const scan = await service.startScan(workspaceId, req.params.id);
    reply.code(202);
    return scan;
  });

  app.get('/repos/:id/conventions/scans/latest', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.latestScan(workspaceId, req.params.id);
  });

  app.patch(
    '/conventions/:id',
    { schema: { params: IdParams, body: UpdateConventionInput } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.update(workspaceId, req.params.id, req.body);
    },
  );

  app.post(
    '/repos/:id/conventions/skill-draft',
    { schema: { params: IdParams, body: ConventionSkillDraftInput.default({}) } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.skillDraft(workspaceId, req.params.id, req.body.candidate_ids);
    },
  );

  app.post(
    '/repos/:id/conventions/skill',
    { schema: { params: IdParams, body: SaveConventionSkillInput } },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const result = await service.saveSkill(workspaceId, req.params.id, req.body);
      if (result.created) reply.code(201);
      return result;
    },
  );
}
