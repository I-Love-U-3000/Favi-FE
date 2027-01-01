"use client";

import { notFound, useParams, useRouter, useSearchParams } from "next/navigation";
import postAPI from "@/lib/api/postAPI";
import commentAPI from "@/lib/api/commentAPI";
import useProfile from "@/lib/hooks/useProfile";
import type { CommentResponse, CommentTreeResponse, PostResponse, ReactionType, ReactionSummaryDto, ReportTarget } from "@/types";
import ProfileHoverCard from "@/components/ProfileHoverCard";
import { useCallback, useEffect, useRef, useState } from "react";
import { writePostReaction } from "@/lib/postCache";
import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";
import { Button } from "primereact/button";
import { useTranslations } from "next-intl";
import ShareToChatDialog from "@/components/ShareToChatDialog";
import ReportDialog from "@/components/ReportDialog";
import PostMenuDialog from "@/components/PostMenuDialog";
import PostReactorsDialog from "@/components/PostReactorsDialog";
import CommentReactorsDialog from "@/components/CommentReactorsDialog";
import RelatedPosts from "@/components/RelatedPosts";
import AddToTasteButton from "@/components/AddToTasteButton";
import PostSkeleton from "@/components/PostSkeleton";
import { getHomeFeedCache, updateHomePostReaction, updateHomePostCommentCount } from "@/lib/cache/homeCache";
import { getSearchPageCache } from "@/lib/cache/searchCache";

type PrivacyKind = "Public" | "Followers" | "Private";

const PRIVACY_ICON_MAP: Record<PrivacyKind, string> = {
  Public: "pi pi-globe",
  Followers: "pi pi-users",
  Private: "pi pi-lock",
};

function normalizePrivacy(raw: unknown): PrivacyKind {
  if (raw === 0 || raw === "0" || raw === "Public") return "Public";
  if (raw === 1 || raw === "1" || raw === "Followers") return "Followers";
  if (raw === 2 || raw === "2" || raw === "Private") return "Private";

  return "Public";
}

export default function PostPage() {
  const routeParams = useParams() as any;
  const id = Array.isArray(routeParams?.id) ? routeParams.id[0] : String(routeParams?.id || "");

  const [post, setPost] = useState<PostResponse | null>(() => {
    const fromHome = getHomeFeedCache().posts.find((p) => p.id === id);
    if (fromHome) return fromHome;
    const searchCache = getSearchPageCache();
    const fromSearch =
      searchCache.keyword.results.find((p) => p.id === id) ||
      searchCache.semantic.results.find((p) => p.id === id) ||
      searchCache.tag.results.find((p) => p.id === id);
    return fromSearch || null;
  });
  const [loading, setLoading] = useState(() => {
    const hasInHome = getHomeFeedCache().posts.some((p) => p.id === id);
    if (hasInHome) return false;
    const searchCache = getSearchPageCache();
    return !(
      searchCache.keyword.results.some((p) => p.id === id) ||
      searchCache.semantic.results.some((p) => p.id === id) ||
      searchCache.tag.results.some((p) => p.id === id)
    );
  });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!post) {
        setLoading(true);
      }
      setError(null);
      try {
        const p = await postAPI.getById(id);
        if (!cancelled) {
          setPost(p);
          updateHomePostReaction(id, p.reactions);
        }
      } catch (e: any) {
        if (!cancelled) {
          if (e?.status === 404) {
            notFound();
            return;
          }
          if (!post) {
            setError(e?.error || e?.message || "Failed to load post");
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading && !post) {
    return (
      <div className="min-h-screen py-8" style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}>
        <PostSkeleton variant="detail" />
      </div>
    );
  }
  if (error && !post) return <div className="p-6 text-red-500 text-sm">{error}</div>;
  if (!post) notFound();

  return <PostDetailDataView post={post!} />;
}

