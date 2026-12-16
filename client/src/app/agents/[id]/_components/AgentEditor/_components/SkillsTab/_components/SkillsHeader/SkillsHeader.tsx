"use client";

import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { s } from "./styles";

export interface SkillsHeaderProps {
  enabled: number;
  total: number;
  saving: boolean;
  query: string;
  onQuery: (q: string) => void;
}

/** Title, "N of M enabled" counter, saving hint and the name filter. */
export function SkillsHeader({ enabled, total, saving, query, onQuery }: SkillsHeaderProps) {
  const t = useTranslations("agents");
  return (
    <div style={s.header}>
      <h2 style={s.h2}>{t("skills.title")}</h2>
      <span style={s.counter} className="tnum">
        {t("skills.enabledCount", { linked: enabled, total })}
      </span>
      {saving && <span style={s.saving}>{t("skills.saving")}</span>}
      <div style={s.filter}>
        <Icon.Search size={13} style={s.filterIcon} />
        <input
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder={t("skills.filterPlaceholder")}
          aria-label={t("skills.filterPlaceholder")}
          style={s.filterInput}
        />
      </div>
    </div>
  );
}
