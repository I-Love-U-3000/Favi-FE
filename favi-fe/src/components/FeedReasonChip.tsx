"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import type { FeedReasonDto } from "@/types";

export default function FeedReasonChip({ reason }: { reason?: FeedReasonDto | null }) {
  const t = useTranslations("HomePage.FeedReason");
  if (!reason || !["taste", "social", "explore", "new"].includes(reason.code)) return null;

  const label = reason.code === "taste"
    ? reason.clusterLabel?.trim() ? t("taste", { label: reason.clusterLabel }) : t("tasteFallback")
    : t(reason.code);
  const className = "inline-block max-w-full rounded-full glass-chip px-3 py-1 text-xs break-words";

  return (
    <div data-testid="feed-reason" className="min-w-0" onClick={(e) => e.stopPropagation()}>
      {reason.code === "taste" && reason.clusterId ? (
        <Link href={`/taste#cluster-${encodeURIComponent(reason.clusterId)}`} className={`${className} hover:underline focus-visible:outline focus-visible:outline-2`}>
          {label}
        </Link>
      ) : (
        <span className={className} title={reason.code === "explore" || reason.code === "new" ? t(`${reason.code}Hint`) : undefined}>{label}</span>
      )}
    </div>
  );
}
