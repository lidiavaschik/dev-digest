/* ConventionsToolbar — triage filter chips, the accepted-selection controls and
   the Create-skill entry point (shown once at least one candidate is accepted;
   disabled while the skill already holds exactly the selection). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, Chip } from "@devdigest/ui";
import type { ConventionCandidate } from "@devdigest/shared";
import { FILTERS, type ConventionFilter } from "../../constants";
import { s } from "./styles";

export interface ConventionsToolbarProps {
  filter: ConventionFilter;
  counts: Record<ConventionFilter, number>;
  onFilter: (f: ConventionFilter) => void;
  selected: number;
  /** True when every accepted candidate is selected. */
  allSelected: boolean;
  onToggleAll: () => void;
  onCreateSkill: () => void;
  creating: boolean;
  /** Set when the selection is already saved in this skill — nothing to create. */
  upToDate?: ConventionCandidate["skill"];
}

export function ConventionsToolbar({
  filter,
  counts,
  onFilter,
  selected,
  allSelected,
  onToggleAll,
  onCreateSkill,
  creating,
  upToDate = null,
}: ConventionsToolbarProps) {
  const t = useTranslations("conventions");
  return (
    <div style={s.bar}>
      {FILTERS.map((f) => (
        <Chip key={f} active={filter === f} count={counts[f]} onClick={() => onFilter(f)}>
          {t(`page.filter.${f}`)}
        </Chip>
      ))}
      <span style={s.spacer} />
      {counts.accepted > 0 && (
        <>
          <Button kind="ghost" size="sm" icon={allSelected ? "X" : "Check"} onClick={onToggleAll}>
            {allSelected ? t("page.deselectAll") : t("page.selectAll")}
          </Button>
          <span style={s.count}>{t("page.selectedCount", { selected, total: counts.accepted })}</span>
          {upToDate && (
            <span role="status" style={s.count}>
              {t("page.upToDate", { name: upToDate.name, version: upToDate.version })}
            </span>
          )}
          <Button
            kind="primary"
            icon="Sparkles"
            disabled={selected === 0 || creating || !!upToDate}
            loading={creating}
            onClick={onCreateSkill}
          >
            {t("page.createSkill")}
          </Button>
        </>
      )}
    </div>
  );
}
