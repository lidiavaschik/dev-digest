"use client";

import { useTranslations } from "next-intl";
import { Badge, Icon } from "@devdigest/ui";
import { TYPE_META } from "@/lib/skill-type-meta";
import { handleTitleKey, type SkillRow } from "../../helpers";
import { s } from "./styles";

/** Drag state + callbacks shared by every row of the list (owned by the editor). */
export interface RowDrag {
  from: number | null;
  over: number | null;
  start: (index: number) => void;
  hover: (index: number) => void;
  drop: (index: number) => void;
  end: () => void;
}

export interface SkillListItemProps {
  row: SkillRow;
  /** Position in the FULL row list (not the filtered one). */
  index: number;
  filtering: boolean;
  drag: RowDrag;
  onToggle: () => void;
  /** Alt+↑/↓ on the handle: move to the previous / next enabled slot. */
  onStep: (dir: -1 | 1) => void;
}

/** One skill: drag handle, enabled checkbox, name, global-off badge, type chip. */
export function SkillListItem({ row, index, filtering, drag, onToggle, onStep }: SkillListItemProps) {
  const t = useTranslations("agents");
  const { skill } = row;
  const meta = TYPE_META[skill.type];
  const globallyOff = !skill.enabled;
  const canDrag = !filtering && row.enabled;
  const hovered = drag.over === index && drag.from !== null;

  return (
    <li
      data-testid="agent-skill-row"
      draggable={canDrag}
      onDragStart={(e) => {
        if (!canDrag) {
          e.preventDefault();
          return;
        }
        drag.start(index);
        e.dataTransfer.effectAllowed = "move";
        // Firefox won't start a drag without data.
        e.dataTransfer.setData("text/plain", skill.id);
      }}
      onDragOver={(e) => {
        // Only enabled rows are drop targets: unchecked skills keep their slot.
        if (drag.from === null || !row.enabled) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        drag.hover(index);
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (row.enabled) drag.drop(index);
        else drag.end();
      }}
      onDragEnd={drag.end}
      style={s.row({
        checked: row.enabled,
        dimmed: globallyOff,
        dragging: drag.from === index,
        dropAbove: hovered && drag.from! > index,
        dropBelow: hovered && drag.from! < index,
      })}
    >
      <button
        type="button"
        style={s.handle(canDrag)}
        disabled={!canDrag}
        aria-label={t("skills.reorder", { name: skill.name })}
        title={t(handleTitleKey(canDrag, filtering))}
        onKeyDown={(e) => {
          if (!e.altKey) return;
          if (e.key === "ArrowUp") {
            e.preventDefault();
            onStep(-1);
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            onStep(1);
          }
        }}
      >
        <Icon.Menu size={15} aria-hidden />
      </button>
      <button
        type="button"
        role="checkbox"
        aria-checked={row.enabled}
        aria-label={t("skills.enableFor", { name: skill.name })}
        onClick={onToggle}
        style={s.checkbox(row.enabled)}
      >
        {row.enabled && <Icon.Check size={12} style={s.checkIcon} />}
      </button>
      <span className="mono" style={s.name} title={skill.description || undefined} onClick={onToggle}>
        {skill.name}
      </span>
      {globallyOff && (
        <span title={t("skills.disabledGloballyHint")}>
          <Badge color="var(--warn)" icon="AlertTriangle" style={s.badge}>
            {t("skills.disabledGlobally")}
          </Badge>
        </span>
      )}
      <span style={s.type(meta.color, meta.bg)}>{skill.type}</span>
    </li>
  );
}
