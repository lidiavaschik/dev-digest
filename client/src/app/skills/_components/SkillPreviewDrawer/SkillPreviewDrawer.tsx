/* SkillPreviewDrawer — side-panel preview of a skill opened from its card:
   meta chips + the body rendered exactly as it is injected into the prompt.
   "Open skill" goes to the full editor (/skills/:id). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Badge, Button, Drawer, Icon, Markdown } from "@devdigest/ui";
import type { Skill } from "@devdigest/shared";
import { SOURCE_ICON, TYPE_META } from "../../constants";
import { renderSkillPrompt } from "../../helpers";
import { s } from "./styles";

const WIDTH = 640;

export function SkillPreviewDrawer({
  skill,
  onOpen,
  onClose,
}: {
  skill: Skill;
  onOpen: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("skills");
  const meta = TYPE_META[skill.type];
  const SourceIcon = Icon[SOURCE_ICON[skill.source]];
  return (
    <Drawer
      width={WIDTH}
      title={<span className="mono">{skill.name}</span>}
      subtitle={skill.description || undefined}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <Button kind="ghost" onClick={onClose}>
            {t("previewDrawer.close")}
          </Button>
          <Button kind="primary" iconRight="ArrowRight" onClick={onOpen}>
            {t("previewDrawer.open")}
          </Button>
        </div>
      }
    >
      <div style={s.body}>
        <div style={s.chips}>
          <Badge color={meta.color} bg={meta.bg}>
            {t(`type.${skill.type}`)}
          </Badge>
          <span style={s.chip}>
            <SourceIcon size={12} />
            {t(`source.${skill.source}`)}
          </span>
          <span className="mono tnum" style={s.chip}>
            <Icon.GitCommit size={12} />
            {t("previewDrawer.version", { version: skill.version })}
          </span>
          <span className="tnum">{t("card.agents", { count: skill.agent_count ?? 0 })}</span>
          <span style={s.chip}>
            {skill.enabled ? <Icon.Eye size={12} /> : <Icon.EyeOff size={12} />}
            {skill.enabled ? t("config.enabledOn") : t("config.enabledOff")}
          </span>
        </div>
        <div style={s.label}>{t("previewDrawer.prompt")}</div>
        <div style={s.preview}>
          <Markdown>{renderSkillPrompt(skill)}</Markdown>
        </div>
      </div>
    </Drawer>
  );
}
