/* SkillCard — one skill in the Skills rail: type tile, mono name, enabled toggle,
   delete, one-line description, type/source/version chips (+ "needs vetting"),
   usage footer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Icon, IconBtn, Toggle } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SOURCE_ICON, TYPE_META } from "../../constants";
import { needsVetting } from "../../helpers";
import { TypeIconTile } from "../TypeIconTile";
import { s } from "./styles";

export function SkillCard({
  skill,
  active,
  onClick,
  onToggle,
  onDelete,
}: {
  skill: Skill;
  active?: boolean;
  onClick?: () => void;
  onToggle?: (enabled: boolean) => void;
  onDelete?: () => void;
}) {
  const t = useTranslations("skills");
  const meta = TYPE_META[skill.type];
  const SourceIcon = Icon[SOURCE_ICON[skill.source]];
  return (
    // The whole card is a mouse target; the keyboard / screen-reader target is
    // the name <button> (Enter + Space for free), whose click bubbles up here.
    // No role="button" on the card: it would nest the toggle and delete buttons.
    <div onClick={onClick} style={s.card(!!active)}>
      <div style={s.headerRow}>
        <TypeIconTile type={skill.type} size={26} />
        <button
          type="button"
          className="mono"
          style={s.name(skill.enabled)}
          aria-current={active ? "true" : undefined}
        >
          {skill.name}
        </button>
        {onToggle && (
          // Stop the click here so toggling never navigates to the skill.
          <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <Toggle
              on={skill.enabled}
              onChange={onToggle}
              size={14}
              label={t("card.toggleLabel", { name: skill.name })}
            />
          </div>
        )}
        {onDelete && (
          <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            <IconBtn icon="Trash" size={24} danger label={t("card.delete", { name: skill.name })} onClick={onDelete} />
          </div>
        )}
      </div>
      {skill.description && <div style={s.description}>{skill.description}</div>}
      <div style={s.chips}>
        <Badge color={meta.color} bg={meta.bg}>
          {t(`type.${skill.type}`)}
        </Badge>
        <span style={s.source}>
          <SourceIcon size={12} />
          {t(`source.${skill.source}`)}
        </span>
        <span className="mono tnum" style={s.source}>
          <Icon.GitCommit size={12} />
          {t("card.version", { version: skill.version })}
        </span>
        {needsVetting(skill) && (
          <span title={t("card.vettingTitle")}>
            <Badge color="var(--warn)" bg="var(--warn-bg)" icon="AlertTriangle">
              {t("card.needsVetting")}
            </Badge>
          </span>
        )}
      </div>
      <div style={s.divider} />
      <div className="tnum" style={s.footer}>
        {t("card.agents", { count: skill.agent_count ?? 0 })} · {t("card.pull")} · {t("card.accept")}
      </div>
    </div>
  );
}
