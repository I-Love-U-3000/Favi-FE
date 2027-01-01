"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";
import { Link, useRouter } from "@/i18n/routing";
import postAPI from "@/lib/api/postAPI";
import type { PostResponse } from "@/types";
import { useTranslations } from "next-intl";
import { Button } from "primereact/button";
import PostCard from "@/components/PostCard";
import PostSkeleton from "@/components/PostSkeleton";

export default function RecycleBinPage() {
  const { isAuthenticated } = useAuth();
  const { confirm, showToast } = useOverlay();
  const router = useRouter();
  const t = useTranslations("RecycleBinPage");

  const [posts, setPosts] = useState<PostResponse[]>([]);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }

    const loadRecycleBin = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await postAPI.getRecycleBin(1, 10);
        const recycledPosts = result.data || result.items || [];
        const fullPosts = await Promise.all(
          recycledPosts.map((post) => postAPI.getById(post.id))
        );

        setPosts(fullPosts);
        setPage(1);
        setHasNext(result.hasNext ?? false);
      } catch (e: any) {
        setError(e?.error || e?.message || t("LoadFailed"));
      } finally {
        setLoading(false);
      }
    };

    loadRecycleBin();
  }, [isAuthenticated, router, t]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasNext) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const result = await postAPI.getRecycleBin(nextPage, 10);
      const recycledPosts = result.data || result.items || [];
      const fullPosts = await Promise.all(
        recycledPosts.map((post) => postAPI.getById(post.id))
      );
      setPosts((prev) => [...prev, ...fullPosts]);
      setPage(result.page || nextPage);
      setHasNext(result.hasNext ?? false);
    } catch (e: any) {
      showToast({
        severity: "error",
        summary: t("Title"),
        detail: e?.error || e?.message || t("LoadFailed"),
        life: 3000,
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRestore = (postId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    confirm({
      header: t("RestoreHeader"),
      message: t("RestoreConfirm"),
      icon: "pi pi-undo",
      acceptLabel: t("RestoreAction"),
      rejectLabel: t("CancelAction"),
      acceptClassName: "p-button-success rounded-xl px-4 py-2 text-sm",
      rejectClassName: "p-button-text rounded-xl px-4 py-2 text-sm",
      accept: async () => {
        try {
          setRestoring(prev => new Set(prev).add(postId));
          await postAPI.restore(postId);
          setPosts(prev => prev.filter(p => p.id !== postId));
          showToast({
            severity: "success",
            summary: t("Title"),
            detail: t("PostRestored"),
            life: 3000,
          });
        } catch (err: any) {
          showToast({
            severity: "error",
            summary: t("Title"),
            detail: err?.error || err?.message || t("RestoreFailed"),
            life: 3000,
          });
        } finally {
          setRestoring(prev => {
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
      header: t("DeleteHeader"),
      message: t("DeleteConfirm"),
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
            detail: err?.error || err?.message || t("DeleteFailed"),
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

  if (!isAuthenticated) {
    return null;
  }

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
                backgroundColor: "rgba(239, 68, 68, 0.12)",
                color: "var(--error)",
              }}
            >
              <i className="pi pi-trash text-xl" />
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
              {t("PostCount", { count: posts.length })}
            </span>
            <Link
              href="/archive"
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium border transition-colors"
              style={{
                backgroundColor: "var(--bg-secondary)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              <i className="pi pi-box text-xs" style={{ color: "var(--text-secondary)" }} />
              <span>{t("GoToArchive")}</span>
            </Link>
          </div>
        </div>

        {/* Loading */}
        {loading && (
          <PostSkeleton variant="card" count={6} />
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

        {/* Empty */}
        {!loading && !error && posts.length === 0 && (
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
              <i className="pi pi-trash text-2xl" />
            </div>
            <p className="text-base font-semibold">{t("Empty")}</p>
            <p className="text-sm mt-1" style={{ color: "var(--text-secondary)" }}>
              {t("EmptyHint")}
            </p>
          </div>
        )}

        {/* Posts Grid */}
        {!loading && !error && posts.length > 0 && (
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
                      severity="success"
                      icon={restoring.has(post.id) ? "pi pi-spin pi-spinner" : "pi pi-undo"}
                      label={restoring.has(post.id) ? undefined : t("RestoreAction")}
                      disabled={restoring.has(post.id)}
                      onClick={(e) => handleRestore(post.id, e)}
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
              {loadingMore && (
                <PostSkeleton variant="card" count={3} wrap={false} />
              )}
            </div>

            {!loadingMore && hasNext && (
              <div className="mt-8 flex justify-center">
                <Button
                  type="button"
                  label={t("LoadMore")}
                  icon="pi pi-chevron-down"
                  outlined
                  onClick={handleLoadMore}
                  className="rounded-full px-6 py-2.5 text-sm font-medium"
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
