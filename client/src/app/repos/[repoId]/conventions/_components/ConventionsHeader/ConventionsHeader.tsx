/* ConventionsHeader — "Conventions in <repo>", the last-scan line and the scan
   action: "Run Scan" before the repo was ever scanned, "ReScan" after — two
   distinct buttons — plus the running / failed banner for the latest scan. */
"use client";

import React from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { ConventionScan } from "@devdigest/shared";
import { formatCost } from "@/lib/format";
import { s } from "./styles";

export interface ConventionsHeaderProps {
  repoName: string;
  scan: ConventionScan | null | undefined;
  /** A scan is queued/running (or the start request is in flight). */
  scanning: boolean;
  hasCandidates: boolean;
  onScan: () => void;
}

export function ConventionsHeader({ repoName, scan, scanning, hasCandidates, onScan }: ConventionsHeaderProps) {
  const t = useTranslations("conventions");
  const format = useFormatter();
  const finished = scan?.status === "done" ? scan : null;

  return (
    <header>
      <div style={s.row}>
        <div>
          <h1 style={s.heading}>
            {t("page.headingPrefix")}
            <span className="mono" style={s.repoName}>
              {repoName}
            </span>
          </h1>
          {finished ? (
            <>
              <p style={s.meta}>
                {t("page.lastScan", {
                  sampled: finished.sampled_files.length,
                  when: format.relativeTime(new Date(finished.finished_at ?? finished.created_at), new Date()),
                })}
              </p>
              <p style={s.summary}>
                {t("page.scanSummary", {
                  model: `${finished.model ?? "—"} · ${formatCost(finished.cost_usd)}`,
                  proposed: finished.proposed,
                  droppedUngrounded: finished.dropped_ungrounded,
                  droppedDuplicate: finished.dropped_duplicate,
                })}
              </p>
            </>
          ) : (
            <p style={s.meta}>{t("page.subtitle")}</p>
          )}
        </div>
        {hasCandidates || scan ? (
          <Button key="rescan" icon="RefreshCw" onClick={onScan} loading={scanning} disabled={scanning}>
            {scanning ? t("page.scanning") : t("page.rescan")}
          </Button>
        ) : (
          <Button key="run" kind="primary" icon="Play" onClick={onScan} loading={scanning} disabled={scanning}>
            {scanning ? t("page.scanning") : t("page.runScan")}
          </Button>
        )}
      </div>
      {scanning && (
        <div role="status" style={s.running}>
          {t("page.scanRunning")}
        </div>
      )}
      {!scanning && scan?.status === "failed" && (
        <div role="alert" style={s.failed}>
          <strong>{t("page.extractionFailed")}</strong>
          {scan.error ? ` — ${scan.error}` : null}
        </div>
      )}
    </header>
  );
}
