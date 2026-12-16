/* CreateConventionSkillModal — the selected accepted conventions, merged into
   one editable skill. The draft comes from the server (it writes nothing);
   saving creates the skill — or a new version of the same-named one — and links
   it to the chosen agent (the L02 agent↔skill mechanism). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button, ErrorState, FormField, Icon, Modal, SelectInput, Skeleton, Toggle } from "@devdigest/ui";
import type { ConventionSkillDraft } from "@devdigest/shared";
import { BodyEditor, SkillMetaFields, estimateTokens, type SkillMeta } from "@/components/skill-form";
import { useAgents, useConventionSkillDraft, useSaveConventionSkill } from "@/lib/hooks";
import { ApiError } from "@/lib/api";
import { useToast } from "@/lib/toast";
import { MODAL_WIDTH, NO_AGENT } from "./constants";
import { defaultAgentId } from "./helpers";
import { s } from "./styles";

export interface CreateConventionSkillModalProps {
  repoId: string;
  repoName: string;
  candidateIds: string[];
  onClose: () => void;
}

export function CreateConventionSkillModal({ repoId, repoName, candidateIds, onClose }: CreateConventionSkillModalProps) {
  const t = useTranslations("conventions");
  const draft = useConventionSkillDraft(repoId, candidateIds);

  if (!draft.data) {
    return (
      <Modal width={MODAL_WIDTH} title={t("modal.title")} onClose={onClose}>
        {draft.isError ? (
          <ErrorState title={t("modal.loadFailed")} body={draft.error.message} onRetry={() => draft.refetch()} />
        ) : (
          <Skeleton height={360} />
        )}
      </Modal>
    );
  }
  return <DraftForm repoId={repoId} repoName={repoName} draft={draft.data} onClose={onClose} />;
}

/** Seeded once from the draft (useState initialisers), so a refetch never clobbers edits. */
function DraftForm({
  repoId,
  repoName,
  draft,
  onClose,
}: {
  repoId: string;
  repoName: string;
  draft: ConventionSkillDraft;
  onClose: () => void;
}) {
  const t = useTranslations("conventions");
  const tSkills = useTranslations("skills");
  const toast = useToast();
  const save = useSaveConventionSkill(repoId);
  const { data: agents } = useAgents();

  const [meta, setMeta] = React.useState<SkillMeta>({
    name: draft.name,
    description: draft.description,
    type: draft.type,
  });
  const [enabled, setEnabled] = React.useState(true);
  const [body, setBody] = React.useState(draft.body);
  /** null = untouched → follow the default once agents load. */
  const [agentChoice, setAgentChoice] = React.useState<string | null>(null);
  const [nameError, setNameError] = React.useState<string | null>(null);

  const agentId = agentChoice ?? defaultAgentId(agents);
  const updatesExisting = meta.name.trim() === draft.name && draft.existing_skill_id !== null;
  const canSubmit = meta.name.trim() !== "" && body.trim() !== "" && !save.isPending;

  const submit = async () => {
    setNameError(null);
    try {
      const res = await save.mutateAsync({
        candidate_ids: draft.candidate_ids,
        name: meta.name.trim(),
        description: meta.description,
        type: meta.type,
        body,
        enabled,
        agent_id: agentId === NO_AGENT ? null : agentId,
      });
      const agent = agents?.find((a) => a.id === res.linked_agent_id);
      toast.success(
        agent
          ? t("modal.createdLinked", { name: res.skill.name, agent: agent.name })
          : t("modal.created", { name: res.skill.name }),
      );
      onClose();
    } catch (e) {
      // Other failures are surfaced by the global mutation error toast.
      if (e instanceof ApiError && e.status === 422) setNameError(e.message);
    }
  };

  return (
    <Modal
      width={MODAL_WIDTH}
      title={t("modal.title")}
      subtitle={meta.name}
      onClose={onClose}
      footer={
        <div style={s.footer}>
          <span style={s.footerHint}>
            {updatesExisting
              ? t("modal.footerExisting", { version: (draft.existing_version ?? 0) + 1 })
              : t("modal.footerNew")}
          </span>
          <div style={s.footerActions}>
            <Button kind="ghost" onClick={onClose}>
              {t("modal.cancel")}
            </Button>
            <Button kind="primary" icon="Sparkles" onClick={submit} disabled={!canSubmit} loading={save.isPending}>
              {save.isPending ? t("modal.submitting") : updatesExisting ? t("modal.update") : t("modal.submit")}
            </Button>
          </div>
        </div>
      }
    >
      <div style={s.body}>
        <div style={s.banner}>
          <Icon.Sparkles size={16} style={s.bannerIcon} />
          <span>{t("modal.mergedFrom", { count: draft.candidate_ids.length, repo: repoName })}</span>
        </div>

        <SkillMetaFields value={meta} onChange={setMeta} nameError={nameError} />

        <div style={s.twoCol}>
          <div style={s.col}>
            <FormField label={t("modal.linkAgent")} hint={t("modal.linkAgentHint")}>
              <SelectInput
                aria-label={t("modal.linkAgent")}
                value={agentId}
                onChange={setAgentChoice}
                options={[
                  { value: NO_AGENT, label: t("modal.linkAgentNone") },
                  ...(agents ?? []).map((a) => ({ value: a.id, label: a.name })),
                ]}
              />
            </FormField>
          </div>
          <div style={s.col}>
            <FormField label={t("modal.enabled")} hint={t("modal.enabledHint")}>
              <Toggle on={enabled} onChange={setEnabled} />
            </FormField>
          </div>
        </div>

        <FormField label={tSkills("form.body")} required>
          <BodyEditor
            filename={`${meta.name.trim() || "skill"}.md`}
            value={body}
            onChange={setBody}
            dirty
            tokens={estimateTokens(body)}
          />
        </FormField>
      </div>
    </Modal>
  );
}
