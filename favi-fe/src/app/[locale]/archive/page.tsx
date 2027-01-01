"use client";

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";
import { Link, useRouter } from "@/i18n/routing";
import postAPI from "@/lib/api/postAPI";
import storyAPI from "@/lib/api/storyAPI";
import type { PostResponse, StoryResponse } from "@/types";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "primereact/button";
import PostCard from "@/components/PostCard";
import StoryViewerDialog from "@/components/StoryViewerDialog";
import PostSkeleton from "@/components/PostSkeleton";

export default function ArchivePage() {
  const { isAuthenticated } = useAuth();
  const { confirm, showToast } = useOverlay();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("ArchivePage");

  const [posts, setPosts] = useState<PostResponse[]>([]);
  const [stories, setStories] = useState<StoryResponse[]>([]);
  const [postPage, setPostPage] = useState(1);
  const [hasNextPosts, setHasNextPosts] = useState(false);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unarchiving, setUnarchiving] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<"posts" | "stories">("posts");
  const [viewerOpen, setViewerOpen] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string | undefined>();
  const [selectedStories, setSelectedStories] = useState<StoryResponse[]>([]);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [nsfwConfirmedStories, setNsfwConfirmedStories] = useState<Set<string>>(new Set());

  const onViewerReady = useCallback(() => {
    setViewerLoading(false);
  }, []);

  const onNSFWConfirm = useCallback((storyId: string) => {
    setNsfwConfirmedStories(prev => new Set(prev).add(storyId));
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }

    const loadArchived = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await postAPI.getArchived(1, 10);
        const archivedPosts = result.data || result.items || [];
        const fullPosts = await Promise.all(
          archivedPosts.map((post) => postAPI.getById(post.id))
        );

        setPosts(fullPosts);
        setPostPage(1);
        setHasNextPosts(result.hasNext ?? false);

        const archivedStories = await storyAPI.getArchived();
        setStories(archivedStories);
      } catch (e: any) {
        setError(e?.error || e?.message || t("LoadFailed"));
      } finally {
        setLoading(false);
      }
    };

    loadArchived();
  }, [isAuthenticated, router, t]);

  const handleLoadMorePosts = async () => {
    if (loadingMorePosts || !hasNextPosts) return;
    setLoadingMorePosts(true);
    try {
      const nextPage = postPage + 1;
      const result = await postAPI.getArchived(nextPage, 10);
      const archivedPosts = result.data || result.items || [];
      const fullPosts = await Promise.all(
        archivedPosts.map((post) => postAPI.getById(post.id))
      );
      setPosts((prev) => [...prev, ...fullPosts]);
      setPostPage(result.page || nextPage);
      setHasNextPosts(result.hasNext ?? false);
    } catch (e: any) {
      showToast({
        severity: "error",
        summary: t("Title"),
        detail: e?.error || e?.message || t("LoadFailed"),
        life: 3000,
      });
    } finally {
      setLoadingMorePosts(false);
    }
  };

  const handleUnarchive = (postId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    confirm({
      header: t("UnarchiveHeader"),
      message: t("UnarchiveConfirm"),
      icon: "pi pi-undo",
      acceptLabel: t("UnarchiveAction"),
      rejectLabel: t("CancelAction"),
      acceptClassName: "rounded-xl px-4 py-2 text-sm",
      rejectClassName: "p-button-text rounded-xl px-4 py-2 text-sm",
      accept: async () => {
        try {
          setUnarchiving(prev => new Set(prev).add(postId));
          await postAPI.unarchive(postId);
          setPosts(prev => prev.filter(p => p.id !== postId));
          showToast({
            severity: "success",
            summary: t("Title"),
            detail: t("PostUnarchived"),
            life: 3000,
          });
        } catch (err: any) {
          showToast({
            severity: "error",
            summary: t("Title"),
            detail: err?.error || err?.message || t("UnarchiveFailed"),
            life: 3000,
          });
        } finally {
          setUnarchiving(prev => {
            const next = new Set(prev);
            next.delete(postId);
            return next;
          });
        }
      },
    });
  };

  const handlePermanentDelete = (postId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    confirm({
      header: t("DeletePostHeader"),
      message: t("DeletePostConfirm"),
      icon: "pi pi-exclamation-triangle",
      acceptLabel: t("DeleteForeverAction"),
      rejectLabel: t("CancelAction"),
      acceptClassName: "p-button-danger rounded-xl px-4 py-2 text-sm",
      rejectClassName: "p-button-text rounded-xl px-4 py-2 text-sm",
      accept: async () => {
        try {
          setDeleting(prev => new Set(prev).add(postId));
          await postAPI.permanentDelete(postId);
          setPosts(prev => prev.filter(p => p.id !== postId));
          showToast({
            severity: "success",
            summary: t("Title"),
            detail: t("PostDeleted"),
            life: 3000,
          });
        } catch (err: any) {
          showToast({
            severity: "error",
            summary: t("Title"),
            detail: err?.error || err?.message || t("DeletePostFailed"),
            life: 3000,
          });
        } finally {
          setDeleting(prev => {
            const next = new Set(prev);
            next.delete(postId);
            return next;
          });
        }
      },
    });
  };

  const handleDeleteStory = (storyId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    confirm({
      header: t("DeleteStoryHeader"),
      message: t("DeleteStoryConfirm"),
      icon: "pi pi-exclamation-triangle",
      acceptLabel: t("DeleteForeverAction"),
      rejectLabel: t("CancelAction"),
      acceptClassName: "p-button-danger rounded-xl px-4 py-2 text-sm",
      rejectClassName: "p-button-text rounded-xl px-4 py-2 text-sm",
      accept: async () => {
        try {
          setDeleting(prev => new Set(prev).add(storyId));
          await storyAPI.delete(storyId);
          setStories(prev => prev.filter(s => s.id !== storyId));
          showToast({
            severity: "success",
            summary: t("Title"),
            detail: t("StoryDeleted"),
            life: 3000,
          });
        } catch (err: any) {
          showToast({
            severity: "error",
            summary: t("Title"),
            detail: err?.error || err?.message || t("DeleteStoryFailed"),
            life: 3000,
          });
        } finally {
          setDeleting(prev => {
            const next = new Set(prev);
            next.delete(storyId);
            return next;
          });
        }
      },
    });
  };

  if (!isAuthenticated) {
    return null;
  }

  const totalCount = posts.length + stories.length;

  return (
    <div
      className="min-h-screen px-4 py-8 sm:px-6"
      style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}
    >
      <div className="mx-auto max-w-6xl">
        {/* Header */}
        <div
          className="mb-6 pb-6 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="flex items-start gap-4">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: "var(--primary-subtle)",
                color: "var(--primary)",
              }}
            >
              <i className="pi pi-box text-xl" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{t("Title")}</h1>
              <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
                {t("Subtitle")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-center">
            <span
              className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium border"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border)",
                color: "var(--text-secondary)",
              }}
            >
              {t("ItemCount", { count: totalCount })}
            </span>
            <Link
              href="/recycle-bin"
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              <i className="pi pi-trash text-xs" style={{ color: "var(--text-secondary)" }} />
              <span>{t("GoToRecycleBin")}</span>
            </Link>
          </div>
        </div>

        {/* Tabs */}
        <div
          className="mb-6 inline-flex items-center gap-1 p-1 rounded-xl border"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border)",
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab("posts")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all"
            style={
              activeTab === "posts"
                ? {
                    backgroundColor: "var(--primary)",
                    color: "#ffffff",
                  }
                : {
                    backgroundColor: "transparent",
                    color: "var(--text-secondary)",
                  }
            }
          >
            <i className="pi pi-images text-xs" />
            <span>{t("PostsTab")}</span>
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
              style={
                activeTab === "posts"
                  ? { backgroundColor: "rgba(255,255,255,0.2)", color: "#ffffff" }
                  : { backgroundColor: "var(--bg-hover)", color: "var(--text-secondary)" }
              }
            >
              {posts.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("stories")}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all"
            style={
              activeTab === "stories"
                ? {
                    backgroundColor: "var(--primary)",
                    color: "#ffffff",
                  }
                : {
                    backgroundColor: "transparent",
                    color: "var(--text-secondary)",
                  }
            }
          >
            <i className="pi pi-history text-xs" />
            <span>{t("StoriesTab")}</span>
            <span
              className="px-2 py-0.5 rounded-full text-[11px] font-semibold"
              style={
                activeTab === "stories"
                  ? { backgroundColor: "rgba(255,255,255,0.2)", color: "#ffffff" }
                  : { backgroundColor: "var(--bg-hover)", color: "var(--text-secondary)" }
              }
            >
              {stories.length}
            </span>
          </button>
        </div>

        {/* Loading */}
        {loading && activeTab === "posts" && (
          <PostSkeleton variant="card" count={6} />
        )}
        {loading && activeTab === "stories" && (
          <div
            className="rounded-2xl border py-16 px-6 text-center"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border)",
              color: "var(--text-secondary)",
            }}
          >
            <i className="pi pi-spin pi-spinner text-2xl mb-3 block" />
            <p className="text-sm">{t("Loading")}</p>
          </div>
        )}

        {/* Error */}
        {error && (
          <div
            className="rounded-2xl border py-12 px-6 text-center"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border)",
              color: "var(--error)",
            }}
          >
            <i className="pi pi-exclamation-triangle text-2xl mb-3 block" />
            <p className="text-sm font-medium">{error}</p>
          </div>
        )}

        {/* Empty Posts */}
        {!loading && !error && activeTab === "posts" && posts.length === 0 && (
          <div
            className="rounded-2xl border py-16 px-6 text-center"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border)",
            }}
          >
            <div
              className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: "var(--bg-hover)",
                color: "var(--text-secondary)",
              }}
            >
              <i className="pi pi-inbox text-2xl" />
            </div>
            <p className="text-base font-semibold">{t("EmptyPosts")}</p>
            <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
              {t("EmptyPostsHint")}
            </p>
          </div>
        )}

        {/* Empty Stories */}
        {!loading && !error && activeTab === "stories" && stories.length === 0 && (
          <div
            className="rounded-2xl border py-16 px-6 text-center"
            style={{
              backgroundColor: "var(--bg-secondary)",
              borderColor: "var(--border)",
            }}
          >
            <div
              className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
              style={{
                backgroundColor: "var(--bg-hover)",
                color: "var(--text-secondary)",
              }}
            >
              <i className="pi pi-history text-2xl" />
            </div>
            <p className="text-base font-semibold">{t("EmptyStories")}</p>
            <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
              {t("EmptyStoriesHint")}
            </p>
          </div>
        )}

        {/* Posts Grid */}
        {!loading && !error && activeTab === "posts" && posts.length > 0 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {posts.map((post) => (
                <div
                  key={post.id}
                  className="relative rounded-2xl overflow-hidden border group transition-shadow hover:shadow-md"
                  style={{
                    backgroundColor: "var(--bg-secondary)",
                    borderColor: "var(--border)",
                  }}
                >
                  {/* Action overlay */}
                  <div className="absolute top-3 right-3 z-10 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex gap-2">
                    <Button
                      type="button"
                      size="small"
                      icon={unarchiving.has(post.id) ? "pi pi-spin pi-spinner" : "pi pi-undo"}
                      label={unarchiving.has(post.id) ? undefined : t("UnarchiveAction")}
                      disabled={unarchiving.has(post.id)}
                      onClick={(e) => handleUnarchive(post.id, e)}
                      className="rounded-xl shadow-md text-xs !px-3 !py-2"
                    />
                    <Button
                      type="button"
                      size="small"
                      severity="danger"
                      icon={deleting.has(post.id) ? "pi pi-spin pi-spinner" : "pi pi-trash"}
                      label={deleting.has(post.id) ? undefined : t("DeleteForeverAction")}
                      disabled={deleting.has(post.id)}
                      onClick={(e) => handlePermanentDelete(post.id, e)}
                      className="rounded-xl shadow-md text-xs !px-3 !py-2"
                    />
                  </div>

                  <PostCard post={post} />
                </div>
              ))}
              {loadingMorePosts && (
                <PostSkeleton variant="card" count={3} wrap={false} />
              )}
            </div>

            {!loadingMorePosts && hasNextPosts && (
              <div className="mt-8 flex justify-center">
                <Button
                  type="button"
                  label={t("LoadMore")}
                  icon="pi pi-chevron-down"
                  outlined
                  onClick={handleLoadMorePosts}
                  className="rounded-full px-6 py-2.5 text-sm font-medium"
                />
              </div>
            )}
          </>
        )}

        {/* Stories Grid */}
        {!loading && !error && activeTab === "stories" && stories.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {stories.map((story) => (
              <div
                key={story.id}
                className="relative aspect-[9/16] rounded-2xl overflow-hidden border group cursor-pointer transition-shadow hover:shadow-md"
                style={{
                  backgroundColor: "var(--bg-secondary)",
                  borderColor: "var(--border)",
                }}
                onClick={(e) => {
                  e.preventDefault();
                  const profileStories = stories.filter(s => s.profileId === story.profileId);
                  if (profileStories.length > 0) {
                    setViewerLoading(true);
                    setSelectedStories(profileStories);
                    setSelectedProfileId(story.profileId);
                    setViewerOpen(true);
                  }
                }}
              >
                {story.mediaUrl.endsWith(".mp4") || story.mediaUrl.endsWith(".mov") || story.mediaUrl.endsWith(".webm") ? (
                  <video
                    src={story.mediaUrl}
                    className="w-full h-full object-cover"
                    muted
                  />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={story.thumbnailUrl || story.mediaUrl}
                    alt={t("StoryAlt")}
                    className="w-full h-full object-cover"
                  />
                )}

                {viewerLoading && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <i className="pi pi-spin pi-spinner text-white text-2xl" />
                  </div>
                )}

                {/* Delete button overlay */}
                <div className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                  <Button
                    type="button"
                    size="small"
                    severity="danger"
                    rounded
                    icon={deleting.has(story.id) ? "pi pi-spin pi-spinner" : "pi pi-trash"}
                    disabled={deleting.has(story.id)}
                    aria-label={t("DeleteForeverAction")}
                    onClick={(e) => handleDeleteStory(story.id, e)}
                    className="!w-8 !h-8 shadow-md"
                  />
                </div>

                {/* Date overlay */}
                <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/70 via-black/30 to-transparent text-white text-xs font-medium">
                  {new Date(story.createdAt).toLocaleDateString(locale)}
                </div>

                {/* Hover overlay */}
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors duration-200 pointer-events-none" />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Story Viewer Dialog */}
      <StoryViewerDialog
        visible={viewerOpen}
        onHide={() => {
          setViewerOpen(false);
          setViewerLoading(false);
        }}
        initialProfileId={selectedProfileId}
        archivedStories={selectedStories}
        onViewerReady={onViewerReady}
        onNSFWConfirm={onNSFWConfirm}
        isNSFWConfirmed={(storyId) => nsfwConfirmedStories.has(storyId)}
      />
    </div>
  );
}
