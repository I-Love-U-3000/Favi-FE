"use client";

import { useEffect, useMemo, useState, use } from "react";
import { notFound } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/routing";

import { Badge } from "primereact/badge";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";

import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";
import CollectionReactionButton from "@/components/CollectionReactionButton";
import CollectionReactorsDialog from "@/components/CollectionReactorsDialog";
import PostSkeleton from "@/components/PostSkeleton";

import collectionAPI from "@/lib/api/collectionAPI";
import postAPI from "@/lib/api/postAPI"; // ⚠️ đổi path nếu bạn khác

import type { CollectionResponse, PhotoPost } from "@/types";

type Props = { params: Promise<{ id: string }> };

const FALLBACK_COVER =
  "https://via.placeholder.com/1200x400/111827/ffffff?text=Collection";

function formatDate(iso?: string, locale = "en") {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const dateLocale = locale === "vi" ? "vi-VN" : "en-US";
    return d.toLocaleDateString(dateLocale, { year: "numeric", month: "short", day: "2-digit" });
  } catch {
    return iso;
  }
}

// Map "bất kỳ response post nào" -> PhotoPost
function mapToPhotoPost(p: any, fallbackId: string): PhotoPost | null {
  if (!p) return null;

  const id = p.id ?? fallbackId;
  const imageUrl =
    p.imageUrl ||
    p.thumbnailUrl ||
    p.coverUrl ||
    p.medias?.[0]?.url ||
    p.medias?.[0]?.thumbnailUrl ||
    p.mediaUrls?.[0] ||
    "";

  // width/height: cố gắng lấy đúng, không có thì fallback 1:1
  const width = Number(p.width ?? p.mediaWidth ?? p.medias?.[0]?.width ?? 1) || 1;
  const height = Number(p.height ?? p.mediaHeight ?? p.medias?.[0]?.height ?? 1) || 1;

  // Tags: extract name from TagDto objects or use as-is if strings
  const tags = Array.isArray(p.tags)
    ? p.tags.map((t: any) => typeof t === "string" ? t : t?.name).filter(Boolean)
    : [];

  return {
    id,
    imageUrl: imageUrl || FALLBACK_COVER,
    alt: p.caption ?? p.alt ?? "",
    width,
    height,
    createdAtISO: p.createdAtISO ?? p.createdAt ?? new Date().toISOString(),
    likeCount: Number(p.likeCount ?? p.reactions?.total ?? 0) || 0,
    commentCount: Number(p.commentCount ?? p.commentsCount ?? 0) || 0,
    tags,
  };
}

