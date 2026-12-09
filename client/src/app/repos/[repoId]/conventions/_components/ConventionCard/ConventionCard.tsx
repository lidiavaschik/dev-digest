/* ConventionCard — one extracted house-rule with its verified evidence and the
   accept / reject / edit controls. The snippet shown is the repo's own bytes:
   the server drops any candidate whose evidence it could not find in the file. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import {
  Badge,
  Button,
  Checkbox,
  FormField,
  Icon,
  IconBtn,
  ProgressBar,
  SelectInput,
  TextInput,
  Textarea,
} from "@devdigest/ui";
import type { ConventionCandidate, ConventionCategory, ConventionStatus, UpdateConventionInput } from "@devdigest/shared";
import { CATEGORIES } from "../../constants";
import { confidenceColor, evidenceLabel } from "../../helpers";
import { s } from "./styles";

export interface ConventionCardProps {
  candidate: ConventionCandidate;
  /** Deep link to the evidence on GitHub; plain text when null. */
  evidenceHref?: string | null;
  /**
   * Set for accepted candidates only — the selection is what a skill is built
   * from. null/absent = no include-in-skill checkbox.
   */
  selection?: { selected: boolean; onChange: (selected: boolean) => void } | null;
  onStatus: (status: ConventionStatus) => void;
  onSave: (patch: UpdateConventionInput) => void;
  onCopy?: (text: string) => void;
}

export function ConventionCard({
  candidate,
  evidenceHref = null,
  selection = null,
  onStatus,
  onSave,
  onCopy,
}: ConventionCardProps) {
  const t = useTranslations("conventions");
  const [editing, setEditing] = React.useState(false);
  const [rule, setRule] = React.useState(candidate.rule);
  const [rationale, setRationale] = React.useState(candidate.rationale ?? "");
  const [category, setCategory] = React.useState<ConventionCategory>(candidate.category);

  const startEdit = () => {
    setRule(candidate.rule);
    setRationale(candidate.rationale ?? "");
    setCategory(candidate.category);
    setEditing(true);
  };

  const save = () => {
    onSave({ rule: rule.trim(), rationale: rationale.trim() || null, category });
    setEditing(false);
  };

  const pct = Math.round(candidate.confidence * 100);
  const label = evidenceLabel(candidate.evidence_path, candidate.evidence_line);
  const accepted = candidate.status === "accepted";
  const rejected = candidate.status === "rejected";

  return (
    <article style={s.card(candidate.status)} aria-label={candidate.rule}>
      <div style={s.main}>
        <div style={s.titleRow}>
          {selection && (
            <Checkbox checked={selection.selected} onChange={selection.onChange} label={t("card.includeInSkill")} />
          )}
          <Badge mono>{t(`card.category.${candidate.category}`)}</Badge>
          {candidate.skill && (
            <Badge color="var(--ok)" bg="var(--ok-bg)" icon="Sparkles">
              {t("card.inSkill", { name: candidate.skill.name, version: candidate.skill.version })}
            </Badge>
          )}
          {!editing && <div style={s.rule}>{candidate.rule}</div>}
        </div>

        {editing ? (
          <>
            <FormField label={t("card.ruleLabel")} required>
              <TextInput value={rule} onChange={setRule} aria-label={t("card.ruleLabel")} />
            </FormField>
            <FormField label={t("card.rationaleLabel")}>
              <Textarea value={rationale} onChange={setRationale} rows={3} />
            </FormField>
            <FormField label={t("card.categoryLabel")}>
              <SelectInput
                aria-label={t("card.categoryLabel")}
                value={category}
                onChange={(v) => setCategory(v as ConventionCategory)}
                options={CATEGORIES.map((c) => ({ value: c, label: t(`card.category.${c}`) }))}
              />
            </FormField>
            <div style={s.editRow}>
              <Button kind="primary" size="sm" onClick={save} disabled={rule.trim().length === 0}>
                {t("card.save")}
              </Button>
              <Button kind="ghost" size="sm" onClick={() => setEditing(false)}>
                {t("card.cancel")}
              </Button>
            </div>
          </>
        ) : (
          <>
            {candidate.rationale && <p style={s.rationale}>{candidate.rationale}</p>}
            <div style={s.evidence}>
              <div style={s.evidenceHeader}>
                {evidenceHref ? (
                  // The snippet below stays the authoritative evidence — the link
                  // follows the branch and can drift if the file moves after the scan.
                  <a
                    className="mono"
                    href={evidenceHref}
                    target="_blank"
                    rel="noreferrer"
                    title={t("card.openOnGitHub")}
                    style={s.evidenceLink}
                  >
                    {label}
                    <Icon.ExternalLink size={11} />
                  </a>
                ) : (
                  <span className="mono">{label}</span>
                )}
                <span style={s.spacer} />
                {onCopy && (
                  <IconBtn
                    icon="Copy"
                    size={24}
                    label={t("card.copyEvidence")}
                    onClick={() => onCopy(`${label}\n${candidate.evidence_snippet}`)}
                  />
                )}
              </div>
              <pre className="mono" style={s.code}>
                {candidate.evidence_snippet}
              </pre>
            </div>
            <div style={s.confidenceRow}>
              <span>{t("card.confidence")}</span>
              <div style={s.confidenceBar}>
                <ProgressBar value={pct} color={confidenceColor(candidate.confidence)} />
              </div>
              <span className="mono tnum">{pct}%</span>
            </div>
          </>
        )}
      </div>

      <div style={s.actions}>
        {/* Clicking the active state again moves the candidate back to pending. */}
        <Button
          kind={accepted ? "primary" : "secondary"}
          icon="Check"
          aria-pressed={accepted}
          onClick={() => onStatus(accepted ? "pending" : "accepted")}
        >
          {accepted ? t("card.accepted") : t("card.accept")}
        </Button>
        <Button
          kind={rejected ? "danger" : "ghost"}
          icon="X"
          aria-pressed={rejected}
          onClick={() => onStatus(rejected ? "pending" : "rejected")}
        >
          {rejected ? t("card.rejected") : t("card.reject")}
        </Button>
        {!editing && (
          <Button kind="tertiary" size="sm" icon="Edit" onClick={startEdit}>
            {t("card.edit")}
          </Button>
        )}
      </div>
    </article>
  );
}
