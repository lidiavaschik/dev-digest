/* hooks/conventions.ts — React Query hooks for the Conventions Extractor:
     GET   /repos/:id/conventions               → board (candidates + last scan)
     POST  /repos/:id/conventions/extract       → queue a scan (202)
     GET   /repos/:id/conventions/scans/latest  → polled while a scan runs
     PATCH /conventions/:id                     → accept / reject / edit
     POST  /repos/:id/conventions/skill-draft   → skill draft (writes nothing)
     POST  /repos/:id/conventions/skill         → save skill + link agent */
"use client";

import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type {
  ConventionCandidate,
  ConventionScan,
  ConventionSkillDraft,
  ConventionsBoard,
  SaveConventionSkillInput,
  SaveConventionSkillResult,
  UpdateConventionInput,
} from "@devdigest/shared";
import { skillKeys } from "./skills";

/** How often the latest scan is re-read while it is queued/running. */
export const SCAN_POLL_MS = 1500;

export const conventionKeys = {
  board: (repoId: string | null | undefined) => ["conventions", repoId] as const,
  latestScan: (repoId: string | null | undefined) => ["conventions-scan", repoId] as const,
  draft: (repoId: string | null | undefined, ids: string[]) =>
    ["conventions-skill-draft", repoId, ids] as const,
};

export function isScanActive(scan: ConventionScan | null | undefined): boolean {
  return scan?.status === "queued" || scan?.status === "running";
}

export function useConventions(repoId: string | null | undefined) {
  return useQuery({
    queryKey: conventionKeys.board(repoId),
    queryFn: () => api.get<ConventionsBoard>(`/repos/${repoId}/conventions`),
    enabled: !!repoId,
  });
}

/**
 * The latest scan, polled while it is in flight. When a poll sees the scan
 * leave queued/running, the board is refetched so the new candidates appear.
 */
export function useLatestConventionScan(repoId: string | null | undefined) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: conventionKeys.latestScan(repoId),
    queryFn: () => api.get<ConventionScan | null>(`/repos/${repoId}/conventions/scans/latest`),
    enabled: !!repoId,
    refetchInterval: (q) => (isScanActive(q.state.data) ? SCAN_POLL_MS : false),
  });
  const active = isScanActive(query.data);
  const wasActive = React.useRef(active);
  React.useEffect(() => {
    if (wasActive.current && !active) {
      qc.invalidateQueries({ queryKey: conventionKeys.board(repoId) });
    }
    wasActive.current = active;
  }, [active, qc, repoId]);
  return query;
}

export function useStartConventionScan(repoId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<ConventionScan>(`/repos/${repoId}/conventions/extract`),
    onSuccess: (scan) => {
      // Seed the poller so it starts immediately with the queued scan.
      qc.setQueryData(conventionKeys.latestScan(repoId), scan);
    },
  });
}

/** Optimistic: the card flips at once; a failure rolls the board back. */
export function useUpdateConvention(repoId: string | null | undefined) {
  const qc = useQueryClient();
  const key = conventionKeys.board(repoId);
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateConventionInput }) =>
      api.patch<ConventionCandidate>(`/conventions/${id}`, patch),
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<ConventionsBoard>(key);
      if (prev) {
        qc.setQueryData<ConventionsBoard>(key, {
          ...prev,
          candidates: prev.candidates.map((c) =>
            c.id === id
              ? {
                  ...c,
                  ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
                  accepted: (patch.status ?? c.status) === "accepted",
                }
              : c,
          ),
        });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  });
}

/**
 * The skill draft for the chosen candidates. A POST that writes nothing, read
 * as a query: it is data the modal displays, fetched fresh every time it opens.
 */
export function useConventionSkillDraft(repoId: string | null | undefined, candidateIds: string[]) {
  return useQuery({
    queryKey: conventionKeys.draft(repoId, candidateIds),
    queryFn: () =>
      api.post<ConventionSkillDraft>(`/repos/${repoId}/conventions/skill-draft`, {
        candidate_ids: candidateIds,
      }),
    enabled: !!repoId && candidateIds.length > 0,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

export function useSaveConventionSkill(repoId: string | null | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveConventionSkillInput) =>
      api.post<SaveConventionSkillResult>(`/repos/${repoId}/conventions/skill`, body),
    onSuccess: (res) => {
      // The candidates now link to the saved skill → the board's badges change.
      qc.invalidateQueries({ queryKey: conventionKeys.board(repoId) });
      qc.invalidateQueries({ queryKey: skillKeys.all });
      qc.setQueryData(skillKeys.one(res.skill.id), res.skill);
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.invalidateQueries({ queryKey: ["agent-skills"] });
      if (res.linked_agent_id) qc.invalidateQueries({ queryKey: ["agent", res.linked_agent_id] });
    },
  });
}
