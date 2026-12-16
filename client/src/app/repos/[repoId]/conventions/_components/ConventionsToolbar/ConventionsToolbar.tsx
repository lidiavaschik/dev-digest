/* ConventionsToolbar — triage filter chips, the accepted-selection controls and
   the Create-skill entry point (shown once at least one candidate is accepted;
   disabled while the skill already holds exactly the selection). */
"use client";

import { FilterChips, type FilterChipsProps } from "./_components/FilterChips";
import { SelectionActions, type SelectionActionsProps } from "./_components/SelectionActions";
import { s } from "./styles";

export interface ConventionsToolbarProps {
  filter: FilterChipsProps;
  /** `total` comes from the accepted count of `filter.counts`. */
  selection: Omit<SelectionActionsProps, "total">;
}

export function ConventionsToolbar({ filter, selection }: ConventionsToolbarProps) {
  const accepted = filter.counts.accepted;
  return (
    <div style={s.bar}>
      <FilterChips {...filter} />
      <span style={s.spacer} />
      {accepted > 0 && <SelectionActions {...selection} total={accepted} />}
    </div>
  );
}
