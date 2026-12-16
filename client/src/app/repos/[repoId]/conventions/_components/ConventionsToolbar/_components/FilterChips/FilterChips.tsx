"use client";

import { useTranslations } from "next-intl";
import { Chip } from "@devdigest/ui";
import { FILTERS, type ConventionFilter } from "../../../../constants";

export interface FilterChipsProps {
  value: ConventionFilter;
  counts: Record<ConventionFilter, number>;
  onChange: (f: ConventionFilter) => void;
}

/** Pending / accepted / rejected triage chips with their counts. */
export function FilterChips({ value, counts, onChange }: FilterChipsProps) {
  const t = useTranslations("conventions");
  return (
    <>
      {FILTERS.map((f) => (
        <Chip key={f} active={value === f} count={counts[f]} onClick={() => onChange(f)}>
          {t(`page.filter.${f}`)}
        </Chip>
      ))}
    </>
  );
}
