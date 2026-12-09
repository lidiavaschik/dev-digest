import type { ConventionRow, ConventionScanRow } from '../../db/rows.js';
import type { ConventionRecord, ConventionScanRecord } from './ports.js';

/** Drizzle rows → the service's records. The service never sees a row. */
export interface LinkedSkill {
  id: string | null;
  name: string | null;
  version: number | null;
}

export function toConventionRecord(r: ConventionRow, skill?: LinkedSkill | null): ConventionRecord {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    repoId: r.repoId,
    category: r.category,
    rule: r.rule,
    rationale: r.rationale,
    evidencePath: r.evidencePath,
    evidenceLine: r.evidenceLine,
    evidenceSnippet: r.evidenceSnippet,
    confidence: r.confidence,
    status: r.status,
    createdAt: r.createdAt,
    skill:
      skill?.id && skill.name != null && skill.version != null
        ? { id: skill.id, name: skill.name, version: skill.version }
        : null,
  };
}

export function toScanRecord(r: ConventionScanRow): ConventionScanRecord {
  return {
    id: r.id,
    workspaceId: r.workspaceId,
    repoId: r.repoId,
    status: r.status,
    model: r.model,
    costUsd: r.costUsd,
    sampledFiles: r.sampledFiles ?? [],
    proposed: r.proposed,
    droppedUngrounded: r.droppedUngrounded,
    droppedDuplicate: r.droppedDuplicate,
    error: r.error,
    createdAt: r.createdAt,
    finishedAt: r.finishedAt,
  };
}
