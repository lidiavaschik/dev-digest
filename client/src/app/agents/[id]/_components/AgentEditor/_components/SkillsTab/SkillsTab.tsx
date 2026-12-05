/* SkillsTab — every workspace skill, checkbox = enabled for THIS agent, drag
   (or Alt+↑/↓ on the handle) to reorder ENABLED skills — only they reach the
   prompt. Row order = order in the assembled prompt. Each change is saved
   immediately (PUT /agents/:id/skills). */
"use client";

import React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErrorState, Skeleton } from "@devdigest/ui";
import type { Agent, AgentSkill, Skill } from "@devdigest/shared";
import { useAgentSkills, useSetAgentSkills, useSkills } from "@/lib/hooks";
import {
  buildRows,
  countEnabled,
  enabledNeighbour,
  filterRows,
  moveItem,
  seedKey,
  toItems,
  type SkillRow,
} from "./helpers";
import { SkillListItem, type RowDrag } from "./_components/SkillListItem";
import { SkillsHeader } from "./_components/SkillsHeader";
import { s } from "./styles";

export function SkillsTab({ agent }: { agent: Agent }) {
  const t = useTranslations("agents");
  const linked = useAgentSkills(agent.id);
  const workspace = useSkills();
  // The mutation lives HERE, not in the keyed editor below: a successful save
  // writes the new list into the cache, which changes the editor's key and
  // remounts it — state kept in the editor would be lost mid-flight.
  const setSkills = useSetAgentSkills();

  if (linked.isError || workspace.isError) {
    return (
      <ErrorState
        title={t("skills.loadError")}
        onRetry={() => {
          linked.refetch();
          workspace.refetch();
        }}
      />
    );
  }
  if (!linked.data || !workspace.data) {
    return (
      <div style={s.wrap}>
        <Skeleton height={24} width={220} />
        <div style={s.spacer} />
        <Skeleton height={220} />
      </div>
    );
  }

  return (
    // key = identity of the saved state: after a save (or an external change)
    // the editor remounts and reseeds its rows — no syncing Effect.
    <SkillsEditor
      key={seedKey(linked.data, workspace.data)}
      linked={linked.data}
      all={workspace.data}
      saving={setSkills.isPending}
      onCommit={(rows, onError) =>
        setSkills.mutate({ agentId: agent.id, items: toItems(rows) }, { onError })
      }
    />
  );
}

function SkillsEditor({
  linked,
  all,
  saving,
  onCommit,
}: {
  linked: AgentSkill[];
  all: Skill[];
  saving: boolean;
  onCommit: (rows: SkillRow[], onError: () => void) => void;
}) {
  const t = useTranslations("agents");
  // Seeded once: the editor is keyed by the saved state, so it remounts instead of syncing.
  const [rows, setRows] = React.useState<SkillRow[]>(() => buildRows(linked, all));
  const [query, setQuery] = React.useState("");
  const [dragFrom, setDragFrom] = React.useState<number | null>(null);
  const [dragOver, setDragOver] = React.useState<number | null>(null);

  const filtering = query.trim().length > 0;
  const visible = filterRows(rows, query);

  // Optimistic: show the change at once, persist it, roll back on failure
  // (the global mutation-error toast explains why).
  const commit = (next: SkillRow[]) => {
    const prev = rows;
    setRows(next);
    onCommit(next, () => setRows(prev));
  };

  const toggle = (index: number) =>
    commit(rows.map((r, i) => (i === index ? { ...r, enabled: !r.enabled } : r)));

  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= rows.length) return;
    commit(moveItem(rows, from, to));
  };

  const endDrag = () => {
    setDragFrom(null);
    setDragOver(null);
  };

  const drag: RowDrag = {
    from: dragFrom,
    over: dragOver,
    start: setDragFrom,
    hover: (index) => {
      if (dragOver !== index) setDragOver(index);
    },
    drop: (index) => {
      if (dragFrom !== null) move(dragFrom, index);
      endDrag();
    },
    end: endDrag,
  };

  if (all.length === 0) {
    return (
      <div style={s.wrap}>
        <SkillsHeader enabled={0} total={0} saving={saving} query={query} onQuery={setQuery} />
        <div style={s.empty}>
          {t("skills.noWorkspaceSkills")}{" "}
          <Link href="/skills" style={s.link}>
            {t("skills.goToSkills")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={s.wrap}>
      <SkillsHeader
        enabled={countEnabled(rows)}
        total={rows.length}
        saving={saving}
        query={query}
        onQuery={setQuery}
      />
      <p style={s.hint}>{filtering ? t("skills.filterHint") : t("skills.orderHint")}</p>

      {visible.length === 0 ? (
        <div style={s.empty}>{t("skills.noMatch")}</div>
      ) : (
        <ol style={s.list} aria-label={t("skills.listLabel")}>
          {visible.map(({ row, index }) => (
            <SkillListItem
              key={row.skill.id}
              row={row}
              index={index}
              filtering={filtering}
              drag={drag}
              onToggle={() => toggle(index)}
              onStep={(dir) => move(index, enabledNeighbour(rows, index, dir))}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