export default function CollectionDetail({ params }: Props) {
  const { id } = use(params);
  const t = useTranslations("CollectionDetail");
  const locale = useLocale();
  const router = useRouter();
  const { user } = useAuth();
  const { openCollectionComposer, openAddToCollectionDialog, showToast } = useOverlay();

  const [loading, setLoading] = useState(true);
  const [coll, setColl] = useState<CollectionResponse | null>(null);
  const [posts, setPosts] = useState<PhotoPost[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reactorsDialogOpen, setReactorsDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const privacyLabel = useMemo(() => {
    if (!coll) return "";
    switch (coll.privacyLevel) {
      case "Private":
        return t("PrivacyPrivate");
      case "Followers":
        return t("PrivacyFollowers");
      case "Public":
      default:
        return t("PrivacyPublic");
    }
  }, [coll, t]);

  useEffect(() => {
    let alive = true;

    (async () => {
      setLoading(true);
      setError(null);
      setPage(1);

      try {
        const c = (await collectionAPI.getById(id)) as CollectionResponse | null;

        if (!alive) return;

        if (!c?.id) {
          setColl(null);
          setPosts([]);
          setLoading(false);
          return;
        }

        setColl(c);

        // Fetch first page of posts paginated (12 items)
        const postsRes = await collectionAPI.getPosts(id, 1, 12);
        if (!alive) return;

        const mapped = (postsRes.items || []).map((p: any) => mapToPhotoPost(p, p.id)).filter(Boolean) as PhotoPost[];
        setPosts(mapped);
        setHasMore(postsRes.hasNext || (postsRes.page * postsRes.pageSize < postsRes.totalCount));
        setLoading(false);
      } catch (e: any) {
        if (!alive) return;

        const status = e?.status || e?.response?.status;
        if (status === 404) {
          setColl(null);
          setPosts([]);
          setLoading(false);
          return;
        }

        setError(e?.error || e?.message || t("LoadFailed"));
        setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [id, t]);

  if (!loading && !coll) notFound();

  const isOwner = useMemo(() => {
    if (!coll?.ownerProfileId || !user?.id) return false;
    return user.id === coll.ownerProfileId;
  }, [coll, user]);

  const loadMorePosts = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await collectionAPI.getPosts(id, nextPage, 12);
      const mapped = (res.items || []).map((p: any) => mapToPhotoPost(p, p.id)).filter(Boolean) as PhotoPost[];
      setPosts(prev => [...prev, ...mapped]);
      setPage(nextPage);
      setHasMore(res.hasNext || (nextPage * res.pageSize < res.totalCount));
    } catch (err) {
      console.error("Error loading more posts:", err);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleRemoveFromCollection = async (e: React.MouseEvent, postId: string) => {
    e.preventDefault();
    e.stopPropagation();

    const confirmed = window.confirm(t("RemoveConfirm"));
    if (!confirmed) return;

    try {
      await collectionAPI.removePost(id, postId);
      setPosts(prev => prev.filter(post => post.id !== postId));
      setColl(prev => prev ? { ...prev, postCount: Math.max(0, prev.postCount - 1) } : prev);
    } catch (error: any) {
      console.error("Error removing post from collection:", error);
      alert(error?.error || error?.message || t("RemoveFailed"));
    }
  };

  const handleDeleteCollection = async () => {
    if (!coll || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await collectionAPI.delete(coll.id);
      setDeleteDialogOpen(false);
      showToast({
        severity: "success",
        summary: t("DeleteSuccessTitle"),
        detail: t("DeleteSuccess"),
      });
      if (user?.id) {
        router.replace(`/profile/${user.id}`);
      } else {
        router.replace("/");
      }
    } catch (err: any) {
      const message = err?.error || err?.message || t("DeleteFailed");
      setDeleteError(message);
      showToast({
        severity: "error",
        summary: t("DeleteErrorTitle"),
        detail: message,
      });
    } finally {
      setDeleting(false);
    }
  };

  const cover = coll?.coverImageUrl?.trim() ? coll.coverImageUrl : FALLBACK_COVER;

  return (
    <div className="min-h-screen" style={{ color: "var(--text)" }}>
      {/* Cover + header */}
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt={coll?.title || t("FallbackAlt")} className="w-full h-64 object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />

        {isOwner && !loading && coll && (
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <Button
              label={t("EditCollection")}
              icon="pi pi-pencil"
              rounded
              onClick={() => openCollectionComposer(coll as any)}
              className="!bg-white/95 !text-gray-900 hover:!bg-white !border-0 shadow-md backdrop-blur-sm text-sm font-medium transition-all"
            />
            <Button
              label={t("DeleteCollection")}
              icon="pi pi-trash"
              rounded
              onClick={() => {
                setDeleteError(null);
                setDeleteDialogOpen(true);
              }}
              aria-label={t("DeleteDialogConfirm")}
              className="!bg-black/45 hover:!bg-red-600 !text-white !border !border-white/25 shadow-md backdrop-blur-md text-sm font-medium transition-all"
            />
          </div>
        )}

        <div className="absolute bottom-4 left-6 text-white">
          <h1 className="text-2xl font-semibold">{loading ? t("Loading") : coll?.title}</h1>
          {!loading && coll && (
            <div className="text-xs opacity-90 mt-1">
              {t("PostsMeta", { count: coll.postCount, date: formatDate(coll.createdAt, locale) })}
            </div>
          )}
        </div>
      </div>

      {/* Meta row */}
      <div className="mx-auto max-w-6xl px-6 mt-4 flex items-center justify-between gap-3">
        <div className="text-sm opacity-80">
          {coll?.description ? coll.description : ""}
        </div>
        <div className="flex items-center gap-3">
          {!loading && coll && (
            <CollectionReactionButton
              collectionId={coll.id}
              reactions={coll.reactions ?? undefined}
              onReactionChange={(newReactions) => {
                setColl({ ...coll, reactions: newReactions ?? undefined });
              }}
              onCountClick={() => setReactorsDialogOpen(true)}
              size="normal"
              showCount={true}
            />
          )}
          {!loading && coll && (
            <span
              className="text-xs px-3 py-1 rounded-full border"
              style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-secondary, #fff)" }}
            >
              {privacyLabel}
            </span>
          )}
        </div>
      </div>

      {/* Error */}
      <div className="mx-auto max-w-6xl px-6 mt-6">
        {!loading && error && (
          <div
            className="rounded-xl border p-4 flex items-center justify-between gap-3"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-secondary, #fff)" }}
          >
            <div>
              <div className="font-semibold">{t("LoadErrorTitle")}</div>
              <div className="text-sm opacity-80">{error}</div>
            </div>
            <Button label={t("Retry")} icon="pi pi-refresh" onClick={() => location.reload()} />
          </div>
        )}
      </div>

      {/* Grid */}
      <div className="mx-auto max-w-6xl px-6 mt-6 pb-10">
        {loading ? (
          <PostSkeleton variant="grid" count={8} />
        ) : posts.length === 0 && !error ? (
          <div
            className="rounded-xl border p-8 text-center"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--bg-secondary, #fff)" }}
          >
            <div className="text-lg font-semibold">{t("EmptyTitle")}</div>
            <div className="text-sm opacity-75 mt-1">{t("EmptyDescription")}</div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {posts.map((p) => {
                // giữ đúng tỉ lệ ảnh: dùng aspect-ratio theo width/height
                const ratio = `${p.width} / ${p.height}`;

                const handleAddToCollection = (e: React.MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  openAddToCollectionDialog(p.id);
                };

                return (
                  <div key={p.id} className="group block rounded-xl overflow-hidden ring-1 ring-black/5" style={{ backgroundColor: "var(--bg-secondary, #fff)" }}>
                    <Link href={`/posts/${p.id}`} className="block">
                      <div className="w-full" style={{ aspectRatio: ratio }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={p.imageUrl}
                          alt={p.alt ?? ""}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </div>

                      <div className="px-3 py-2 text-xs flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-3 opacity-90">
                          <span className="inline-flex items-center gap-1">
                            <i className="pi pi-heart" /> {p.likeCount}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <i className="pi pi-comments" /> {p.commentCount}
                          </span>
                        </div>

                        <div className="flex gap-1 max-w-[55%] justify-end overflow-hidden items-center">
                          <button
                            type="button"
                            onClick={handleAddToCollection}
                            className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
                            title={t("AddToCollection")}
                          >
                            <i className="pi pi-bookmark text-sm" />
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={(e) => handleRemoveFromCollection(e, p.id)}
                              className="p-1 rounded-full hover:bg-red-100 dark:hover:bg-red-900/30 text-red-500 transition-colors"
                              title={t("RemoveFromCollection")}
                            >
                              <i className="pi pi-times text-sm" />
                            </button>
                          )}
                        </div>
                      </div>
                    </Link>
                  </div>
                );
              })}
            </div>

            {hasMore && (
              <div className="mt-8 flex justify-center">
                <Button
                  label={loadingMore ? t("LoadingMore") : t("LoadMore")}
                  icon={loadingMore ? "pi pi-spin pi-spinner" : "pi pi-chevron-down"}
                  disabled={loadingMore}
                  onClick={loadMorePosts}
                  outlined
                  className="px-6 py-2 rounded-full font-medium"
                />
              </div>
            )}
          </>
        )}
      </div>

      {coll && (
        <CollectionReactorsDialog
          visible={reactorsDialogOpen}
          onHide={() => setReactorsDialogOpen(false)}
          collectionId={coll.id}
        />
      )}

      {coll && (
        <Dialog
          visible={deleteDialogOpen}
          onHide={() => {
            if (!deleting) {
              setDeleteDialogOpen(false);
              setDeleteError(null);
            }
          }}
          modal
          closable={!deleting}
          style={{ width: 440, maxWidth: "92vw" }}
          className="rounded-2xl overflow-hidden shadow-2xl"
          header={
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/10 text-red-500 flex items-center justify-center shrink-0">
                <i className="pi pi-trash text-lg" />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold leading-tight" style={{ color: "var(--text)" }}>
                  {t("DeleteDialogTitle")}
                </h3>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  {t("DeleteDialogSubtitle")}
                </p>
              </div>
            </div>
          }
          footer={
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                label={t("Cancel")}
                className="p-button-text"
                onClick={() => {
                  setDeleteDialogOpen(false);
                  setDeleteError(null);
                }}
                disabled={deleting}
              />
              <Button
                label={deleting ? t("Deleting") : t("DeleteDialogConfirm")}
                icon={deleting ? "pi pi-spin pi-spinner" : "pi pi-trash"}
                severity="danger"
                onClick={handleDeleteCollection}
                disabled={deleting}
                className="rounded-xl font-medium"
              />
            </div>
          }
        >
          <div className="space-y-4">
            {deleteError && (
              <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-red-500 text-sm flex items-center gap-2">
                <i className="pi pi-exclamation-circle shrink-0" />
                <span className="flex-1">{deleteError}</span>
                <button
                  type="button"
                  onClick={() => setDeleteError(null)}
                  className="opacity-70 hover:opacity-100"
                >
                  <i className="pi pi-times text-xs" />
                </button>
              </div>
            )}

            <div
              className="flex items-center gap-3 p-2.5 rounded-xl border"
              style={{ borderColor: "var(--border)", backgroundColor: "var(--bg)" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={cover}
                alt={coll.title}
                className="w-12 h-12 rounded-lg object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold truncate" style={{ color: "var(--text)" }}>
                  {coll.title}
                </div>
                <div className="text-xs mt-0.5" style={{ color: "var(--text-secondary)" }}>
                  {t("DeletePostsCount", { count: coll.postCount })}
                </div>
              </div>
            </div>

            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {t("DeleteDialogMessage")}
            </p>
          </div>
        </Dialog>
      )}
    </div>
  );
}