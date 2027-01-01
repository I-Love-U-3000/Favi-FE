"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import { useRouter } from "@/i18n/routing";
import storyAPI from "@/lib/api/storyAPI";
import type { StoryResponse, StoryFeedResponse } from "@/types";
import { useTranslations } from "next-intl";
import StoryViewersDialog from "./StoryViewersDialog";
import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";

interface StoryViewerDialogProps {
  visible: boolean;
  onHide: () => void;
  initialStoryFeed?: StoryFeedResponse;
  initialProfileId?: string;
  archivedStories?: StoryResponse[];
  onNSFWConfirm?: (storyId: string) => void;
  isNSFWConfirmed?: (storyId: string) => boolean;
  onStoriesViewed?: () => void;
  onViewerReady?: () => void;
}

const STORY_DURATION_MS = 5000;

export default function StoryViewerDialog({
  visible,
  onHide,
  initialStoryFeed,
  initialProfileId,
  archivedStories = [],
  onNSFWConfirm,
  isNSFWConfirmed = () => false,
  onStoriesViewed,
}: StoryViewerDialogProps) {
  const t = useTranslations("Stories");
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useOverlay();

  const [storyFeeds, setStoryFeeds] = useState<StoryFeedResponse[]>([]);
  const [currentFeedIndex, setCurrentFeedIndex] = useState(0);
  const [currentStoryIndex, setCurrentStoryIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [viewersDialogVisible, setViewersDialogVisible] = useState(false);
  const [nsfwConfirmedStories, setNsfwConfirmedStories] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"archive" | "delete" | null>(null);
  const [isViewingArchived, setIsViewingArchived] = useState(false);
  const [autoPlayEnabled, setAutoPlayEnabled] = useState(true);

  const loadingRef = useRef(false);
  const storyStateRef = useRef({
    currentFeedIndex: 0,
    currentStoryIndex: 0,
    storyFeeds: [] as StoryFeedResponse[],
  });

  useEffect(() => {
    storyStateRef.current = { currentFeedIndex, currentStoryIndex, storyFeeds };
  }, [currentFeedIndex, currentStoryIndex, storyFeeds]);

  const isStoryNSFWConfirmed = (storyId: string) =>
    isNSFWConfirmed(storyId) || nsfwConfirmedStories.has(storyId);

  const confirmStoryNSFW = (storyId: string) => {
    setNsfwConfirmedStories((prev) => new Set(prev).add(storyId));
    onNSFWConfirm?.(storyId);
  };

  const nextStory = useCallback(() => {
    const { currentFeedIndex: fIdx, currentStoryIndex: sIdx, storyFeeds: feeds } = storyStateRef.current;
    const feed = feeds[fIdx];
    if (!feed || feeds.length === 0) return;

    if (sIdx < feed.stories.length - 1) {
      setCurrentStoryIndex(sIdx + 1);
    } else if (fIdx < feeds.length - 1) {
      setCurrentFeedIndex(fIdx + 1);
      setCurrentStoryIndex(0);
    } else {
      onHide();
    }
  }, [onHide]);

  const prevStory = useCallback(() => {
    const { currentFeedIndex: fIdx, currentStoryIndex: sIdx, storyFeeds: feeds } = storyStateRef.current;
    if (feeds.length === 0) return;

    if (sIdx > 0) {
      setCurrentStoryIndex(sIdx - 1);
    } else if (fIdx > 0) {
      const prevFeed = feeds[fIdx - 1];
      if (prevFeed && prevFeed.stories.length > 0) {
        setCurrentFeedIndex(fIdx - 1);
        setCurrentStoryIndex(prevFeed.stories.length - 1);
      }
    }
  }, []);

  const loadStories = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      let feed: StoryFeedResponse[] = [];
      if (archivedStories && archivedStories.length > 0) {
        setIsViewingArchived(true);
        const profileIds = Array.from(new Set(archivedStories.map((s) => s.profileId)));
        feed = profileIds.map((profileId) => {
          const profileStories = archivedStories.filter((s) => s.profileId === profileId);
          const profile = profileStories[0];
          return {
            profileId,
            profileUsername: profile.profileUsername,
            profileAvatarUrl: profile.profileAvatarUrl || null,
            stories: profileStories,
          };
        });
      } else {
        setIsViewingArchived(false);
        if (initialStoryFeed) {
          if (!initialStoryFeed.profileId || !initialStoryFeed.profileUsername || !initialStoryFeed.stories) {
            throw new Error(t("LoadFailed"));
          }
          feed = [initialStoryFeed];
        } else if (initialProfileId) {
          const profileStories = await storyAPI.getByProfile(initialProfileId);
          const list = Array.isArray(profileStories) ? profileStories : [];
          const now = new Date();
          const active = list.filter((s) => !s.expiresAt || new Date(s.expiresAt) > now);
          if (active.length > 0) {
            const first = active[0];
            feed = [
              {
                profileId: first.profileId || initialProfileId,
                profileUsername: first.profileUsername,
                profileAvatarUrl: first.profileAvatarUrl || null,
                stories: active,
              },
            ];
          } else {
            const feedRes = await storyAPI.getFeed(1, 50);
            const allFeeds = feedRes?.data || feedRes?.items || (Array.isArray(feedRes) ? feedRes : []);
            const idx = allFeeds.findIndex((f: any) => f.profileId === initialProfileId);
            feed = idx >= 0 ? [allFeeds[idx]] : [];
          }
        } else {
          const feedRes = await storyAPI.getFeed(1, 50);
          feed = feedRes?.data || feedRes?.items || (Array.isArray(feedRes) ? feedRes : []);
        }
      }

      if (!feed || feed.length === 0) {
        setStoryFeeds([]);
      } else {
        setStoryFeeds(feed);
        setCurrentFeedIndex(0);
        setCurrentStoryIndex(0);
        setViewersDialogVisible(false);
        setNsfwConfirmedStories(new Set());
      }
    } catch (e: any) {
      setError(e?.error || e?.message || t("LoadFailed"));
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  }, [archivedStories, initialStoryFeed, initialProfileId, t]);

  // Load when dialog opens; notify parent when closing
  useEffect(() => {
    if (!visible) {
      setAutoPlayEnabled(true);
      setViewersDialogVisible(false);
      setConfirmAction(null);
      setError(null);
      return;
    }
    loadStories();
    return () => {
      onStoriesViewed?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Lock body scroll & keyboard navigation
  useEffect(() => {
    if (!visible) return;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (viewersDialogVisible || confirmAction !== null) return;
      if (e.key === "Escape") {
        onHide();
      } else if (e.key === "ArrowRight") {
        nextStory();
      } else if (e.key === "ArrowLeft") {
        prevStory();
      } else if (e.key === " ") {
        e.preventDefault();
        setAutoPlayEnabled((prev) => !prev);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [visible, viewersDialogVisible, confirmAction, onHide, nextStory, prevStory]);

  const currentFeed = storyFeeds[currentFeedIndex];
  const currentStory = currentFeed?.stories[currentStoryIndex];

  // Auto-advance timer (restarts cleanly on every story change)
  useEffect(() => {
    if (!visible || loading || viewersDialogVisible || confirmAction !== null || !autoPlayEnabled || !currentStory) return;
    if (currentStory.isNSFW && !isStoryNSFWConfirmed(currentStory.id)) return;

    const timer = setTimeout(() => {
      nextStory();
    }, STORY_DURATION_MS);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, loading, viewersDialogVisible, confirmAction, autoPlayEnabled, currentFeedIndex, currentStoryIndex, currentStory?.id, nsfwConfirmedStories, nextStory]);

  // Record view when story is shown
  useEffect(() => {
    if (!visible || loading || isViewingArchived || !currentStory) return;
    if (!currentStory.hasViewed) {
      storyAPI.recordView(currentStory.id).catch(console.error);
      currentStory.hasViewed = true;
    }
  }, [visible, loading, isViewingArchived, currentStory]);

  const removeCurrentStoryLocally = () => {
    if (!currentStory || !currentFeed) return;
    const isLastInFeed = currentFeed.stories.length <= 1;
    setStoryFeeds((prev) =>
      prev
        .map((feed, idx) =>
          idx === currentFeedIndex
            ? { ...feed, stories: feed.stories.filter((s) => s.id !== currentStory.id) }
            : feed
        )
        .filter((feed) => feed.stories.length > 0)
    );

    if (isLastInFeed) {
      if (storyFeeds.length <= 1) {
        onHide();
      } else {
        setCurrentFeedIndex((prev) => Math.max(0, Math.min(prev, storyFeeds.length - 2)));
        setCurrentStoryIndex(0);
      }
    } else if (currentStoryIndex >= currentFeed.stories.length - 1) {
      setCurrentStoryIndex(Math.max(0, currentStoryIndex - 1));
    }
  };

  const handleArchiveClick = () => {
    if (!currentStory || archiving) return;
    setConfirmAction("archive");
  };

  const performArchive = async () => {
    if (!currentStory || archiving) return;
    try {
      setArchiving(true);
      await storyAPI.archive(currentStory.id);
      setConfirmAction(null);
      showToast({
        severity: "success",
        summary: t("SuccessTitle"),
        detail: t("ArchiveSuccess"),
      });
      removeCurrentStoryLocally();
    } catch (e: any) {
      showToast({
        severity: "error",
        summary: t("ErrorTitle"),
        detail: e?.error || e?.message || t("ArchiveError"),
      });
    } finally {
      setArchiving(false);
    }
  };

  const performDelete = async () => {
    if (!currentStory || deleting) return;
    try {
      setDeleting(true);
      await storyAPI.delete(currentStory.id);
      setConfirmAction(null);
      showToast({
        severity: "success",
        summary: t("SuccessTitle"),
        detail: t("DeleteSuccess"),
      });
      removeCurrentStoryLocally();
    } catch (e: any) {
      showToast({
        severity: "error",
        summary: t("ErrorTitle"),
        detail: e?.error || e?.message || t("DeleteError"),
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteClick = () => {
    if (!currentStory || deleting) return;
    setConfirmAction("delete");
  };

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    if (seconds < 60) return t("JustNow");
    if (seconds < 3600) return t("MinutesAgo", { count: Math.floor(seconds / 60) });
    if (seconds < 86400) return t("HoursAgo", { count: Math.floor(seconds / 3600) });
    if (seconds < 604800) return t("DaysAgo", { count: Math.floor(seconds / 86400) });
    return date.toLocaleDateString();
  };

  if (!visible) return null;

  const isFirstStory = currentFeedIndex === 0 && currentStoryIndex === 0;
  const isLastStory =
    !!currentFeed &&
    currentFeedIndex === storyFeeds.length - 1 &&
    currentStoryIndex === currentFeed.stories.length - 1;

  // Loading state
  if (loading) {
    return (
      <div
        className="fixed inset-0 z-[9990] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center gap-3 text-white"
        onClick={onHide}
      >
        <i className="pi pi-spin pi-spinner text-3xl" style={{ color: "var(--primary)" }} />
        <div className="text-sm opacity-80">{t("Loading")}</div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div
        className="fixed inset-0 z-[9990] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={onHide}
      >
        <div
          className="w-full max-w-sm rounded-2xl border p-6 text-center space-y-4 shadow-2xl"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-12 h-12 mx-auto rounded-xl bg-red-500/15 text-red-500 flex items-center justify-center">
            <i className="pi pi-exclamation-triangle text-xl" />
          </div>
          <div>
            <h3 className="text-base font-semibold">{t("LoadFailed")}</h3>
            <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
              {error}
            </p>
          </div>
          <div className="flex gap-2 justify-center">
            <Button label={t("Close")} className="p-button-text" onClick={onHide} />
            <Button label={t("TryAgain")} icon="pi pi-refresh" onClick={() => void loadStories()} />
          </div>
        </div>
      </div>
    );
  }

  // Empty state
  if (storyFeeds.length === 0 || !currentStory || !currentFeed) {
    return (
      <div
        className="fixed inset-0 z-[9990] bg-black/90 backdrop-blur-sm flex items-center justify-center p-4"
        onClick={onHide}
      >
        <div
          className="w-full max-w-sm rounded-2xl border p-6 text-center space-y-4 shadow-2xl"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center"
            style={{ backgroundColor: "var(--primary-subtle)", color: "var(--primary)" }}
          >
            <i className="pi pi-images text-xl" />
          </div>
          <div>
            <h3 className="text-base font-semibold">{t("NoStoriesTitle")}</h3>
            <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
              {initialProfileId || initialStoryFeed ? t("NoStoriesProfile") : t("NoStoriesMoment")}
            </p>
          </div>
          <Button label={t("Close")} onClick={onHide} />
        </div>
      </div>
    );
  }

  const mediaSrc = currentStory.mediaUrl || currentStory.thumbnailUrl || "";
  const isVideo =
    mediaSrc.endsWith(".mp4") || mediaSrc.endsWith(".mov") || mediaSrc.endsWith(".webm");
  const isBlurred = currentStory.isNSFW && !isStoryNSFWConfirmed(currentStory.id);
  const isOwner = user?.id === currentStory.profileId;

  return (
    <div
      className="fixed inset-0 z-[9990] bg-black/92 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 touch-none"
      onClick={onHide}
    >
      {/* Desktop close button */}
      <button
        type="button"
        onClick={onHide}
        className="hidden sm:flex fixed top-4 right-4 z-30 w-10 h-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
        aria-label={t("Close")}
        title={t("Close")}
      >
        <i className="pi pi-times text-base" />
      </button>

      {/* Desktop prev button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          prevStory();
        }}
        disabled={isFirstStory}
        aria-label={t("Previous")}
        title={t("Previous")}
        className={`hidden sm:flex mr-4 w-10 h-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors shrink-0 ${
          isFirstStory ? "opacity-30 cursor-not-allowed" : "hover:bg-white/20"
        }`}
      >
        <i className="pi pi-chevron-left text-base" />
      </button>

      {/* Framed 9:16 story card */}
      <div
        className="relative w-full h-full sm:w-auto sm:h-[90vh] sm:max-h-[820px] sm:aspect-[9/16] sm:rounded-2xl sm:border sm:border-white/15 bg-black overflow-hidden shadow-2xl flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Story media */}
        {isVideo ? (
          <video
            src={mediaSrc}
            className={`w-full h-full object-contain transition-all duration-300 ${isBlurred ? "blur-3xl scale-105" : ""}`}
            autoPlay
            playsInline
            muted
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mediaSrc}
            alt={currentFeed.profileUsername}
            className={`w-full h-full object-contain transition-all duration-300 ${isBlurred ? "blur-3xl scale-105" : ""}`}
          />
        )}

        {/* Top gradient + progress + header */}
        <div className="absolute top-0 left-0 right-0 z-20 p-3 pt-3 bg-gradient-to-b from-black/75 via-black/35 to-transparent">
          {/* Progress bars */}
          <div className="flex gap-1 mb-3">
            {currentFeed.stories.map((s, idx) => {
              const isPast = idx < currentStoryIndex;
              const isCurrent = idx === currentStoryIndex;
              return (
                <div
                  key={s.id}
                  className="flex-1 h-1 bg-white/30 rounded-full overflow-hidden"
                >
                  <div
                    key={isCurrent ? `${currentFeedIndex}-${currentStoryIndex}-${autoPlayEnabled}` : s.id}
                    className={`h-full bg-white rounded-full ${
                      isCurrent && autoPlayEnabled && !viewersDialogVisible && confirmAction === null && !isBlurred ? "animate-progress" : ""
                    }`}
                    style={{
                      width: isPast ? "100%" : isCurrent && (!autoPlayEnabled || viewersDialogVisible || confirmAction !== null) ? "50%" : "0%",
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* Header row */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onHide();
                router.push(`/profile/${currentFeed.profileId}`);
              }}
              className="flex items-center gap-2.5 min-w-0 text-left group"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentFeed.profileAvatarUrl || "/avatar-default.svg"}
                alt={currentFeed.profileUsername}
                className="w-9 h-9 rounded-full object-cover border border-white/60 shrink-0 group-hover:scale-105 transition-transform"
              />
              <div className="min-w-0 text-white">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold truncate">{currentFeed.profileUsername}</span>
                  {isViewingArchived && (
                    <span className="text-[10px] font-medium bg-white/20 px-2 py-0.5 rounded-full shrink-0">
                      {t("Archived")}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-white/75">{formatTimeAgo(currentStory.createdAt)}</div>
              </div>
            </button>

            {/* Controls */}
            <div className="flex items-center gap-1 shrink-0">
              {isOwner && !isViewingArchived && (
                <button
                  type="button"
                  onClick={handleArchiveClick}
                  disabled={archiving}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors disabled:opacity-50"
                  title={t("ArchiveTitle")}
                  aria-label={t("ArchiveTitle")}
                >
                  <i className={`pi ${archiving ? "pi-spin pi-spinner" : "pi-box"} text-xs`} />
                </button>
              )}

              {isOwner && isViewingArchived && (
                <button
                  type="button"
                  onClick={() =>
                    showToast({
                      severity: "info",
                      summary: t("Unarchive"),
                      detail: t("UnarchiveComingSoon"),
                    })
                  }
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                  title={t("Unarchive")}
                  aria-label={t("Unarchive")}
                >
                  <i className="pi pi-undo text-xs" />
                </button>
              )}

              {isOwner && (
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  disabled={deleting}
                  className="w-8 h-8 rounded-full bg-red-500/75 hover:bg-red-500 text-white flex items-center justify-center transition-colors disabled:opacity-50"
                  title={t("DeleteTitle")}
                  aria-label={t("DeleteTitle")}
                >
                  <i className={`pi ${deleting ? "pi-spin pi-spinner" : "pi-trash"} text-xs`} />
                </button>
              )}

              <button
                type="button"
                onClick={() => setAutoPlayEnabled((prev) => !prev)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                title={autoPlayEnabled ? t("Pause") : t("Play")}
                aria-label={autoPlayEnabled ? t("Pause") : t("Play")}
              >
                <i className={`pi ${autoPlayEnabled ? "pi-pause" : "pi-play"} text-xs`} />
              </button>

              <button
                type="button"
                onClick={onHide}
                className="sm:hidden w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                aria-label={t("Close")}
                title={t("Close")}
              >
                <i className="pi pi-times text-xs" />
              </button>
            </div>
          </div>
        </div>

        {/* NSFW overlay */}
        {isBlurred && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-6">
            <div className="text-center space-y-3 bg-black/65 backdrop-blur-md border border-white/15 rounded-2xl p-5 max-w-xs">
              <i className="pi pi-eye-slash text-2xl text-white/80" />
              <div className="text-sm font-semibold text-white">{t("SensitiveContent")}</div>
              <Button
                label={t("ShowNSFW")}
                icon="pi pi-eye"
                size="small"
                onClick={() => confirmStoryNSFW(currentStory.id)}
              />
            </div>
          </div>
        )}

        {/* Tap zones for mobile/card navigation */}
        <button
          type="button"
          onClick={prevStory}
          disabled={isFirstStory}
          aria-label={t("Previous")}
          className="absolute left-0 top-20 bottom-16 w-1/3 z-10 cursor-pointer disabled:cursor-default bg-transparent border-0"
        />
        <button
          type="button"
          onClick={nextStory}
          aria-label={t("Next")}
          className="absolute right-0 top-20 bottom-16 w-1/3 z-10 cursor-pointer bg-transparent border-0"
        />

        {/* Bottom bar: view count for story owner */}
        {isOwner && (
          <div className="absolute bottom-0 left-0 right-0 z-20 p-4 bg-gradient-to-t from-black/70 to-transparent flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewersDialogVisible(true)}
              className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
            >
              <i className="pi pi-eye text-xs" />
              <span>
                {currentStory.viewCount === 1
                  ? t("ViewCountSingle")
                  : t("ViewsCount", { count: currentStory.viewCount })}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Desktop next button */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          nextStory();
        }}
        disabled={isLastStory}
        aria-label={t("Next")}
        title={t("Next")}
        className={`hidden sm:flex ml-4 w-10 h-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors shrink-0 ${
          isLastStory ? "opacity-30 cursor-not-allowed" : "hover:bg-white/20"
        }`}
      >
        <i className="pi pi-chevron-right text-base" />
      </button>

      {/* Viewers dialog */}
      <StoryViewersDialog
        visible={viewersDialogVisible}
        onHide={() => setViewersDialogVisible(false)}
        storyId={currentStory.id}
      />

      {/* Archive / Delete confirmation dialog */}
      <Dialog
        visible={confirmAction !== null}
        onHide={() => {
          if (!archiving && !deleting) setConfirmAction(null);
        }}
        modal
        dismissableMask={!archiving && !deleting}
        closeOnEscape={!archiving && !deleting}
        baseZIndex={10030}
        appendTo={typeof document !== "undefined" ? document.body : undefined}
        style={{ width: "90vw", maxWidth: "420px" }}
        className="rounded-2xl overflow-hidden shadow-2xl"
        header={
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center text-white shrink-0"
              style={{
                backgroundColor: confirmAction === "delete" ? "var(--error)" : "var(--primary)",
              }}
            >
              <i className={`pi ${confirmAction === "delete" ? "pi-trash" : "pi-box"} text-sm`} />
            </div>
            <h3 className="text-base font-semibold" style={{ color: "var(--text)" }}>
              {confirmAction === "delete" ? t("DeleteConfirmHeader") : t("ArchiveConfirmHeader")}
            </h3>
          </div>
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button
              label={t("Cancel")}
              className="p-button-text"
              onClick={() => setConfirmAction(null)}
              disabled={archiving || deleting}
            />
            {confirmAction === "delete" ? (
              <Button
                label={t("Delete")}
                icon={deleting ? "pi pi-spin pi-spinner" : "pi pi-trash"}
                severity="danger"
                onClick={() => void performDelete()}
                disabled={deleting}
              />
            ) : (
              <Button
                label={t("Archive")}
                icon={archiving ? "pi pi-spin pi-spinner" : "pi pi-box"}
                onClick={() => void performArchive()}
                disabled={archiving}
              />
            )}
          </div>
        }
      >
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          {confirmAction === "delete" ? t("DeleteConfirmMessage") : t("ArchiveConfirmMessage")}
        </p>
      </Dialog>
    </div>
  );
}
