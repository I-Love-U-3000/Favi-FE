"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { Dialog } from "primereact/dialog";
import { useRouter } from "@/i18n/routing";
import storyAPI from "@/lib/api/storyAPI";
import type { StoryViewerResponse } from "@/types";
import { useTranslations } from "next-intl";

interface StoryViewersDialogProps {
  visible: boolean;
  onHide: () => void;
  storyId: string;
}

export default function StoryViewersDialog({
  visible,
  onHide,
  storyId,
}: StoryViewersDialogProps) {
  const t = useTranslations("Stories");
  const router = useRouter();
  const [viewers, setViewers] = useState<StoryViewerResponse[]>([]);
  const [loading, setLoading] = useState(false);
  const hasLoadedRef = useRef(false);

  const handleHide = useCallback(
    (e?: any) => {
      if (e) {
        e.stopPropagation?.();
        e.preventDefault?.();
      }
      onHide();
    },
    [onHide]
  );

  const loadViewers = useCallback(async () => {
    if (!storyId || hasLoadedRef.current) return;

    hasLoadedRef.current = true;
    setLoading(true);
    try {
      const data = await storyAPI.getViewers(storyId);
      setViewers(data);
    } catch (error) {
      console.error("Failed to load viewers:", error);
      setViewers([]);
    } finally {
      setLoading(false);
    }
  }, [storyId]);

  useEffect(() => {
    if (visible && storyId) {
      hasLoadedRef.current = false;
      loadViewers();
    }
  }, [visible, storyId, loadViewers]);

  const timeAgo = useCallback(
    (dateString: string) => {
      const date = new Date(dateString);
      const now = new Date();
      const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

      if (seconds < 60) return t("JustNow");
      if (seconds < 3600) return t("MinutesAgo", { count: Math.floor(seconds / 60) });
      if (seconds < 86400) return t("HoursAgo", { count: Math.floor(seconds / 3600) });
      if (seconds < 604800) return t("DaysAgo", { count: Math.floor(seconds / 86400) });
      return date.toLocaleDateString();
    },
    [t]
  );

  const handleViewerClick = useCallback(
    (viewer: StoryViewerResponse) => {
      handleHide();
      router.push(`/profile/${viewer.viewerId}`);
    },
    [handleHide, router]
  );

  const headerNode = (
    <div className="flex items-center gap-2.5">
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
        style={{ backgroundColor: "var(--primary)" }}
      >
        <i className="pi pi-eye text-sm" />
      </div>
      <div>
        <h3 className="text-base font-semibold" style={{ color: "var(--text)" }}>
          {t("Views")}
        </h3>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
          {t("ViewsSubtitle")}
        </p>
      </div>
    </div>
  );

  return (
    <Dialog
      visible={visible}
      onHide={handleHide}
      header={headerNode}
      style={{ width: "90vw", maxWidth: "460px" }}
      className="rounded-2xl overflow-hidden shadow-2xl"
      contentClassName="!p-0"
      modal
      dismissableMask
      closeOnEscape
      baseZIndex={10020}
      appendTo={typeof document !== "undefined" ? document.body : undefined}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col" style={{ color: "var(--text)" }}>
        {loading ? (
          <div className="flex items-center justify-center h-48">
            <i className="pi pi-spin pi-spinner text-2xl" style={{ color: "var(--primary)" }} />
          </div>
        ) : viewers.length === 0 ? (
          <div className="flex items-center justify-center h-48 px-6 text-center">
            <div className="space-y-2">
              <div
                className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center"
                style={{ backgroundColor: "var(--primary-subtle)", color: "var(--primary)" }}
              >
                <i className="pi pi-eye-slash text-xl" />
              </div>
              <p className="text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
                {t("NoViewsYet")}
              </p>
            </div>
          </div>
        ) : (
          <div className="divide-y max-h-96 overflow-y-auto" style={{ borderColor: "var(--border)" }}>
            {viewers.map((viewer) => (
              <button
                key={viewer.viewerId}
                type="button"
                onClick={() => handleViewerClick(viewer)}
                className="w-full text-left px-4 py-3 flex items-center gap-3 transition-colors hover:bg-[var(--bg-hover)]"
              >
                {viewer.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={viewer.avatarUrl}
                    alt={viewer.displayName || viewer.username}
                    className="w-11 h-11 rounded-full object-cover border shrink-0"
                    style={{ borderColor: "var(--border)" }}
                  />
                ) : (
                  <div
                    className="w-11 h-11 rounded-full flex items-center justify-center font-semibold text-base shrink-0"
                    style={{ backgroundColor: "var(--primary-subtle)", color: "var(--primary)" }}
                  >
                    {(viewer.displayName || viewer.username)?.charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate" style={{ color: "var(--text)" }}>
                    {viewer.displayName || viewer.username}
                  </p>
                  <p className="text-xs truncate" style={{ color: "var(--text-secondary)" }}>
                    @{viewer.username}
                  </p>
                </div>

                <span className="text-xs shrink-0" style={{ color: "var(--text-secondary)" }}>
                  {timeAgo(viewer.viewedAt)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
