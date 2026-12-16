/* CloneFailedBanner — shown above the PR table when the repo's latest clone
   job failed (Repo.clone_error). Without a clone nothing repo-intel-based works
   (index, conventions scan, review context), so the cause must be visible here
   rather than only in the jobs table. The fix is outside the app (token access),
   then the Refresh button already in the FilterBar retries the clone. */
"use client";

import { useTranslations } from "next-intl";
import { s } from "./styles";

export interface CloneFailedBannerProps {
  error: string;
}

export function CloneFailedBanner({ error }: CloneFailedBannerProps) {
  const t = useTranslations("prReview");
  return (
    <div role="alert" style={s.banner}>
      <strong>{t("cloneFailed.title")}</strong> — {error}
    </div>
  );
}