function PostDetailDataView({ post }: { post: PostResponse }) {
  const { requireAuth, user, isAdmin } = useAuth();
  const { openAddToCollectionDialog } = useOverlay();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tPostActions = useTranslations("PostActions");
  const highlightCommentId = searchParams?.get("comment");
  const privacy: PrivacyKind = normalizePrivacy(
    (post as any).privacyLevel ?? (post as any).privacy
  );

  const author = useProfile(post.authorProfileId);
  const avatar = author.profile?.avatarUrl || "/avatar-default.svg";
  const display = author.profile?.displayName || author.profile?.username || "";
  const username = author.profile?.username;

  const canEdit = isAdmin || (user?.id && post.authorProfileId === user.id);
  const postDetailRef = useRef<HTMLDivElement>(null);
  const [postDetailHeight, setPostDetailHeight] = useState<number | null>(null);

  // Measure post detail height and sync to comments panel
  useEffect(() => {
    const updateHeight = () => {
      if (postDetailRef.current) {
        setPostDetailHeight(postDetailRef.current.offsetHeight);
      }
    };

    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, [post]);

  const medias = post.medias || [];
  const [idx, setIdx] = useState(0);
  const [showNSFW, setShowNSFW] = useState(false);
  const isNSFW = post.isNSFW === true;
  useEffect(() => {
    if (idx >= medias.length) setIdx(0);
  }, [medias.length]);

  // reactions: always initialize from fresh server data (post.reactions) [C60]
  const [byType, setByType] = useState<Record<ReactionType, number>>({
    Like: post.reactions?.byType?.Like ?? 0,
    Love: post.reactions?.byType?.Love ?? 0,
    Haha: post.reactions?.byType?.Haha ?? 0,
    Wow: post.reactions?.byType?.Wow ?? 0,
    Sad: post.reactions?.byType?.Sad ?? 0,
    Angry: post.reactions?.byType?.Angry ?? 0,
  });
  const [userReaction, setUserReaction] = useState<ReactionType | null>(
    (post.reactions?.currentUserReaction ?? null) as ReactionType | null
  );
  // Use post.reactions.total as authoritative source, fall back to summing byType
  const [totalReacts, setTotalReacts] = useState<number>(
    post.reactions?.total ?? Object.values(byType).reduce((a, b) => a + b, 0)
  );

  useEffect(() => {
    if (post.reactions) {
      setUserReaction((post.reactions.currentUserReaction ?? null) as any);
      if (post.reactions.byType) setByType(post.reactions.byType);
      if (post.reactions.total !== undefined) setTotalReacts(post.reactions.total);
    }
  }, [post.id, post.reactions]);
  const initialCommentCount =
    post.commentsCount ??
    (post as any).commentCount ??
    (post as any).comments ??
    0;
  const [commentCount, setCommentCount] = useState<number>(initialCommentCount);

  // Sync commentCount whenever post data loads/updates
  useEffect(() => {
    const freshCount = post.commentsCount ?? (post as any).commentCount ?? (post as any).comments;
    if (typeof freshCount === "number") {
      setCommentCount(freshCount);
    }
  }, [post.id, post.commentsCount, (post as any).commentCount, (post as any).comments]);

  const handleCommentCountChange = useCallback((updater: any) => {
    setCommentCount((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      updateHomePostCommentCount(post.id, next);
      return next;
    });
  }, [post.id]);
  const [shareCount, setShareCount] = useState<number>(post.repostsCount ?? 0);

  useEffect(() => {
    setShareCount(post.repostsCount ?? 0);
  }, [post.id, post.repostsCount]);
  const [shareToChatOpen, setShareToChatOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reactorsDialogOpen, setReactorsDialogOpen] = useState(false);
  const tReport = useTranslations("ReportButton");
  // reaction picker like feed
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerTimerRef = useRef<number | null>(null);
  const reactingRef = useRef(false);
  const openPicker = () => {
    if (pickerTimerRef.current) {
      window.clearTimeout(pickerTimerRef.current);
      pickerTimerRef.current = null;
    }
    setPickerOpen(true);
  };
  const closePickerWithDelay = (ms = 140) => {
    if (pickerTimerRef.current) window.clearTimeout(pickerTimerRef.current);
    pickerTimerRef.current = window.setTimeout(() => setPickerOpen(false), ms);
  };

  // image viewer overlay
  const [viewerOpen, setViewerOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    if (!viewerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [viewerOpen]);

  const toggleReact = async (type: ReactionType) => {
    if (!requireAuth() || reactingRef.current) return;
    reactingRef.current = true;
    const prev = userReaction;
    const prevByType = { ...byType };
    const prevTotal = totalReacts;
    const nextType = prev === type ? null : type;

    const nextByType = { ...byType };
    if (prev && nextByType[prev] > 0) nextByType[prev] -= 1;
    if (nextType) nextByType[nextType] = (nextByType[nextType] || 0) + 1;
    const nextTotal = Math.max(0, prevTotal + (prev ? -1 : 0) + (nextType ? 1 : 0));

    setByType(nextByType);
    setUserReaction(nextType);
    setTotalReacts(nextTotal);

    try {
      await postAPI.toggleReaction(post.id, type);
      writePostReaction(post.id, { byType: nextByType, currentUserReaction: nextType, total: nextTotal });
      updateHomePostReaction(post.id, { currentUserReaction: nextType, total: nextTotal, byType: nextByType });
    } catch (err) {
      setByType(prevByType);
      setUserReaction(prev);
      setTotalReacts(prevTotal);
      console.error("Failed to toggle reaction:", err);
    } finally {
      reactingRef.current = false;
      setPickerOpen(false);
    }
  };

  return (
    <div className="flex min-h-screen" style={{ backgroundColor: "var(--bg)", color: "var(--text)" }}>
      <main className="flex-1 p-6">
        <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-6">
          {/* Media + caption */}
          <section
            ref={postDetailRef}
            className="rounded-2xl overflow-visible ring-1 ring-black/5"
            style={{ backgroundColor: "var(--bg-secondary)" }}
          >
            <div className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ProfileHoverCard
                  user={{
                    id: author.profile?.id || post.authorProfileId,
                    username: username || "",
                    name: display || username || "",
                    avatarUrl: avatar,
                    bio: author.profile?.bio || undefined,
                    followersCount: author.profile?.stats?.followers,
                    followingCount: author.profile?.stats?.following,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatar}
                    alt={username || display || ""}
                    className="w-10 h-10 rounded-full border cursor-pointer"
                    onClick={() => router.push(`/profile/${author.profile?.id || post.authorProfileId}`)}
                  />
                </ProfileHoverCard>
                <div className="min-w-0">
                  <div className="text-sm font-medium">{display || username}</div>
                  {username && <div className="text-xs opacity-70">@{username}</div>}
                  <div className="flex items-center gap-2 mt-1 text-[11px] text-gray-600">
                    {/* Privacy */}
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-gray-200 bg-white/70">
                      <i className={`${PRIVACY_ICON_MAP[privacy]} text-xs`} />
                    </span>

                    {/* Location (nếu có) */}
                    {post.location?.name && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-gray-200 bg-white/70 max-w-[200px] truncate">
                        <i className="pi pi-map-marker text-xs" />
                        <span className="truncate">{post.location.name}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Edit/Delete/Archive buttons for owner */}
              {canEdit && (
                <PostMenuDialog
                  postId={post.id}
                  onEdit={() => router.push(`/posts/${post.id}/edit`)}
                  onDeleted={() => router.push("/home")}
                  onArchived={() => router.push("/home")}
                />
              )}
            </div>

            {medias[0]?.url && (
              <div className="relative rounded-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={medias[idx]?.url}
                  alt={post.caption ?? ""}
                  className={`w-full h-[60vh] max-h-[640px] object-cover cursor-zoom-in ${isNSFW && !showNSFW ? 'blur-3xl scale-110' : ''}`}
                  onClick={() => {
                    if (isNSFW && !showNSFW) return;
                    setViewerOpen(true);
                    setZoom(1);
                  }}
                />

                {/* NSFW overlay */}
                {isNSFW && !showNSFW && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowNSFW(true);
                      }}
                      className="px-4 py-2 bg-black/70 hover:bg-black/80 text-white text-sm rounded-lg backdrop-blur-sm transition-colors"
                    >
                      <i className="pi pi-eye mr-2" />
                      Show NSFW content
                    </button>
                  </div>
                )}

                {medias.length > 1 && (
                  <>
                    <button
                      className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/40 text-white rounded-full w-8 h-8 grid place-items-center"
                      onClick={() => setIdx((i) => (i - 1 + medias.length) % medias.length)}
                      aria-label="Prev"
                    >
                      ‹
                    </button>
                    <button
                      className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/40 text-white rounded-full w-8 h-8 grid place-items-center"
                      onClick={() => setIdx((i) => (i + 1) % medias.length)}
                      aria-label="Next"
                    >
                      ›
                    </button>
                    <div className="absolute bottom-2 right-2 bg-black/50 text-white text-xs px-2 py-1 rounded-full">
                      {idx + 1}/{medias.length}
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="px-4 py-3 space-y-2">
              {post.caption && (
                <div
                  className="text-sm"
                  style={{
                    display: '-webkit-box',
                    WebkitLineClamp: 3,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  } as any}
                >
                  {post.caption}
                </div>
              )}
              {(post.tags || []).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {post.tags.map((t, idx) => (
                    <button
                      key={`${post.id}-${t.id ?? t.name}-${idx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        router.push(`/search?q=${encodeURIComponent(t.name)}&mode=tag`);
                      }}
                      className="px-2 py-1 text-xs rounded-full cursor-pointer hover:opacity-80 transition-opacity"
                      style={{ backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}
                    >
                      #{t.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end text-sm opacity-80 relative">
                <div className="flex items-center gap-4">
                  <div
                    className="relative"
                    onMouseEnter={openPicker}
                    onMouseLeave={() => closePickerWithDelay(140)}
                  >
                    <button
                      type="button"
                      onClick={() => toggleReact(userReaction ?? "Like")}
                      className="px-2 py-1 rounded-full cursor-pointer hover:bg-black/5 inline-flex items-center justify-center border"
                      style={{ backgroundColor: "var(--bg)", borderColor: "var(--border)", color: "var(--text)" }}
                    >
                      {userReaction ? (
                        <span className="text-base">
                          {
                            ({
                              Like: "👍",
                              Love: "❤️",
                              Haha: "😂",
                              Wow: "😮",
                              Sad: "😢",
                              Angry: "😡",
                            } as any)[userReaction]
                          }
                        </span>
                      ) : (
                        <img src="/reaction-default.svg" alt="react" className="w-4 h-4" />
                      )}
                    </button>
                    {pickerOpen && (
                      <div
                        className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 z-[100] bg-black/75 text-white rounded-full px-1.5 py-1 flex items-center gap-1.5 shadow-lg"
                        onMouseEnter={openPicker}
                        onMouseLeave={() => closePickerWithDelay(120)}
                      >
                        {["Like", "Love", "Haha", "Wow", "Sad", "Angry"].map((r) => (
                          <button
                            key={r}
                            className="w-8 h-8 grid place-items-center text-xl hover:scale-110 transition"
                            onClick={() => toggleReact(r as ReactionType)}
                            title={r}
                            type="button"
                          >
                            {
                              ({
                                Like: "👍",
                                Love: "❤️",
                                Haha: "😂",
                                Wow: "😮",
                                Sad: "😢",
                                Angry: "😡",
                              } as any)[r]
                            }
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => totalReacts > 0 && setReactorsDialogOpen(true)}
                    className="inline-flex items-center gap-1 hover:opacity-100 cursor-pointer"
                    title={totalReacts > 0 ? "View reactions" : "No reactions yet"}
                    disabled={totalReacts === 0}
                  >
                    {totalReacts}
                  </button>
                  <span className="inline-flex items-center gap-1">
                    <i className="pi pi-comments" /> {commentCount}
                  </span>
                  <AddToTasteButton postId={post.id} />
                  <button
                    className="inline-flex items-center gap-1 hover:opacity-100"
                    title="Add to collection"
                    onClick={() => openAddToCollectionDialog(post.id)}
                  >
                    <i className="pi pi-bookmark" />
                  </button>
                  <button
                    className="inline-flex items-center gap-1 hover:opacity-100"
                    title="Share"
                    onClick={() => setShareToChatOpen(true)}
                  >
                    <i className="pi pi-share-alt" /> {shareCount}
                  </button>
                  <button
                    className="inline-flex items-center gap-1 hover:opacity-100 text-red-500"
                    title={tReport("reportPost")}
                    onClick={() => setReportDialogOpen(true)}
                  >
                    <i className="pi pi-flag" />
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Right rail: comments (bật hiển thị ở mọi size để test) */}
          <aside className="block space-y-4">
            <CommentsPanel
              postId={post.id}
              onCountChange={handleCommentCountChange}
              commentCount={commentCount}
              highlightCommentId={highlightCommentId}
              height={postDetailHeight}
            />
          </aside>
        </div>

        {/* Related Posts Section */}
        <section className="lg:col-span-2 mt-8">
          <RelatedPosts postId={post.id} />
        </section>
      </main>

      {/* Image Viewer Overlay */}
      {viewerOpen && (
        <div
          className="fixed inset-0 z-[10000] bg-black/80 flex items-center justify-center"
          onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setViewerOpen(false); }}
          onWheel={(e) => { e.preventDefault(); }}
        >
          <div className="absolute top-3 right-3">
            <button className="w-9 h-9 grid place-items-center rounded-full bg-white/20 text-white hover:bg-white/30" onClick={(e) => { e.stopPropagation(); setViewerOpen(false); }} aria-label="Close">
              <i className="pi pi-times" />
            </button>
          </div>
          {medias.length > 1 && (
            <>
              <button className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 grid place-items-center rounded-full bg-white/20 text-white hover:bg-white/30" onClick={(e) => { e.stopPropagation(); setIdx(i => (i - 1 + medias.length) % medias.length); setZoom(1); }} aria-label="Previous"><i className="pi pi-chevron-left" /></button>
              <button className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 grid place-items-center rounded-full bg-white/20 text-white hover:bg-white/30" onClick={(e) => { e.stopPropagation(); setIdx(i => (i + 1) % medias.length); setZoom(1); }} aria-label="Next"><i className="pi pi-chevron-right" /></button>
            </>
          )}
          <div
            className="relative max-w-[90vw] max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => { e.preventDefault(); setZoom(z => Number(Math.max(1, Math.min(2.5, z + (e.deltaY < 0 ? 0.15 : -0.15))).toFixed(2))); }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={medias[idx]?.url}
              alt={post.caption ?? ''}
              className={`mx-auto ${isNSFW && !showNSFW ? 'blur-3xl' : ''}`}
              style={{ maxHeight: '85vh', maxWidth: '90vw', objectFit: 'contain', transform: `scale(${zoom})`, transition: 'transform 140ms ease', cursor: zoom > 1 ? 'zoom-out' : 'zoom-in' }}
              onClick={() => {
                if (isNSFW && !showNSFW) {
                  setShowNSFW(true);
                } else {
                  setZoom(z => (z > 1 ? 1 : 1.7));
                }
              }}
            />

            {/* NSFW overlay in viewer */}
            {isNSFW && !showNSFW && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowNSFW(true);
                  }}
                  className="px-6 py-3 bg-black/70 hover:bg-black/80 text-white rounded-lg backdrop-blur-sm transition-colors flex items-center gap-2"
                >
                  <i className="pi pi-eye" />
                  Show NSFW content
                </button>
              </div>
            )}

            <div className="absolute bottom-3 left-3 text-white text-xs bg-black/40 px-2 py-1 rounded-full">{idx + 1}/{medias.length}</div>
          </div>
        </div>
      )}

      {/* Share to Chat Dialog */}
      <ShareToChatDialog
        visible={shareToChatOpen}
        postId={post.id}
        onShared={(count) => {
          setShareCount((c) => (typeof count === "number" ? count : c + 1));
        }}
        onClose={() => setShareToChatOpen(false)}
      />

      {/* Report Dialog */}
      <ReportDialog
        visible={reportDialogOpen}
        onHide={() => setReportDialogOpen(false)}
        targetType={1 as ReportTarget} // ReportTarget.Post = 1
        targetId={post.id}
        reporterProfileId={user?.id || ""}
        targetName={username || display}
      />

      {/* Post Reactors Dialog */}
      <PostReactorsDialog
        visible={reactorsDialogOpen}
        onHide={() => setReactorsDialogOpen(false)}
        postId={post.id}
      />
    </div>
  );
}

const norm = (v: unknown) => (v == null ? "" : String(v).trim());

const getId = (c: any): string =>
  norm(c?.id ?? c?.commentId ?? c?.comment_id);

const getParentId = (c: any): string | undefined => {
  const pid =
    c?.parentCommentId ??
    c?.parentId ??
    c?.replyToCommentId ??
    c?.parent_comment_id;
  const p = norm(pid);
  return p ? p : undefined;
};

const COMMENT_REACTION_TYPES: ReactionType[] = ["Like", "Love", "Haha", "Wow", "Sad", "Angry"];
const COMMENT_REACTION_EMOJIS: Record<ReactionType, string> = {
  Like: "👍",
  Love: "❤️",
  Haha: "😂",
  Wow: "😮",
  Sad: "😢",
  Angry: "😡",
};

const buildCommentReactionCounts = (summary?: ReactionSummaryDto | null): Record<ReactionType, number> => ({
  Like: summary?.byType?.Like ?? 0,
  Love: summary?.byType?.Love ?? 0,
  Haha: summary?.byType?.Haha ?? 0,
  Wow: summary?.byType?.Wow ?? 0,
  Sad: summary?.byType?.Sad ?? 0,
  Angry: summary?.byType?.Angry ?? 0,
});

/** Flatten dữ liệu dạng cây từ API (root có field replies: CommentTreeResponse[]) */
const flattenFromApi = (roots: CommentTreeResponse[]): CommentResponse[] => {
  const out: CommentResponse[] = [];
  const walk = (node?: CommentTreeResponse) => {
    if (!node) return;
    const { replies, ...rest } = node;
    const flat: CommentResponse = { ...rest };
    out.push(flat);
    (replies ?? []).forEach(walk);
  };
  (roots ?? []).forEach(walk);
  return out;
};

function CommentsPanel({
  postId,
  onCountChange,
  highlightCommentId,
  height,
  commentCount,
}: {
  postId: string;
  onCountChange?: (n: any) => void;
  highlightCommentId?: string | null;
  height?: number | null;
  commentCount?: number;
}) {
  const { requireAuth, isAuthenticated, user, isAdmin } = useAuth();
  const tReport = useTranslations("ReportButton");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<CommentResponse[]>([]);
  const [newComment, setNewComment] = useState("");
  const [posting, setPosting] = useState(false);
  const [selectedImage, setSelectedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [expandedRoots, setExpandedRoots] = useState<Record<string, boolean>>({});
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(highlightCommentId || null);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<{ id: string; name: string } | null>(null);
  const [reactorsDialogOpen, setReactorsDialogOpen] = useState<string | null>(null);
  const commentsPanelRef = useRef<HTMLDivElement>(null);

  // Scroll to highlighted comment
  useEffect(() => {
    if (highlightCommentId && items.length > 0) {
      setHighlightedCommentId(highlightCommentId);
      // Expand the root comment if needed
      const targetComment = items.find(c => getId(c) === highlightCommentId);
      if (targetComment) {
        const parentId = getParentId(targetComment);
        if (parentId) {
          setExpandedRoots(prev => ({ ...prev, [parentId]: true }));
        }
        // Scroll after a short delay to let the expand happen
        setTimeout(() => {
          const element = document.getElementById(`comment-${highlightCommentId}`);
          if (element) {
            element.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }, 300);
      }
      // Remove highlight after 3 seconds
      setTimeout(() => {
        setHighlightedCommentId(null);
      }, 3000);
    }
  }, [highlightCommentId, items]);

  const [commentPage, setCommentPage] = useState(1);
  const [hasNextComments, setHasNextComments] = useState(false);
  const [loadingMoreComments, setLoadingMoreComments] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await commentAPI.getByPost(postId, 1, 10);
        if (!cancelled) {
          const raw = res.data || res.items || [];
          const flat = flattenFromApi(raw);
          setItems(flat);
          setCommentPage(res.page || 1);
          setHasNextComments(res.hasNext ?? false);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.error || e?.message || "Failed to load comments");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [postId]);

  const handleLoadMoreComments = async () => {
    if (loadingMoreComments || !hasNextComments) return;
    setLoadingMoreComments(true);
    try {
      const nextPage = commentPage + 1;
      const res = await commentAPI.getByPost(postId, nextPage, 10);
      const raw = res.data || res.items || [];
      const flat = flattenFromApi(raw);
      setItems((prev) => {
        const existingIds = new Set(prev.map((c) => getId(c)));
        const newItems = flat.filter((c) => !existingIds.has(getId(c)));
        return [...prev, ...newItems];
      });
      setCommentPage(res.page || nextPage);
      setHasNextComments(res.hasNext ?? false);
    } catch (e: any) {
      console.error("Failed to load more comments:", e);
    } finally {
      setLoadingMoreComments(false);
    }
  };

  const byId = new Map(items.map(c => [getId(c), c] as const));
  const childrenMap = new Map<string, CommentResponse[]>();
  for (const c of items) {
    const pid = getParentId(c);
    if (!pid) continue;
    if (!childrenMap.has(pid)) childrenMap.set(pid, []);
    childrenMap.get(pid)!.push(c);
  }

  const roots = items.filter(c => !getParentId(c));

  const gatherAllDescendants = (rootId: string): CommentResponse[] => {
    const out: CommentResponse[] = [];
    const stack = [...(childrenMap.get(rootId) || [])];
    while (stack.length) {
      const cur = stack.shift()!;
      out.push(cur);
      const kids = childrenMap.get(getId(cur)) || [];
      stack.push(...kids);
    }
    return out;
  };

  const submit = async () => {
    const content = newComment.trim();
    if ((!content && !selectedImage) || !requireAuth()) return;
    try {
      setPosting(true);
      let mediaUrl: string | undefined = undefined;

      if (selectedImage) {
        setIsUploading(true);
        try {
          const formData = new FormData();
          formData.append("file", selectedImage.file);
          const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/comments/upload-image`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${localStorage.getItem('access_token')}`,
            },
            body: formData,
          });

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({ message: 'Upload failed' }));
            throw new Error(errorData.message || 'Failed to upload image');
          }

          const data = await response.json();
          mediaUrl = data.url || data.Url;
        } finally {
          setIsUploading(false);
        }
      }

      const created = await commentAPI.create({ postId, content: content || "", mediaUrl });
      setItems(prev => [created, ...prev]);
      onCountChange?.((c: number) => (typeof c === "number" ? c + 1 : 1));
      setNewComment("");
      setSelectedImage(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (e: any) {
      alert(e?.error || e?.message || "Failed to comment");
    } finally { setPosting(false); }
  };

  const submitReply = async (parentId: string) => {
    const content = replyText.trim();
    if (!content || !requireAuth()) return;
    try {
      setPosting(true);
      const created = await commentAPI.create({ postId, content, parentCommentId: parentId });
      setItems(prev => [created, ...prev]);
      onCountChange?.((c: number) => (typeof c === "number" ? c + 1 : 1));
      setReplyToId(null);
      setReplyText("");
    } catch (e: any) {
      alert(e?.error || e?.message || "Failed to reply");
    } finally { setPosting(false); }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImageMimeType = file.type.startsWith('image/');
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.svg'];
    const hasImageExtension = imageExtensions.some(ext => file.name.toLowerCase().endsWith(ext));

    if (!isImageMimeType && !hasImageExtension) {
      alert('Please select an image file');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
      alert('File size must be less than 10MB');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setSelectedImage({ file, previewUrl });
  };

  const removeImage = () => {
    if (selectedImage?.previewUrl) {
      URL.revokeObjectURL(selectedImage.previewUrl);
    }
    setSelectedImage(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleUpdateComment = useCallback(async (commentId: string, content: string) => {
    const trimmed = content.trim();
    if (!trimmed) throw new Error("Nội dung không được để trống");
    if (!requireAuth()) throw new Error("Bạn cần đăng nhập để chỉnh sửa bình luận.");
    try {
      const updated = await commentAPI.update(commentId, { content: trimmed });
      setItems(prev => prev.map(item => (getId(item) === getId(updated) ? updated : item)));
    } catch (e: any) {
      throw new Error(e?.error || e?.message || "Failed to update comment");
    }
  }, [requireAuth]);


  const handleDeleteComment = useCallback(async (commentId: string) => {
    if (!requireAuth()) throw new Error("Bạn cần đăng nhập để xóa bình luận.");
    try {
      await commentAPI.delete(commentId);
      setItems(prev => {
        const childMap = new Map<string, string[]>();
        prev.forEach(item => {
          const pid = getParentId(item);
          if (!pid) return;
          if (!childMap.has(pid)) childMap.set(pid, []);
          childMap.get(pid)!.push(getId(item));
        });

        const toRemove = new Set<string>();
        const stack = [commentId];
        while (stack.length) {
          const cur = stack.pop()!;
          if (toRemove.has(cur)) continue;
          toRemove.add(cur);
          (childMap.get(cur) || []).forEach(child => stack.push(child));
        }

        const next = prev.filter(item => !toRemove.has(getId(item)));
        onCountChange?.((c: number) => (typeof c === "number" ? Math.max(0, c - toRemove.size) : next.length));
        return next;
      });
    } catch (e: any) {
      throw new Error(e?.error || e?.message || "Failed to delete comment");
    }
  }, [requireAuth, onCountChange]);

  return (
    <div
      className="rounded-2xl ring-1 ring-black/5 flex flex-col"
      style={{
        backgroundColor: "var(--bg-secondary)",
        overflow: "visible",
        height: height ? `${height}px` : undefined
      }}
    >
      <div className="px-4 py-3 flex items-center justify-between" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="text-sm font-semibold flex items-center gap-2">
          <span>Comments</span>
          {typeof commentCount === "number" && (
            <span
              className="text-xs px-2 py-0.5 rounded-full font-medium"
              style={{ backgroundColor: "var(--bg-hover)", color: "var(--text-secondary)" }}
            >
              {commentCount}
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-auto p-3" style={{ minHeight: 0 }}>
        {loading && (
          <div className="space-y-4 py-2 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="flex gap-3">
                <div className="w-8 h-8 rounded-full bg-black/10 dark:bg-white/10 shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-28 bg-black/10 dark:bg-white/10 rounded" />
                  <div className="h-3 w-3/4 bg-black/10 dark:bg-white/10 rounded" />
                  <div className="h-2 w-16 bg-black/10 dark:bg-white/10 rounded" />
                </div>
              </div>
            ))}
          </div>
        )}
        {error && <div className="text-xs text-red-500 py-2">{error}</div>}
        {!loading && roots.length === 0 && <div className="text-xs opacity-70 py-2">No comments.</div>}

        <div className="space-y-4">
          {roots.map(root => {
            const rootId = getId(root);
            const repliesFlat = gatherAllDescendants(rootId);
            const expanded = !!expandedRoots[rootId];
            const visible = expanded ? repliesFlat : repliesFlat.slice(0, 2);
            const remaining = Math.max(0, repliesFlat.length - visible.length);

            return (
              <div key={rootId}>
                <CommentRow
                  c={root}
                  isHighlighted={highlightedCommentId === rootId}
                  isAdmin={isAdmin}
                  onReply={() => { setReplyToId(rootId); setReplyText(""); }}
                  replying={replyToId === rootId}
                  replyText={replyText}
                  setReplyText={setReplyText}
                  submitReply={() => submitReply(rootId)}
                  posting={posting}
                  currentUserId={user?.id}
                  onEditComment={handleUpdateComment}
                  onDeleteComment={handleDeleteComment}
                  requireAuth={requireAuth}
                  onReport={(id, name) => { setReportTarget({ id, name }); setReportDialogOpen(true); }}
                  onOpenReactorsDialog={(commentId) => { setReactorsDialogOpen(commentId); }}
                  onReactionUpdate={(commentId, reactions) => {
                    setItems(prev => prev.map(item => getId(item) === commentId ? { ...item, reactions } : item));
                  }}
                />

                {visible.length > 0 && (
                  <div className="mt-2 ml-8 space-y-3">
                    {visible.map(r => {
                      const rid = getId(r);
                      return (
                        <CommentRow
                          key={rid}
                          c={r}
                          isHighlighted={highlightedCommentId === rid}
                          isAdmin={isAdmin}
                          onReply={() => { setReplyToId(rid); setReplyText(""); }}
                          replying={replyToId === rid}
                          replyText={replyText}
                          setReplyText={setReplyText}
                          submitReply={() => submitReply(rid)}
                          posting={posting}
                          currentUserId={user?.id}
                          onEditComment={handleUpdateComment}
                          onDeleteComment={handleDeleteComment}
                          requireAuth={requireAuth}
                          onReport={(id, name) => { setReportTarget({ id, name }); setReportDialogOpen(true); }}
                          onOpenReactorsDialog={(commentId) => { setReactorsDialogOpen(commentId); }}
                          onReactionUpdate={(commentId, reactions) => {
                            setItems(prev => prev.map(item => getId(item) === commentId ? { ...item, reactions } : item));
                          }}
                        />
                      );
                    })}

                    {repliesFlat.length > 2 && (
                      <button
                        className="text-xs opacity-80 hover:opacity-100"
                        onClick={() => setExpandedRoots(prev => ({ ...prev, [rootId]: !expanded }))}
                      >
                        {expanded ? "Ẩn bớt" : `Hiển thị thêm (${remaining})`}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {hasNextComments && (
            <div className="pt-2 pb-1 flex justify-center">
              <button
                type="button"
                onClick={handleLoadMoreComments}
                disabled={loadingMoreComments}
                className="w-full py-2 text-xs font-medium text-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                style={{ color: "var(--primary, #3b82f6)" }}
              >
                {loadingMoreComments && <i className="pi pi-spin pi-spinner text-xs" />}
                {loadingMoreComments ? "Loading comments..." : "Load more comments"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Image Preview */}
      {selectedImage && (
        <div className="px-3 pt-3">
          <div className="flex items-center gap-3 p-2 rounded-lg" style={{ backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}>
            <img
              src={selectedImage.previewUrl}
              alt="Preview"
              className="h-16 w-16 object-cover rounded-lg"
            />
            <div className="flex-1 min-w-0">
              <p className="text-sm truncate" style={{ color: "var(--text)" }}>
                {selectedImage.file.name}
              </p>
              <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
                {(selectedImage.file.size / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
            <button
              type="button"
              onClick={removeImage}
              disabled={isUploading}
              className="p-1 rounded-lg transition-all duration-200 hover:scale-105 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ border: "1px solid var(--border)", color: "var(--text)" }}
            >
              <span style={{ fontSize: "1rem" }}>✕</span>
            </button>
          </div>
        </div>
      )}

      <div className="p-3" style={{ borderTop: "1px solid var(--border)" }}>
        <div className="flex items-center gap-2">
          <label
            className={`p-2 rounded-lg cursor-pointer transition-all duration-200 hover:scale-105 active:scale-95 ${isUploading ? 'opacity-50 cursor-not-allowed' : ''}`}
            title="Add image"
            style={{
              border: "1px solid var(--border)",
              color: "var(--text)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <span style={{ fontSize: "1rem" }}>📷</span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              disabled={isUploading}
              onChange={handleImageSelect}
            />
          </label>
          <input
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e: any) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); }
            }}
            placeholder={isAuthenticated ? "Write a comment…" : "Login to comment"}
            className="flex-1 px-3 py-2 rounded-lg border"
            style={{ backgroundColor: "var(--input-bg)", color: "var(--text)", borderColor: "var(--input-border)" }}
          />
          <button
            className="px-3 py-2 rounded-lg text-sm"
            style={{ backgroundColor: "var(--primary)", color: "white", opacity: (newComment.trim() || selectedImage) && !posting && !isUploading ? 1 : 0.6 }}
            onClick={submit}
            disabled={(!newComment.trim() && !selectedImage) || posting || isUploading}
          >
            {posting || isUploading ? "..." : "Send"}
          </button>
        </div>
      </div>

      {/* Report Dialog */}
      {reportTarget && (
        <ReportDialog
          visible={reportDialogOpen}
          onHide={() => {
            setReportDialogOpen(false);
            setReportTarget(null);
          }}
          targetType={2 as ReportTarget} // ReportTarget.Comment = 2
          targetId={reportTarget.id}
          reporterProfileId={user?.id || ""}
          targetName={reportTarget.name}
        />
      )}

      {/* Comment Reactors Dialog */}
      {reactorsDialogOpen && (
        <CommentReactorsDialog
          visible={!!reactorsDialogOpen}
          onHide={() => setReactorsDialogOpen(null)}
          commentId={reactorsDialogOpen}
        />
      )}
    </div>
  );
}

function CommentRow({
  c,
  isHighlighted,
  onReply,
  replying,
  replyText,
  setReplyText,
  submitReply,
  posting,
  currentUserId,
  isAdmin,
  onEditComment,
  onDeleteComment,
  requireAuth,
  onReport,
  onReactionUpdate,
  onOpenReactorsDialog,
}: {
  c: CommentResponse;
  isHighlighted?: boolean;
  onReply: () => void;
  replying: boolean;
  replyText: string;
  setReplyText: (v: string) => void;
  submitReply: () => void;
  posting: boolean;
  currentUserId?: string | null;
  isAdmin?: boolean;
  onEditComment: (commentId: string, content: string) => Promise<void>;
  onDeleteComment: (commentId: string) => Promise<void>;
  requireAuth: () => boolean;
  onReport?: (commentId: string, authorName: string) => void;
  onReactionUpdate?: (commentId: string, reactions: ReactionSummaryDto) => void;
  onOpenReactorsDialog?: (commentId: string) => void;
}) {
  const router = useRouter();
  const tReport = useTranslations("ReportButton");
  const prof = useProfile(c.authorProfileId);
  const commentId = getId(c);

  // Không fallback "User" nữa
  const username = prof.profile?.username || c.authorUsername || "";
  const displayName = prof.profile?.displayName || c.authorDisplayName || username;
  const avatar = prof.profile?.avatarUrl || c.authorAvatarUrl || "/avatar-default.svg";
  const authorId = prof.profile?.id || c.authorProfileId || null;
  const canManage = isAdmin || (!!currentUserId && !!authorId && currentUserId === authorId);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(c.content ?? "");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reactionCounts, setReactionCounts] = useState<Record<ReactionType, number>>(
    () => buildCommentReactionCounts(c.reactions)
  );
  const [userReaction, setUserReaction] = useState<ReactionType | null>(
    ((c.reactions?.currentUserReaction ?? null) as ReactionType | null)
  );
  // Use c.reactions.total as authoritative source, fall back to summing byType
  const [totalReactions, setTotalReactions] = useState<number>(
    c.reactions?.total ?? Object.values(buildCommentReactionCounts(c.reactions)).reduce((a, b) => a + b, 0)
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerHoverTimers = useRef<{ open: number | null; close: number | null }>({ open: null, close: null });

  useEffect(() => {
    setDraft(c.content ?? "");
    setReactionCounts(buildCommentReactionCounts(c.reactions));
    setUserReaction((c.reactions?.currentUserReaction ?? null) as ReactionType | null);
    setTotalReactions(c.reactions?.total ?? Object.values(buildCommentReactionCounts(c.reactions)).reduce((a, b) => a + b, 0));
    setPickerOpen(false);
    if (pickerHoverTimers.current.open) {
      window.clearTimeout(pickerHoverTimers.current.open);
      pickerHoverTimers.current.open = null;
    }
    if (pickerHoverTimers.current.close) {
      window.clearTimeout(pickerHoverTimers.current.close);
      pickerHoverTimers.current.close = null;
    }
  }, [c]);

  useEffect(() => {
    return () => {
      if (pickerHoverTimers.current.open) {
        window.clearTimeout(pickerHoverTimers.current.open);
        pickerHoverTimers.current.open = null;
      }
      if (pickerHoverTimers.current.close) {
        window.clearTimeout(pickerHoverTimers.current.close);
        pickerHoverTimers.current.close = null;
      }
    };
  }, []);

  const handleSaveEdit = async () => {
    const next = draft.trim();
    if (!next || saving) return;
    try {
      setSaving(true);
      await onEditComment(commentId, next);
      setIsEditing(false);
    } catch (e: any) {
      alert(e?.message || "Failed to update comment");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (deleting) return;
    const confirmed = window.confirm("Bạn có chắc muốn xóa bình luận này?");
    if (!confirmed) return;
    try {
      setDeleting(true);
      await onDeleteComment(commentId);
    } catch (e: any) {
      alert(e?.message || "Failed to delete comment");
    } finally {
      setDeleting(false);
    }
  };

  const handleReaction = async (type: ReactionType) => {
    if (!requireAuth()) return;
    setPickerOpen(false);
    const previousReaction = userReaction;
    const previousCounts = { ...reactionCounts };
    const nextCounts = { ...reactionCounts };
    if (previousReaction) {
      nextCounts[previousReaction] = Math.max(0, (nextCounts[previousReaction] || 0) - 1);
    }
    if (previousReaction !== type) {
      nextCounts[type] = (nextCounts[type] || 0) + 1;
    }
    setReactionCounts(nextCounts);
    setTotalReactions(prev => {
      let next = prev;
      if (previousReaction) next = Math.max(0, next - 1);
      if (previousReaction !== type) next = next + 1;
      return next;
    });
    const nextUserReaction = previousReaction === type ? null : type;
    setUserReaction(nextUserReaction);
    try {
      const result = await commentAPI.toggleReaction(commentId, type);
      // Update the comment in the parent items array with the latest reaction data
      // This ensures that when the page reloads, the reaction data is preserved
      const newTotal = Object.values(nextCounts).reduce((a, b) => a + b, 0);
      const reactionSummary: ReactionSummaryDto = {
        total: newTotal,
        byType: nextCounts,
        currentUserReaction: nextUserReaction,
      };
      onReactionUpdate?.(commentId, reactionSummary);
    } catch (e: any) {
      setReactionCounts(previousCounts);
      setUserReaction(previousReaction);
      // Restore totalReactions by calculating from previousCounts
      setTotalReactions(Object.values(previousCounts).reduce((a, b) => a + b, 0));
      alert(e?.error || e?.message || "Failed to react to comment");
    }
  };


  const openPicker = (delay = 360) => {
    if (pickerHoverTimers.current.close) {
      window.clearTimeout(pickerHoverTimers.current.close);
      pickerHoverTimers.current.close = null;
    }
    if (pickerOpen) return;
    if (pickerHoverTimers.current.open) return;
    pickerHoverTimers.current.open = window.setTimeout(() => {
      setPickerOpen(true);
      if (pickerHoverTimers.current.open) {
        window.clearTimeout(pickerHoverTimers.current.open);
        pickerHoverTimers.current.open = null;
      }
    }, delay) as unknown as number;
  };

  const closePickerWithDelay = (ms = 140) => {
    if (pickerHoverTimers.current.open) {
      window.clearTimeout(pickerHoverTimers.current.open);
      pickerHoverTimers.current.open = null;
    }
    if (pickerHoverTimers.current.close) window.clearTimeout(pickerHoverTimers.current.close);
    pickerHoverTimers.current.close = window.setTimeout(() => {
      setPickerOpen(false);
      if (pickerHoverTimers.current.close) {
        window.clearTimeout(pickerHoverTimers.current.close);
        pickerHoverTimers.current.close = null;
      }
    }, ms) as unknown as number;
  };

  return (
    <div
      id={`comment-${commentId}`}
      className={`flex items-start gap-3 rounded-lg p-2 transition-all ${
        isHighlighted ? "bg-yellow-100 dark:bg-yellow-900/30" : ""
      }`}
    >
      <ProfileHoverCard
        user={{
          id: prof.profile?.id || c.authorProfileId || c.id,
          username: username || "",
          name: displayName || username || "",
          avatarUrl: avatar,
          bio: prof.profile?.bio || undefined,
          followersCount: prof.profile?.stats?.followers,
          followingCount: prof.profile?.stats?.following,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar}
          alt={username || displayName || ""}
          className="w-8 h-8 rounded-full border cursor-pointer"
          onClick={() => router.push(`/profile/${prof.profile?.id || c.authorProfileId || c.id}`)}
        />
      </ProfileHoverCard>

      <div className="min-w-0 flex-1">
        <div className="text-xs">
          <span className="font-medium">{displayName}</span>
          {username && username !== displayName && <span className="opacity-70"> @{username}</span>}
          <span className="opacity-60"> · {new Date(c.createdAt).toLocaleString()}</span>
        </div>

        {isEditing ? (
          <div className="mt-2 space-y-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              className="w-full resize-none rounded-lg border px-3 py-2 text-sm"
              style={{ backgroundColor: "var(--input-bg)", color: "var(--text)", borderColor: "var(--input-border)" }}
              disabled={saving}
            />
            <div className="flex items-center gap-2">
              <Button
                className="px-3 py-1.5 rounded-lg text-xs"
                style={{ backgroundColor: "var(--primary)", color: "white", opacity: draft.trim() && !saving ? 1 : 0.6 }}
                disabled={!draft.trim() || saving}
                onClick={handleSaveEdit}
              >
                Lưu
              </Button>
              <button
                className="px-3 py-1.5 rounded-lg text-xs"
                onClick={() => {
                  setIsEditing(false);
                  setDraft(c.content ?? "");
                }}
                style={{ border: "1px solid var(--border)", opacity: saving ? 0.6 : 1 }}
                disabled={saving}
              >
                Hủy
              </button>
            </div>
          </div>
        ) : (
          <div className="text-sm" style={{ color: "var(--text)" }}>
            {c.content && <div>{c.content}</div>}
            {c.mediaUrl && (
              <img
                src={c.mediaUrl}
                alt="Comment image"
                className="mt-2 max-h-60 rounded-lg object-contain cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => {
                  if (c.mediaUrl) {
                    // For now, just open in new tab - could be enhanced with ImageViewer later
                    window.open(c.mediaUrl, '_blank');
                  }
                }}
              />
            )}
          </div>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-3">
          <ReactionButton
            active={!!userReaction}
            emoji={userReaction ? COMMENT_REACTION_EMOJIS[userReaction] : COMMENT_REACTION_EMOJIS.Like}
            onPrimaryReact={() => handleReaction(userReaction ?? "Like")}
            pickerOpen={pickerOpen}
            onReact={handleReaction}
            onHoverStart={openPicker}
            onHoverEnd={closePickerWithDelay}
          />
          {totalReactions > 0 && (
            <button
              type="button"
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer bg-transparent border-0 p-0"
              onClick={() => onOpenReactorsDialog?.(commentId)}
            >
              {totalReactions}
            </button>
          )}
          <button className="text-xs opacity-80 hover:opacity-100" onClick={onReply}>
            Trả lời
          </button>
          {canManage && !isEditing && (
            <>
              <button className="text-xs opacity-80 hover:opacity-100" onClick={() => setIsEditing(true)}>
                Sửa
              </button>
              <button
                className="text-xs text-red-500 hover:opacity-100"
                style={{ opacity: deleting ? 0.6 : 1 }}
                onClick={handleDelete}
                disabled={deleting}
              >
                {deleting ? "Đang xóa…" : "Xóa"}
              </button>
            </>
          )}
          {!canManage && onReport && (
            <button
              className="text-xs text-red-500 opacity-80 hover:opacity-100"
              onClick={() => onReport(commentId, displayName || username || "")}
            >
              {tReport("report")}
            </button>
          )}
        </div>

        {replying && (
          <div className="mt-2 flex items-center gap-2">
            <input
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e: any) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submitReply();
                }
              }}
              placeholder="Viết phản hồi…"
              className="flex-1 px-3 py-1.5 rounded-lg border text-sm"
              style={{ backgroundColor: "var(--input-bg)", color: "var(--text)", borderColor: "var(--input-border)" }}
            />
            <Button
              className="px-3 py-1.5 rounded-lg text-xs"
              style={{ backgroundColor: "var(--primary)", color: "white", opacity: replyText.trim() ? 1 : 0.6 }}
              disabled={!replyText.trim() || posting}
              onClick={submitReply}
            >
              Gửi
            </Button>
            <button
              className="px-2 py-1.5 rounded-lg text-xs"
              onClick={() => {
                setReplyText("");
                onReply();
              }}
              style={{ border: "1px solid var(--border)" }}
            >
              Hủy
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReactionButton({
  active,
  emoji,
  onPrimaryReact,
  pickerOpen,
  onReact,
  onHoverStart,
  onHoverEnd,
}: {
  active: boolean;
  emoji: string;
  onPrimaryReact: () => void;
  pickerOpen: boolean;
  onReact: (type: ReactionType) => void;
  onHoverStart: () => void;
  onHoverEnd: (ms?: number) => void;
}) {
  return (
    <div
      className="relative inline-flex items-center gap-1 text-xs"
      onMouseEnter={onHoverStart}
      onMouseLeave={() => onHoverEnd(160)}
    >
      <button
        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs transition ${active ? "bg-blue-100 text-blue-700" : "bg-gray-100 text-gray-500"
          }`}
        onClick={onPrimaryReact}
        type="button"
      >
        <span className="text-base">
          {active ? (
            emoji
          ) : (
            <img src="/reaction-default.svg" alt="react" className="w-4 h-4" />
          )}
        </span>
      </button>

      {pickerOpen && (
        <div
          className="absolute left-1/2 bottom-full mb-1 z-10 flex gap-1 rounded-full bg-black/80 px-2 py-1 text-white"
          style={{ transform: "translate(-35%, 0)" }}
          onMouseEnter={onHoverStart}
          onMouseLeave={() => onHoverEnd(120)}
        >
          {COMMENT_REACTION_TYPES.map(type => (
            <button
              key={type}
              className="text-base hover:scale-110 transition"
              onClick={() => onReact(type)}
              title={type}
              type="button"
            >
              {COMMENT_REACTION_EMOJIS[type]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
