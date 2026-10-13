/* ConventionsView — the Conventions Extractor board: scan the repo (background
   job, polled), triage the candidates (accept / reject / edit), pick which
   accepted ones go into the skill, and open the Create-skill modal. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { EmptyState, ErrorState, Skeleton } from "@devdigest/ui";
import {
  isScanActive,
  useConventions,
  useLatestConventionScan,
  useStartConventionScan,
  useUpdateConvention,
} from "@/lib/hooks";
import { useActiveRepo } from "@/lib/repo-context";
import { githubBlobUrl } from "@/lib/github-urls";
import { useToast } from "@/lib/toast";
import { SKELETON_CARDS, type ConventionFilter } from "../../constants";
import { countByStatus, defaultFilter, filterCandidates, selectedIds, upToDateSkill } from "../../helpers";
import { ConventionsHeader } from "../ConventionsHeader";
import { ConventionsToolbar } from "../ConventionsToolbar";
import { ConventionCard } from "../ConventionCard";
import { CreateConventionSkillModal } from "../CreateConventionSkillModal";
import { s } from "./styles";

export function ConventionsView({ repoId }: { repoId: string }) {
  const t = useTranslations("conventions");
  const toast = useToast();
  const { activeRepo } = useActiveRepo();
  const board = useConventions(repoId);
  const latest = useLatestConventionScan(repoId);
  const start = useStartConventionScan(repoId);
  const update = useUpdateConvention(repoId);

  /** null = follow the default (pending while there is something to triage). */
  const [filterChoice, setFilterChoice] = React.useState<ConventionFilter | null>(null);
  /**
   * Accepted candidates left OUT of the next skill. Empty = all of them, so the
   * common case needs no clicks; deselecting splits one board into focused skills.
   */
  const [excluded, setExcluded] = React.useState<ReadonlySet<string>>(new Set());
  const [modalIds, setModalIds] = React.useState<string[] | null>(null);

  const repoName = activeRepo?.full_name ?? t("page.repoFallback");
  const candidates = board.data?.candidates ?? [];
  const scan = latest.data ?? board.data?.last_scan ?? null;
  const scanning = start.isPending || isScanActive(scan);
  const filter = filterChoice ?? defaultFilter(candidates);
  const counts = countByStatus(candidates);
  const visible = filterCandidates(candidates, filter);
  const selected = selectedIds(candidates, excluded);
  const runScan = () => start.mutate();

  const toggleExcluded = (id: string, include: boolean) =>
    setExcluded((prev) => {
      const next = new Set(prev);
      if (include) next.delete(id);
      else next.add(id);
      return next;
    });

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(t("card.copied")),
      () => undefined,
    );
  };

  return (
    <div style={s.page}>
      <ConventionsHeader
        repoName={repoName}
        scan={scan}
        scanning={scanning}
        hasCandidates={candidates.length > 0}
        onScan={runScan}
      />

      {board.isLoading && (
        <div style={s.list}>
          {Array.from({ length: SKELETON_CARDS }, (_, i) => (
            <Skeleton key={i} height={180} />
          ))}
        </div>
      )}

      {board.isError && <ErrorState title={t("page.loadError")} onRetry={() => board.refetch()} />}

      {board.isSuccess && candidates.length === 0 && !scanning && (
        <EmptyState
          icon="ListChecks"
          title={t("page.empty.title")}
          body={t("page.empty.body")}
          cta={t("page.empty.cta")}
          onCta={runScan}
        />
      )}

      {candidates.length > 0 && (
        <>
          <ConventionsToolbar
            filter={filter}
            counts={counts}
            onFilter={setFilterChoice}
            selected={selected.length}
            allSelected={excluded.size === 0}
            onToggleAll={() =>
              setExcluded(
                excluded.size === 0
                  ? new Set(candidates.filter((c) => c.status === "accepted").map((c) => c.id))
                  : new Set(),
              )
            }
            onCreateSkill={() => setModalIds(selected)}
            creating={modalIds !== null}
            upToDate={upToDateSkill(candidates, selected)}
          />

          {visible.length === 0 ? (
            <EmptyState icon="ListChecks" title={t("page.emptyFiltered.title")} body={t("page.emptyFiltered.body")} />
          ) : (
            <>
              <p style={s.count}>{t("page.candidateCount", { count: visible.length })}</p>
              <div style={s.list}>
                {visible.map((c) => (
                  <ConventionCard
                    key={c.id}
                    candidate={c}
                    evidenceHref={
                      activeRepo && c.evidence_path
                        ? githubBlobUrl(activeRepo.full_name, activeRepo.default_branch, c.evidence_path, c.evidence_line ?? undefined)
                        : null
                    }
                    selectable={c.status === "accepted"}
                    selected={!excluded.has(c.id)}
                    onSelect={(on) => toggleExcluded(c.id, on)}
                    onStatus={(status) => update.mutate({ id: c.id, patch: { status } })}
                    onSave={(patch) => update.mutate({ id: c.id, patch })}
                    onCopy={copy}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}

      {modalIds && (
        <CreateConventionSkillModal
          repoId={repoId}
          repoName={repoName}
          candidateIds={modalIds}
          onClose={() => setModalIds(null)}
        />
      )}
    </div>
  );
}
