"use client";

import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { ConventionCandidate } from "@devdigest/shared";
import { s } from "../../styles";

export interface SelectionActionsProps {
  /** Selected accepted candidates. */
  selected: number;
  /** All accepted candidates. */
  total: number;
  /** True when every accepted candidate is selected. */
  allSelected: boolean;
  onToggleAll: () => void;
  onCreateSkill: () => void;
  creating: boolean;
  /** Set when the selection is already saved in this skill — nothing to create. */
  upToDate?: ConventionCandidate["skill"];
}

/** Select-all toggle, "N of M accepted", the up-to-date hint and Create skill. */
export function SelectionActions({
  selected,
  total,
  allSelected,
  onToggleAll,
  onCreateSkill,
  creating,
  upToDate = null,
}: SelectionActionsProps) {
  const t = useTranslations("conventions");
  return (
    <>
      <Button kind="ghost" size="sm" icon={allSelected ? "X" : "Check"} onClick={onToggleAll}>
        {allSelected ? t("page.deselectAll") : t("page.selectAll")}
      </Button>
      <span style={s.count}>{t("page.selectedCount", { selected, total })}</span>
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
  );
}
