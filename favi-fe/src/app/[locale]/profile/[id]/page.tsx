"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "primereact/button";
import { Dialog } from "primereact/dialog";
import { TabView, TabPanel } from "primereact/tabview";
import { Tag } from "primereact/tag";
import { InputText } from "primereact/inputtext";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import { mockUserProfile } from "@/lib/mockTest/mockUserProfile";
import { mockPost } from "@/lib/mockTest/mockPost";
import { mockCollection } from "@/lib/mockTest/mockCollection";
import type { UserProfile, PhotoPost, Collection, CollectionResponse, PostResponse, SocialLink, SocialKind, ProfileResponse, ReportTarget, RepostResponse, FollowResponse } from "@/types";
import profileAPI from "@/lib/api/profileAPI";
import postAPI from "@/lib/api/postAPI";
import chatAPI from "@/lib/api/chatAPI";
import collectionAPI from "@/lib/api/collectionAPI";
import { normalizeProfile, writeCachedProfile } from "@/lib/profileCache";
import CollectionDialog from "@/components/CollectionDialog";
import EditProfileDialog, { EditableProfile } from "@/components/EditProfileDialog";
import CollectionReactionButton from "@/components/CollectionReactionButton";
import CollectionReactorsDialog from "@/components/CollectionReactorsDialog";
import ReportDialog from "@/components/ReportDialog";
import { useAuth } from "@/components/AuthProvider";
import { useOverlay } from "@/components/RootProvider";
import ProfileHoverCard from "@/components/ProfileHoverCard";
import SharedPostCard from "@/components/SharedPostCard";
import StoryViewerDialog from "@/components/StoryViewerDialog";
import PostSkeleton from "@/components/PostSkeleton";
import AvatarOrStoryDialog from "@/components/AvatarOrStoryDialog";
import storyAPI from "@/lib/api/storyAPI";

/* ========== Helpers ========== */
function asArray<T>(x: T | T[] | undefined | null): T[] {
  if (!x) return [];
  return Array.isArray(x) ? x : [x];
}

function resolveProfile(idOrUsername: string): UserProfile | null {
  const list = asArray<UserProfile>(mockUserProfile);
  const found =
    list.find(p => p.id === idOrUsername) ??
    list.find(p => p.username === idOrUsername);
  return found ?? null;
}

function resolvePosts(ownerId: string): PhotoPost[] {
  const list = asArray<PhotoPost>(mockPost);
  const hasUserId = list.length > 0 && Object.prototype.hasOwnProperty.call(list[0], "userId");
  // @ts-expect-error: userId có thể tồn tại trong mock
  return hasUserId ? list.filter(p => p.userId === ownerId) : list;
}

function resolveCollections(ownerId: string): CollectionResponse[] {
  const list = asArray<Collection>(mockCollection);
  const hasUserId = list.length > 0 && Object.prototype.hasOwnProperty.call(list[0], "userId");
  // @ts-expect-error: userId có thể tồn tại trong mock
  return hasUserId ? list.filter(c => c.userId === ownerId) : list;
}

/* ========== UI bits ========== */
function Stat({ label, value, onClick }: { label: string; value: number | string; onClick?: () => void }) {
  const clickable = typeof onClick === "function";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!clickable}
      className={`w-full text-center rounded-lg px-2 py-2 ${clickable ? "hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer" : "cursor-default"} disabled:cursor-default disabled:opacity-100`}
      style={{ border: "none", background: "transparent" }}
    >
      <div className="text-xl font-semibold">{value}</div>
      <div className="text-xs opacity-70">{label}</div>
    </button>
  );
}

function ActionButtons({
  profile,
  onEdit,
  isOwner,
  isUserFollowing,
  onFollowChange,
  currentUserId,
}: {
  profile: UserProfile;
  onEdit: () => void;
  isOwner: boolean;
  isUserFollowing: boolean;
  onFollowChange?: (isFollowing: boolean) => void;
  currentUserId?: string | null;
}) {
  const [following, setFollowing] = useState(isUserFollowing);
  const [reportOpen, setReportOpen] = useState(false);
  const router = useRouter();

  // Sync local state when prop changes
  useEffect(() => {
    setFollowing(isUserFollowing);
  }, [isUserFollowing]);

  const handleMessageClick = async () => {
    try {
      // gọi backend tạo / lấy DM giữa currentUser và profile này
      const conv = await chatAPI.getOrCreateDm(profile.id);
      // điều hướng sang trang chat, truyền conversationId
      router.push(`/chat?conversationId=${conv.id}`);
    } catch (e: any) {
      alert(e?.error || e?.message || "Failed to start conversation");
    }
  };

  const handleFollowClick = async () => {
    try {
      if (following) {
        await profileAPI.unfollow(profile.id);
      } else {
        await profileAPI.follow(profile.id);
      }
      const newFollowingState = !following;
      setFollowing(newFollowingState);
      onFollowChange?.(newFollowingState);
    } catch (e: any) {
      alert(e?.error || e?.message || 'Action failed');
    }
  };

  if (isOwner) {
    return (
      <div className="flex gap-2 items-center">
        <Button label="Edit profile" className="p-button-outlined" onClick={onEdit} />
        <Button icon="pi pi-share-alt" className="p-button-text" />
        <MoreMenuButton isOwner={true} />
      </div>
    );
  }
  return (
    <div className="flex gap-2 items-center">
      <Button
        label={following ? "Unfollow" : "Follow"}
        className={following ? "p-button-outlined" : "p-button-rounded"}
        onClick={handleFollowClick}
      />
      <Button
        icon="pi pi-envelope"
        className="p-button-outlined"
        onClick={handleMessageClick}
      />
      <Button icon="pi pi-flag" className="p-button-text" onClick={() => setReportOpen(true)} />
      <MoreMenuButton isOwner={false} />
      <ReportDialog
        visible={reportOpen}
        onHide={() => setReportOpen(false)}
        targetType={0 as ReportTarget} // ReportTarget.User = 0
        targetId={profile.id}
        reporterProfileId={currentUserId || ""}
        targetName={profile.username}
      />
    </div>
  );
}

function MoreMenuButton({ isOwner }: { isOwner?: boolean }) {
  const t = useTranslations("ProfilePage");
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const handleClick = (event: MouseEvent) => {
      if (!wrapperRef.current || wrapperRef.current.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const handleAction = (key: string) => {
    setOpen(false);
    if (key === "archive") {
      router.push("/archive");
    } else if (key === "trash") {
      router.push("/recycle-bin");
    }
  };

  const options = useMemo(() => {
    const list: { key: string; label: string; icon: string }[] = [];
    if (isOwner) {
      list.push(
        { key: "archive", label: t("Archive"), icon: "pi pi-box" },
        { key: "trash", label: t("RecycleBin"), icon: "pi pi-trash" }
      );
    }
    return list;
  }, [isOwner, t]);

  if (options.length === 0) return null;

  return (
    <div className="relative" ref={wrapperRef}>
      <Button
        icon="pi pi-ellipsis-h"
        className="p-button-text"
        aria-label={t("MoreOptions")}
        onClick={() => setOpen(v => !v)}
      />
      {open && (
        <div
          className="absolute right-0 mt-2 z-20 w-52 overflow-hidden rounded-xl border shadow-lg text-sm"
          style={{
            backgroundColor: "var(--bg-secondary)",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
        >
          {options.map(option => (
            <button
              key={option.key}
              type="button"
              className="flex items-center gap-3 w-full px-4 py-3 text-left transition-colors"
              style={{ color: "var(--text)" }}
              onMouseEnter={e => {
                e.currentTarget.style.backgroundColor = "var(--bg-hover)";
              }}
              onMouseLeave={e => {
                e.currentTarget.style.backgroundColor = "transparent";
              }}
              onClick={() => handleAction(option.key)}
            >
              <i className={option.icon} style={{ color: "var(--text-secondary)" }} />
              <span>{option.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PhotoGrid({ items, loadingMore }: { items: PhotoPost[]; loadingMore?: boolean }) {
  const { openAddToCollectionDialog } = useOverlay();
  const [nsfwConfirmedProfilePosts, setNsfwConfirmedProfilePosts] = useState<Set<string>>(new Set());

  const handleAddToCollection = (e: React.MouseEvent, postId: string) => {
    e.preventDefault();
    e.stopPropagation();
    openAddToCollectionDialog(postId);
  };

  const handleShowNSFW = (e: React.MouseEvent, postId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setNsfwConfirmedProfilePosts(prev => new Set(prev).add(postId));
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
      {items.map(p => {
        const isNSFW = false; // PhotoPost doesn't have isNSFW property
        return (
          <Link key={p.id} href={`/posts/${p.id}`} className="group relative overflow-hidden rounded-xl ring-1 ring-black/5 dark:ring-white/10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.imageUrl}
              alt={p.alt ?? ""}
              className={`h-44 w-full object-cover transition-transform group-hover:scale-105 ${isNSFW && !nsfwConfirmedProfilePosts.has(p.id) ? 'blur-2xl scale-110' : ''}`}
              loading="lazy"
            />
            {/* NSFW overlay */}
            {isNSFW && !nsfwConfirmedProfilePosts.has(p.id) && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                <button
                  type="button"
                  onClick={(e) => handleShowNSFW(e, p.id)}
                  className="px-3 py-1.5 bg-black/70 hover:bg-black/80 text-white text-xs rounded-lg backdrop-blur-sm transition-colors"
                >
                  <i className="pi pi-eye mr-1" />
                  Show NSFW
                </button>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 p-2 text-xs
                            bg-gradient-to-t from-black/60 to-transparent text-white opacity-0 group-hover:opacity-100 transition-opacity">
              <div className="flex items-center gap-3">
                <span className="pi pi-heart" /> {p.likeCount}
                <span className="pi pi-comments" /> {p.commentCount}
              </div>
              <div className="flex gap-1 items-center">
                <button
                  type="button"
                  onClick={(e) => handleAddToCollection(e, p.id)}
                  className="p-1 rounded-full hover:bg-white/20 transition-colors"
                  title="Add to collection"
                >
                  <i className="pi pi-bookmark text-sm" />
                </button>
                <div className="flex gap-1">
                  {p.tags?.slice(0, 2).map((t, idx) => (
                    <Tag key={`${p.id}-${t}-${idx}`} value={t} rounded className="!text-[10px]" />
                  ))}
                </div>
              </div>
            </div>
          </Link>
        );
      })}
      {loadingMore && <PostSkeleton variant="grid" count={4} wrap={false} />}
    </div>
  );
}

function CollectionsGrid({ items, onCountClick }: { items: CollectionResponse[]; onCountClick: (collectionId: string) => void }) {
  const FALLBACK_COVER = "https://via.placeholder.com/400x200/6366f1/ffffff?text=Collection";

  const handleReactionChange = (collectionId: string, newReactions: any, setter: (items: CollectionResponse[]) => void) => {
    setter(items.map(c => c.id === collectionId ? { ...c, reactions: newReactions } : c));
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
      {items.map(c => (
        <div key={c.id} className="rounded-2xl overflow-hidden ring-1 ring-black/5 dark:ring-white/10 bg-white/60 dark:bg-neutral-900/60 hover:ring-black/10 dark:hover:ring-white/20 transition-all">
          <Link href={`/collections/${c.id}`} className="block">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={c.coverImageUrl || FALLBACK_COVER} alt={c.title} className="w-full h-48 object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
              <div className="absolute bottom-3 left-3 right-3 text-white flex items-center justify-between">
                <div>
                  <div className="font-medium">{c.title}</div>
                  <div className="text-xs opacity-80">{c.postCount} photos</div>
                </div>
                <div onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
                  <CollectionReactionButton
                    collectionId={c.id}
                    reactions={c.reactions}
                    onReactionChange={(newReactions) => handleReactionChange(c.id, newReactions, () => {})}
                    onCountClick={() => onCountClick(c.id)}
                    size="small"
                    showCount={false}
                  />
                </div>
              </div>
            </div>
          </Link>
        </div>
      ))}
    </div>
  );
}

function StoryIndicator({ hasStories }: { hasStories: boolean }) {
  if (!hasStories) return null;

  return (
    <div className="absolute inset-0 rounded-full">
      {/* Animated gradient border */}
      <div className="absolute inset-0 rounded-full animate-pulse">
        <div className="absolute inset-0 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 rounded-full opacity-50"></div>
      </div>
      {/* Inner white border */}
      <div className="absolute inset-0.5 rounded-full border-4 border-white"></div>
      {/* Blue dot */}
      <div className="absolute top-0 right-0 w-4 h-4">
        <div className="relative">
          <div className="absolute inset-0 bg-blue-500 rounded-full"></div>
          <div className="absolute inset-0.5 bg-blue-500 rounded-full flex items-center justify-center">
            <div className="w-1.5 h-1.5 bg-white rounded-full"></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function FollowUserRow({ profile, onAvatarClick, onStoriesClick }: {
  profile: ProfileResponse;
  onAvatarClick?: () => void;
  onStoriesClick?: () => void;
}) {
  const display = profile.displayName || profile.username;
  const avatarSrc =
    profile.avatarUrl && profile.avatarUrl.trim().length > 0
      ? profile.avatarUrl
      : "/avatar-default.svg";

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // If it's the current profile page, show the dialog
    if (onAvatarClick && onStoriesClick) {
      // This will be handled by the parent component
    } else {
      // Otherwise navigate to profile
      window.location.href = `/profile/${profile.id}`;
    }
  };

  return (
    <Link href={`/profile/${profile.id}`} className="flex items-center gap-3">
      <ProfileHoverCard
        user={{
          id: profile.id,
          username: profile.username,
          name: display || "",
          avatarUrl: avatarSrc !== "/avatar-default.svg" ? avatarSrc : undefined,
          bio: profile.bio || undefined,
          followersCount: profile.followersCount ?? undefined,
          followingCount: profile.followingCount ?? undefined,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <div className="relative">
          <img
            src={avatarSrc}
            alt={display || profile.username}
            className="w-10 h-10 rounded-full cursor-pointer border"
            onClick={handleClick}
          />
          <StoryIndicator hasStories={false} />
        </div>
      </ProfileHoverCard>
      <div>
        <div className="text-sm font-medium">{display}</div>
        <div className="text-xs opacity-70">@{profile.username}</div>
      </div>
    </Link>
  );
}

function FollowListDialog({
  type,
  visible,
  loading,
  error,
  profiles,
  hasNext,
  loadingMore,
  onLoadMore,
  onHide,
  searchQuery,
  onSearchChange,
}: {
  type: "followers" | "following";
  visible: boolean;
  loading: boolean;
  error: string | null;
  profiles: ProfileResponse[];
  hasNext?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onHide: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
}) {
  const title = type === "followers" ? "Followers" : "Following";
  const [inputValue, setInputValue] = useState(searchQuery);

  // Sync internal input value with external searchQuery
  useEffect(() => {
    setInputValue(searchQuery);
  }, [searchQuery]);

  // Reset search when dialog opens/closes
  useEffect(() => {
    if (!visible) {
      setInputValue("");
    }
  }, [visible]);

  // Debounced search trigger
  useEffect(() => {
    const handler = setTimeout(() => {
      if (inputValue !== searchQuery) {
        onSearchChange(inputValue);
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [inputValue, searchQuery, onSearchChange]);

  return (
    <Dialog
      header={title}
      visible={visible}
      onHide={onHide}
      dismissableMask
      style={{ width: "min(640px, 92vw)" }}
      contentStyle={{ padding: "1.5rem" }}
    >
      {/* Search Input */}
      <div className="mb-4 relative">
        <span className="p-input-icon-left w-full">
          <i className="pi pi-search" />
          <InputText
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={`Search ${type === "followers" ? "followers" : "following"} by username or name...`}
            className="w-full pl-10 pr-8"
          />
        </span>
        {inputValue && (
          <button
            type="button"
            onClick={() => {
              setInputValue("");
              onSearchChange("");
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs opacity-60 hover:opacity-100 p-1"
            title="Clear search"
          >
            <i className="pi pi-times" />
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-8 text-center text-sm opacity-70 flex items-center justify-center gap-2">
          <i className="pi pi-spin pi-spinner text-base" />
          <span>Searching {type === "followers" ? "followers" : "following"}...</span>
        </div>
      ) : error ? (
        <div className="py-4 text-sm text-red-500 text-center">{error}</div>
      ) : profiles.length === 0 ? (
        <div className="py-8 text-center text-sm opacity-70">
          {searchQuery.trim()
            ? `No accounts found matching "${searchQuery}".`
            : type === "followers"
            ? "No followers yet."
            : "No following accounts yet."}
        </div>
      ) : (
        <div className="space-y-3">
          {profiles.map((p) => (
            <div
              key={p.id}
              className="rounded-xl p-3"
              style={{ backgroundColor: "var(--bg-secondary)", border: "1px solid var(--border)" }}
            >
              <FollowUserRow profile={p} />
            </div>
          ))}

          {hasNext && onLoadMore && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="w-full py-2.5 text-sm font-medium text-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                style={{ color: "var(--primary, #3b82f6)" }}
              >
                {loadingMore && <i className="pi pi-spin pi-spinner text-xs" />}
                <span>{loadingMore ? "Loading more..." : "Load more"}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

/* ========== PAGE (CLIENT) ========== */
export default function ProfilePage() {
  const t = useTranslations("Profile"); // thay cho getTranslations(server)
  const router = useRouter();
  const { user } = useAuth();
  const { showToast } = useOverlay();

  const params = useParams(); // { id?: string | string[] }
  const id = Array.isArray((params as any).id) ? (params as any).id[0] : (params as any).id as string | undefined;

  // Nếu không có id → chuyển 404 client-side hoặc render fallback
  if (!id) {
    // router.replace("/404"); return null;
    return <div className="p-6 text-sm opacity-70">Missing profile id.</div>;
  }

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<PhotoPost[]>([]);
  const [collections, setCollections] = useState<CollectionResponse[]>([]);
  const [reposts, setReposts] = useState<RepostResponse[]>([]);
  const [hasActiveStories, setHasActiveStories] = useState(false);
  const [showStoryViewer, setShowStoryViewer] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [newCollectionOpen, setNewCollectionOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  const [previewImage, setPreviewImage] = useState<{ url: string; alt: string } | null>(null);
  const [links, setLinks] = useState<SocialLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [followDialogType, setFollowDialogType] = useState<"followers" | "following" | null>(null);
  const [followDialogVisible, setFollowDialogVisible] = useState(false);
  const [followDialogLoading, setFollowDialogLoading] = useState(false);
  const [followDialogError, setFollowDialogError] = useState<string | null>(null);
  const [followDialogSearchQuery, setFollowDialogSearchQuery] = useState("");
  const [followersList, setFollowersList] = useState<ProfileResponse[]>([]);
  const [followingList, setFollowingList] = useState<ProfileResponse[]>([]);
  const [followDialogPage, setFollowDialogPage] = useState(1);
  const [followDialogHasNext, setFollowDialogHasNext] = useState(false);
  const [followDialogLoadingMore, setFollowDialogLoadingMore] = useState(false);
  const followRequestKeyRef = useRef(0);
  const [isUserFollowing, setIsUserFollowing] = useState(false);
  const [reactorsDialogOpen, setReactorsDialogOpen] = useState(false);
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [showAvatarPreview, setShowAvatarPreview] = useState(false);
  const [profilePostsPage, setProfilePostsPage] = useState(1);
  const [hasNextProfilePosts, setHasNextProfilePosts] = useState(false);
  const [loadingMoreProfilePosts, setLoadingMoreProfilePosts] = useState(false);

  const [repostsPage, setRepostsPage] = useState(1);
  const [hasNextReposts, setHasNextReposts] = useState(false);
  const [loadingMoreReposts, setLoadingMoreReposts] = useState(false);

  const [collectionsPage, setCollectionsPage] = useState(1);
  const [hasNextCollections, setHasNextCollections] = useState(false);
  const [loadingMoreCollections, setLoadingMoreCollections] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true); setError(null);
      try {
        const p = await profileAPI.getById(id);
        const norm = normalizeProfile(p);
        if (!cancelled && norm) setProfile(norm);
        const res = await postAPI.getByProfile(id, 1, 10);
        const postItems = res.data || res.items || [];
        const postCount = typeof res.totalCount === "number" ? res.totalCount : postItems.length;
        const mapped: PhotoPost[] = postItems.map((x: PostResponse) => ({
          id: x.id,
          imageUrl: x.medias?.[0]?.thumbnailUrl || x.medias?.[0]?.url || "",
          alt: x.caption ?? "",
          width: x.medias?.[0]?.width || 0,
          height: x.medias?.[0]?.height || 0,
          createdAtISO: x.createdAt,
          likeCount: x.reactions?.total ?? 0,
          commentCount: Number(x.commentsCount ?? x.commentsCount ?? 0) || 0,
          tags: (x.tags || []).map(t => t.name),
          isNSFW: x.isNSFW,
        }));
        if (!cancelled) {
          setPosts(mapped);
          setProfilePostsPage(res.page || 1);
          setHasNextProfilePosts(res.hasNext ?? false);
        }
        if (!cancelled) {
          setProfile(prev => {
            if (!prev) return prev;
            return {
              ...prev,
              stats: {
                ...(prev.stats || { followers: 0, following: 0, posts: 0 }),
                posts: postCount,
              },
            };
          });
        }

        // Check if user has active stories
        let hasStories = false;
        let storyCountRes: any = null;
        let storiesRes: any = null;
        let userStoriesInFeed: any[] = [];

        try {
          // Method 1: Use count API
          try {
            storyCountRes = await storyAPI.getProfileStoryCount(id);
            const count = typeof storyCountRes === 'number' ? storyCountRes : storyCountRes?.count || 0;
            hasStories = count > 0;
          } catch (err) {
            console.log("Count API failed, trying stories list API");
          }

          // Method 2: Fetch actual stories and check
          if (!hasStories) {
            try {
              storiesRes = await storyAPI.getByProfile(id);
              console.log("Stories response:", storiesRes);
              const stories = Array.isArray(storiesRes) ? storiesRes : storiesRes || [];

              // Check if we got any stories at all
              if (stories.length > 0) {
                // Filter out expired stories (stories last 24 hours)
                const now = new Date();
                const activeStories = stories.filter((story: any) => {
                  const expiresAt = new Date(story.expiresAt || story.ExpiresAt || 0);
                  return expiresAt > now;
                });
                hasStories = activeStories.length > 0;
              }
            } catch (err) {
              console.log("Get stories API failed:", err);
            }
          }

          // Method 3: Check feed (this user might be in the feed)
          if (!hasStories && user) {
            try {
              const feedRes = await storyAPI.getFeed(1, 50);
              const feed = feedRes?.data || feedRes?.items || (Array.isArray(feedRes) ? feedRes : []);
              console.log("Feed response:", feed);
              userStoriesInFeed = Array.isArray(feed) ?
                feed.filter((story: any) => story.profileId === id || story.Profile?.Id === id) :
                [];
              console.log("User stories in feed:", userStoriesInFeed.length);
              hasStories = userStoriesInFeed.length > 0;
            } catch (err) {
              console.log("Feed check failed:", err);
            }
          }

          if (!cancelled) {
            setHasActiveStories(hasStories);
          }
        } catch (err) {
          console.error("Failed to load stories:", err);
          if (!cancelled) setHasActiveStories(false);
        }

        // Check if current user is following this profile by fetching followers
        if (user?.id && user.id !== id) {
          try {
            const followersRes = await profileAPI.followers(id, 0, 200);
            const items: any[] = Array.isArray(followersRes) ? followersRes : followersRes?.items ?? [];
            const followerIds = items
              .map((f) => f.followerId)
              .filter(Boolean);
            const isFollowing = followerIds.includes(user.id);
            if (!cancelled) setIsUserFollowing(isFollowing);
          } catch (err) {
            console.error("Failed to check follow status:", err);
          }
        }

        // Fetch user's collections
        const collectionsRes = await collectionAPI.getByOwner(id, 1, 10);
        const FALLBACK_COLLECTION_COVER = "https://via.placeholder.com/400x200/6366f1/ffffff?text=Collection";
        const collData = collectionsRes.data || collectionsRes.items || [];
        const mappedCollections: CollectionResponse[] = collData.map((c) => ({
          ...c,
          coverImageUrl: c.coverImageUrl?.trim() || FALLBACK_COLLECTION_COVER,
        }));
        if (!cancelled) {
          setCollections(mappedCollections as any);
          setCollectionsPage(collectionsRes.page || 1);
          setHasNextCollections(collectionsRes.hasNext ?? false);
        }

        // Fetch user's reposts
        try {
          const repostsRes = await postAPI.getProfileShares(id, 1, 10);
          if (!cancelled) {
            setReposts(repostsRes.data || repostsRes.items || []);
            setRepostsPage(repostsRes.page || 1);
            setHasNextReposts(repostsRes.hasNext ?? false);
          }
        } catch {
          // Reposts are optional, don't fail if loading fails
          if (!cancelled) setReposts([]);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.error || e?.message || 'Failed to load profile');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id, user?.id]);

  const detectSocialKindFromUrl = (url: string): SocialKind | "Website" => {
    let host = "";
    try {
      const normalized = url.startsWith("http://") || url.startsWith("https://") ? url : `https://${url}`;
      host = new URL(normalized).hostname.toLowerCase();
    } catch {
      return "Website";
    }

    if (host.includes("facebook.com")) return "Facebook";
    if (host.includes("instagram.com")) return "Instagram";
    if (host.includes("twitter.com") || host.includes("x.com")) return "Twitter";
    if (host.includes("tiktok.com")) return "Tiktok";
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "Youtube";
    if (host.includes("github.com")) return "Github";
    if (host.includes("linkedin.com")) return "LinkedIn";
    return "Website";
  };

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;

    const loadLinks = async () => {
      setLoadingLinks(true);
      try {
        const raw = await profileAPI.getLinksPublic(profile.id);
        const items: any[] = Array.isArray(raw) ? raw : raw?.items ?? [];
        if (cancelled) return;
        const mapped: SocialLink[] = items
          .map((x) => {
            const url: string = (x.url ?? x.Url ?? "").trim();
            if (!url) return null;
            const rawKind = x.socialKind ?? x.SocialKind ?? x.type ?? x.Type ?? x.kind ?? x.Kind;
            let socialKind: SocialKind | "Website";
            if (typeof rawKind === "number") {
              const map: Record<number, SocialKind> = {
                0: "Website",
                1: "Facebook",
                2: "Instagram",
                3: "Twitter",
                4: "Tiktok",
                5: "Youtube",
                6: "Github",
                7: "LinkedIn",
              };
              socialKind = map[rawKind] ?? "Website";
            } else if (typeof rawKind === "string") {
              const k = rawKind as SocialKind;
              socialKind =
                k === "Website" ||
                  k === "Facebook" ||
                  k === "Instagram" ||
                  k === "Twitter" ||
                  k === "Tiktok" ||
                  k === "Youtube" ||
                  k === "Github" ||
                  k === "LinkedIn"
                  ? k
                  : detectSocialKindFromUrl(url);
            } else {
              socialKind = detectSocialKindFromUrl(url);
            }

            const rawId = x.id ?? x.Id;
            return {
              id: rawId ? String(rawId) : undefined,
              socialKind,
              url,
            } as SocialLink;
          })
          .filter((x): x is SocialLink => Boolean(x));
        setLinks(mapped);
      } catch {
        if (!cancelled) setLinks([]);
      } finally {
        if (!cancelled) setLoadingLinks(false);
      }
    };

    loadLinks();

    return () => {
      cancelled = true;
    };
  }, [profile]);

  useEffect(() => {
    if (!previewImage) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPreviewImage(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [previewImage]);

  const handleLoadMoreProfilePosts = async () => {
    if (!id || loadingMoreProfilePosts || !hasNextProfilePosts) return;
    setLoadingMoreProfilePosts(true);
    try {
      const nextPage = profilePostsPage + 1;
      const res = await postAPI.getByProfile(id, nextPage, 10);
      const postItems = res.data || res.items || [];
      const mapped: PhotoPost[] = postItems.map((x: PostResponse) => ({
        id: x.id,
        imageUrl: x.medias?.[0]?.thumbnailUrl || x.medias?.[0]?.url || "",
        alt: x.caption ?? "",
        width: x.medias?.[0]?.width || 0,
        height: x.medias?.[0]?.height || 0,
        createdAtISO: x.createdAt,
        likeCount: x.reactions?.total ?? 0,
        commentCount: Number(x.commentsCount ?? x.commentsCount ?? 0) || 0,
        tags: (x.tags || []).map(t => t.name),
        isNSFW: x.isNSFW,
      }));
      setPosts((prev) => [...prev, ...mapped]);
      setProfilePostsPage(res.page || nextPage);
      setHasNextProfilePosts(res.hasNext ?? false);
    } catch (e: any) {
      console.error("Failed to load more user posts:", e);
    } finally {
      setLoadingMoreProfilePosts(false);
    }
  };

  const handleLoadMoreReposts = async () => {
    if (!id || loadingMoreReposts || !hasNextReposts) return;
    setLoadingMoreReposts(true);
    try {
      const nextPage = repostsPage + 1;
      const res = await postAPI.getProfileShares(id, nextPage, 10);
      const newItems = res.data || res.items || [];
      setReposts((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const filtered = newItems.filter((r) => !existingIds.has(r.id));
        return [...prev, ...filtered];
      });
      setRepostsPage(res.page || nextPage);
      setHasNextReposts(res.hasNext ?? false);
    } catch (e: any) {
      console.error("Failed to load more reposts:", e);
    } finally {
      setLoadingMoreReposts(false);
    }
  };

  const handleLoadMoreCollections = async () => {
    if (!id || loadingMoreCollections || !hasNextCollections) return;
    setLoadingMoreCollections(true);
    try {
      const nextPage = collectionsPage + 1;
      const res = await collectionAPI.getByOwner(id, nextPage, 10);
      const collData = res.data || res.items || [];
      const FALLBACK_COLLECTION_COVER = "https://via.placeholder.com/400x200/6366f1/ffffff?text=Collection";
      const mapped: CollectionResponse[] = collData.map((c) => ({
        ...c,
        coverImageUrl: c.coverImageUrl?.trim() || FALLBACK_COLLECTION_COVER,
      }));
      setCollections((prev) => {
        const existingIds = new Set(prev.map((c) => c.id));
        const filtered = mapped.filter((c) => !existingIds.has(c.id));
        return [...prev, ...filtered];
      });
      setCollectionsPage(res.page || nextPage);
      setHasNextCollections(res.hasNext ?? false);
    } catch (e: any) {
      console.error("Failed to load more collections:", e);
    } finally {
      setLoadingMoreCollections(false);
    }
  };

  const fetchFollowData = useCallback(async (
    kind: "followers" | "following",
    page: number,
    query: string,
    append: boolean
  ) => {
    if (!profile) return;
    const requestKey = ++followRequestKeyRef.current;
    if (!append) {
      setFollowDialogLoading(true);
      setFollowDialogError(null);
    } else {
      setFollowDialogLoadingMore(true);
    }

    try {
      const q = query.trim() || undefined;
      const res = kind === "followers"
        ? await profileAPI.followers(profile.id, page, 10, q)
        : await profileAPI.followings(profile.id, page, 10, q);

      const items: FollowResponse[] = res.data || res.items || (Array.isArray(res) ? res : []);
      
      const resolvedProfiles: ProfileResponse[] = [];
      const missingIds: string[] = [];

      for (const item of items) {
        const targetId = (kind === "followers" ? item.followerId : item.followeeId) || "";
        if (!targetId) continue;
        if (item.username) {
          resolvedProfiles.push({
            id: targetId,
            username: item.username,
            displayName: item.displayName || item.username,
            avatarUrl: item.avatarUrl || "/avatar-default.svg",
            bio: item.bio || "",
            isMe: !!user?.id && targetId === user.id,
          });
        } else {
          missingIds.push(targetId);
        }
      }

      if (missingIds.length > 0) {
        const fetched = await Promise.allSettled(missingIds.map((pid) => profileAPI.getById(pid)));
        for (const r of fetched) {
          if (r.status === "fulfilled" && r.value) {
            resolvedProfiles.push(r.value);
          }
        }
      }

      if (followRequestKeyRef.current !== requestKey) return;

      if (kind === "followers") {
        setFollowersList((prev) => append ? [...prev, ...resolvedProfiles] : resolvedProfiles);
      } else {
        setFollowingList((prev) => append ? [...prev, ...resolvedProfiles] : resolvedProfiles);
      }
      setFollowDialogPage(res.page || page);
      setFollowDialogHasNext(res.hasNext ?? false);
    } catch (e: any) {
      if (followRequestKeyRef.current !== requestKey) return;
      setFollowDialogError(e?.error || e?.message || "Failed to load list");
      if (!append) {
        if (kind === "followers") setFollowersList([]);
        else setFollowingList([]);
        setFollowDialogHasNext(false);
      }
    } finally {
      if (followRequestKeyRef.current === requestKey) {
        setFollowDialogLoading(false);
        setFollowDialogLoadingMore(false);
      }
    }
  }, [profile, user?.id]);

  const openFollowDialog = (kind: "followers" | "following") => {
    if (!profile) return;
    setFollowDialogType(kind);
    setFollowDialogVisible(true);
    setFollowDialogSearchQuery("");
    setFollowDialogPage(1);
    fetchFollowData(kind, 1, "", false);
  };

  const handleSearchFollowList = useCallback((query: string) => {
    if (!followDialogType) return;
    setFollowDialogSearchQuery(query);
    setFollowDialogPage(1);
    fetchFollowData(followDialogType, 1, query, false);
  }, [followDialogType, fetchFollowData]);

  const handleLoadMoreFollowList = useCallback(() => {
    if (!followDialogType || followDialogLoadingMore || !followDialogHasNext) return;
    const nextPage = followDialogPage + 1;
    fetchFollowData(followDialogType, nextPage, followDialogSearchQuery, true);
  }, [followDialogType, followDialogLoadingMore, followDialogHasNext, followDialogPage, followDialogSearchQuery, fetchFollowData]);

  const closeFollowDialog = () => {
    setFollowDialogVisible(false);
    setFollowDialogType(null);
    setFollowDialogError(null);
    setFollowDialogSearchQuery("");
  };

  const [editOpen, setEditOpen] = useState(false);
  const onSaveProfile = async (p: EditableProfile, files: { avatar?: File | null; cover?: File | null } = {}) => {
    if (!profile || savingProfile) return;
    setSavingProfile(true);
    try {
      let avatarUrl: string | null | undefined = p.avatarUrl === null ? null : profile.avatarUrl ?? null;
      let coverUrl: string | null | undefined = p.coverUrl === null ? null : profile.coverUrl ?? null;

      if (files?.avatar) {
        const media = await profileAPI.uploadAvatar(files.avatar);
        avatarUrl = media?.thumbnailUrl || media?.url || avatarUrl;
      }
      if (files?.cover) {
        const media = await profileAPI.uploadPoster(files.cover);
        coverUrl = media?.thumbnailUrl || media?.url || coverUrl;
      }

      const payload: Record<string, any> = {
        displayName: p.displayName,
        bio: p.bio ?? null,
        website: p.website ?? null,
        location: p.location ?? null,
      };
      Object.keys(payload).forEach(key => {
        if (payload[key] === undefined) delete payload[key];
      });

      const updated = await profileAPI.update(payload);
      const normalized = normalizeProfile(updated);
      if (normalized) {
        setProfile(normalized);
      } else {
        applyProfilePatch({
          displayName: p.displayName,
          bio: p.bio,
          website: p.website,
          location: p.location,
          avatarUrl: avatarUrl ?? "/avatar-default.svg",
          coverUrl: coverUrl ?? undefined,
        });
      }

      // Sync social links (best-effort)
      if (p.socialLinks) {
        try {
          const currentById = new Map<string, SocialLink>();
          links.forEach((l) => {
            if (l.id) currentById.set(l.id, l);
          });

          const next = (p.socialLinks || []).filter((l) => l.url.trim());

          // Determine removals and updates
          const toRemove: string[] = [];
          currentById.forEach((existing, id) => {
            const nextItem = next.find((n) => n.id === id);
            if (!nextItem) {
              toRemove.push(id);
            } else if (nextItem.url.trim() !== existing.url) {
              toRemove.push(id);
            }
          });

          // Determine additions (new or changed)
          const toAdd = next.filter(
            (n) =>
              !n.id ||
              !n.id ||
              !currentById.has(n.id) ||
              currentById.get(n.id)?.url !== n.url.trim()
          );

          for (const id of toRemove) {
            await profileAPI.removeLink(id);
          }

          for (const item of toAdd) {
            const url = item.url.trim();
            const kind = detectSocialKindFromUrl(url);
            await profileAPI.addLink({ socialKind: kind, url });
          }

          // Reload links after changes
          const raw = await profileAPI.getLinksPublic(profile.id);
          const items: any[] = Array.isArray(raw) ? raw : raw?.items ?? [];
          const mapped: SocialLink[] = items
            .map((x) => {
              const url: string = (x.url ?? x.Url ?? "").trim();
              if (!url) return null;
              const rawKind = x.socialKind ?? x.SocialKind ?? x.type ?? x.Type ?? x.kind ?? x.Kind;
              let socialKind: SocialKind | "Website";
              if (typeof rawKind === "number") {
                const map: Record<number, SocialKind> = {
                  0: "Website",
                  1: "Facebook",
                  2: "Instagram",
                  3: "Twitter",
                  4: "Tiktok",
                  5: "Youtube",
                  6: "Github",
                  7: "LinkedIn",
                };
                socialKind = map[rawKind] ?? "Website";
              } else if (typeof rawKind === "string") {
                const k = rawKind as SocialKind;
                socialKind =
                  k === "Website" ||
                    k === "Facebook" ||
                    k === "Instagram" ||
                    k === "Twitter" ||
                    k === "Tiktok" ||
                    k === "Youtube" ||
                    k === "Github" ||
                    k === "LinkedIn"
                    ? k
                    : detectSocialKindFromUrl(url);
              } else {
                socialKind = detectSocialKindFromUrl(url);
              }

              const rawId = x.id ?? x.Id;
              return {
                id: rawId ? String(rawId) : undefined,
                socialKind,
                url,
              } as SocialLink;
            })
            .filter((x): x is SocialLink => Boolean(x));
          setLinks(mapped);
        } catch {
          // ignore link sync errors; profile already updated
        }
      }

      showToast({
        severity: "success",
        summary: t("UpdateProfileSuccessTitle"),
        detail: t("UpdateProfileSuccessMessage"),
        life: 3500,
      });
      setEditOpen(false);
    } catch (e: any) {
      alert(e?.error || e?.message || "Failed to save profile");
    } finally {
      setSavingProfile(false);
    }
  };

  const applyProfilePatch = (patch: Partial<UserProfile>) => {
    setProfile(prev => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      try { writeCachedProfile(next.id, next); } catch { }
      return next;
    });
  };

  if (loading) return (
    <div className="min-h-screen">
      <div className="w-full aspect-[16/6] bg-slate-200 dark:bg-slate-800 animate-pulse" />
      <div className="mx-auto max-w-6xl px-6">
        <div className="relative -mt-16 h-32 w-32 rounded-full bg-slate-300 dark:bg-slate-700 animate-pulse ring-4" style={{ borderColor: 'var(--bg)' }} />
        <div className="mt-4 space-y-2">
          <div className="h-6 w-48 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-4 w-32 rounded bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        </div>
        <div className="mt-8">
          <PostSkeleton variant="grid" count={8} />
        </div>
      </div>
    </div>
  );
  if (error) return <div className="p-6 text-sm text-red-500">{error}</div>;
  if (!profile) return <div className="p-6 text-sm opacity-70">User not found.</div>;

  const isOwner = !!(profile.isMe || (user?.id && profile.id === user.id));
  const trimmedDisplayName = profile.displayName?.trim();
  const primaryName = trimmedDisplayName || profile.username;
  const coverUrl = profile.coverUrl ?? "";
  const avatarUrl = profile.avatarUrl ?? "/avatar-default.svg";
  const followDialogProfiles = followDialogType === "following" ? followingList : followersList;
  const followDialogTypeSafe = followDialogType ?? "followers";

  // Temporary debug display
  const showDebug = false; // Debug disabled

  return (
    <div className="min-h-screen">
      {/* COVER */}
      <div className="relative">
        <div className="relative w-full aspect-[16/6]" style={{ background: 'linear-gradient(135deg, var(--bg-secondary), transparent)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {coverUrl && (
            <button
              type="button"
              className="absolute inset-0 h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              style={{ background: 'transparent' }}
              aria-label="Xem ảnh bìa"
              onClick={() => setPreviewImage({ url: coverUrl, alt: `${primaryName} cover` })}
            >
              <img
                src={coverUrl}
                alt={`${primaryName} cover`}
                className="h-full w-full object-cover"
              />
            </button>
          )}
        </div>

        {/* AVATAR */}
        <div className="absolute inset-x-0 -bottom-8 sm:-bottom-10 md:-bottom-12">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="relative h-24 w-24 sm:h-32 sm:w-32 md:h-40 md:w-40 rounded-full overflow-hidden ring-4" style={{ borderColor: 'var(--bg)', backgroundColor: 'var(--bg-secondary)' }}>
              {avatarUrl ? (
                <button
                  type="button"
                  className="absolute inset-0 h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded-full"
                  style={{ background: 'transparent' }}
                  aria-label="Xem avatar"
                  onClick={() => {
                    if (hasActiveStories && !isOwner) {
                      // Show dialog to choose between avatar and stories
                      setShowAvatarPreview(true);
                    } else {
                      // Only show avatar preview
                      setPreviewImage({ url: avatarUrl, alt: `${primaryName} avatar` });
                    }
                  }}
                >
                  <div className="relative h-full w-full">
                    <img src={avatarUrl} alt={`${primaryName} avatar`} className="h-full w-full object-cover" />
                    {hasActiveStories && (
                      <div className="absolute top-2 right-2">
                        <StoryIndicator hasStories={true} />
                      </div>
                    )}
                    {/* Debug indicator - always show during development */}
                    {showDebug && (
                      <div className="absolute top-2 left-2 bg-black/50 text-white text-xs px-2 py-1 rounded">
                        Stories: {hasActiveStories ? 'YES' : 'NO'}
                      </div>
                    )}
                  </div>
                </button>
              ) : (
                <div className="h-full w-full grid place-items-center text-sm opacity-60">No avatar</div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* HEADER INFO */}
      <div className="mx-auto max-w-6xl px-4 sm:px-6" style={{ color: 'var(--text)' }}>
        <div className="flex flex-col md:flex-row gap-4 justify-between pt-10 sm:pt-14 md:pt-16">
          <div>
            <div className="text-2xl font-semibold">{primaryName}</div>
            {trimmedDisplayName && (
              <div className="text-sm opacity-70">@{profile.username}</div>
            )}

            <div className="mt-3 text-sm max-w-2xl">{profile.bio}</div>

            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm opacity-80">
              {profile.location && (
                <span className="inline-flex items-center gap-1">
                  <i className="pi pi-map-marker" /> {profile.location}
                </span>
              )}
              {profile.website && (
                <a className="inline-flex items-center gap-1 underline underline-offset-2 hover:opacity-100"
                  href={profile.website} target="_blank" rel="noreferrer">
                  <i className="pi pi-globe" /> {t("Website")}
                </a>
              )}
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-3">
            <div className="grid grid-cols-2 gap-4">
              <Stat
                label="Followers"
                value={profile.stats?.followers ?? 0}
                onClick={() => openFollowDialog("followers")}
              />
              <Stat
                label="Following"
                value={profile.stats?.following ?? 0}
                onClick={() => openFollowDialog("following")}
              />
            </div>
            <ActionButtons
              profile={profile}
              onEdit={() => setEditOpen(true)}
              isOwner={isOwner}
              isUserFollowing={isUserFollowing}
              onFollowChange={(isFollowing) => {
                setIsUserFollowing(isFollowing);
                // Cập nhật số lượng followers locally
                setProfile((prev) => {
                  if (!prev) return prev;
                  const currentCount = prev.stats?.followers ?? 0;
                  return {
                    ...prev,
                    stats: {
                      ...(prev.stats || { followers: 0, following: 0, posts: 0 }),
                      followers: isFollowing ? currentCount + 1 : Math.max(0, currentCount - 1),
                    },
                  };
                });
              }}
              currentUserId={user?.id}
            />
          </div>
        </div>

        {/* TABS */}
        <div className="mt-8 mb-20">
          <TabView activeIndex={activeTab} onTabChange={(e) => setActiveTab(e.index)}>
            <TabPanel header={`Posts (${posts.length})`}>
              <PhotoGrid items={posts} loadingMore={loadingMoreProfilePosts} />
              {!loadingMoreProfilePosts && hasNextProfilePosts && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadMoreProfilePosts}
                    className="px-6 py-2.5 rounded-full font-medium text-sm transition-all shadow-sm hover:shadow flex items-center gap-2"
                    style={{
                      backgroundColor: "var(--primary, #3b82f6)",
                      color: "white",
                    }}
                  >
                    <span>Load more</span>
                  </button>
                </div>
              )}
            </TabPanel>

            <TabPanel header={`Reposts (${reposts.length})`}>
              {reposts.length === 0 ? (
                <div className="text-center py-12 text-sm opacity-70">
                  <i className="pi pi-inbox text-4xl mb-2" />
                  <p>No reposts yet</p>
                </div>
              ) : (
                <div className="flex flex-col gap-0">
                  {reposts.map((repost, index) => (
                    <div key={repost.id} className={index < reposts.length - 1 ? "mb-3" : ""}>
                      <SharedPostCard
                        repost={repost}
                        onNavigateToOriginal={() => router.push(`/posts/${repost.originalPostId}`)}
                        onProfileClick={() => router.push(`/u/${repost.username}`)}
                      />
                    </div>
                  ))}
                  {loadingMoreReposts && (
                    <div className="mt-3 space-y-4">
                      <PostSkeleton variant="feed" count={2} wrap={false} />
                    </div>
                  )}
                  {!loadingMoreReposts && hasNextReposts && (
                    <div className="mt-6 flex justify-center">
                      <button
                        type="button"
                        onClick={handleLoadMoreReposts}
                        className="px-6 py-2.5 rounded-full font-medium text-sm transition-all shadow-sm hover:shadow flex items-center gap-2"
                        style={{
                          backgroundColor: "var(--primary, #3b82f6)",
                          color: "white",
                        }}
                      >
                        <span>Load more</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </TabPanel>

            <TabPanel header={`Collections (${collections.length})`}>
              <CollectionsGrid items={collections} onCountClick={(id) => { setSelectedCollectionId(id); setReactorsDialogOpen(true); }} />
              {hasNextCollections && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={handleLoadMoreCollections}
                    disabled={loadingMoreCollections}
                    className="px-6 py-2.5 rounded-full font-medium text-sm transition-all shadow-sm hover:shadow flex items-center gap-2 disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--primary, #3b82f6)",
                      color: "white",
                    }}
                  >
                    {loadingMoreCollections ? "Loading..." : "Load more"}
                  </button>
                </div>
              )}
            </TabPanel>

            <TabPanel header="Links">
              <div className="rounded-2xl p-6" style={{ backgroundColor: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                <div className="space-y-3">
                  {loadingLinks ? (
                    <div className="text-sm opacity-70">Loading links...</div>
                  ) : links.length === 0 ? (
                    <div className="text-sm opacity-70">
                      No social links have been added yet.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-3">
                      {links.map((link) => {
                        const kind = link.socialKind;
                        const icon =
                          kind === "Facebook"
                            ? "pi pi-facebook"
                            : kind === "Instagram"
                              ? "pi pi-instagram"
                              : kind === "Twitter"
                                ? "pi pi-twitter"
                                : kind === "Tiktok"
                                  ? "pi pi-video"
                                  : kind === "Youtube"
                                    ? "pi pi-youtube"
                                    : kind === "Github"
                                      ? "pi pi-github"
                                      : kind === "LinkedIn"
                                        ? "pi pi-linkedin"
                                        : "pi pi-link";
                        return (
                          <a
                            key={link.id ?? link.url}
                            href={link.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-2 px-3 py-2 rounded-full text-sm"
                            style={{ backgroundColor: "var(--bg)", border: "1px solid var(--border)" }}
                          >
                            <i className={icon} />
                            <span className="truncate max-w-[180px]">{link.url}</span>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </TabPanel>
          </TabView>
        </div>
        <FollowListDialog
          type={followDialogTypeSafe}
          visible={followDialogVisible && !!followDialogType}
          loading={followDialogLoading}
          error={followDialogError}
          profiles={followDialogProfiles}
          hasNext={followDialogHasNext}
          loadingMore={followDialogLoadingMore}
          onLoadMore={handleLoadMoreFollowList}
          onHide={closeFollowDialog}
          searchQuery={followDialogSearchQuery}
          onSearchChange={handleSearchFollowList}
        />
        <EditProfileDialog
          open={editOpen}
          onClose={() => setEditOpen(false)}
          profile={{
            id: profile.id,
            username: profile.username,
            displayName: profile.displayName,
            bio: profile.bio ?? undefined,
            website: profile.website ?? undefined,
            location: profile.location ?? undefined,
            avatarUrl: profile.avatarUrl,
            coverUrl: profile.coverUrl,
            socialLinks: links.map((l) => ({ id: l.id, url: l.url })),
          }}
          onSave={onSaveProfile}
          saving={savingProfile}
        />
        {isOwner && (
          <CollectionDialog visible={newCollectionOpen} onHide={() => setNewCollectionOpen(false)} />
        )}
      </div>

      {previewImage && (
        <div
          className="fixed inset-0 z-[1000] bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImage(null)}
        >
          <div className="absolute top-4 right-4">
            <button
              type="button"
              className="w-10 h-10 grid place-items-center rounded-full bg-white/20 text-white hover:bg-white/30"
              aria-label="Close preview"
              onClick={(event) => {
                event.stopPropagation();
                setPreviewImage(null);
              }}
            >
              <i className="pi pi-times" />
            </button>
          </div>
          <div className="max-w-[90vw] max-h-[85vh]" onClick={(event) => event.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewImage.url}
              alt={previewImage.alt}
              className="max-h-[85vh] max-w-[90vw] object-contain rounded-lg shadow-2xl"
            />
          </div>
        </div>
      )}

      {selectedCollectionId && (
        <CollectionReactorsDialog
          visible={reactorsDialogOpen}
          onHide={() => setReactorsDialogOpen(false)}
          collectionId={selectedCollectionId}
        />
      )}

      <AvatarOrStoryDialog
        visible={showAvatarPreview}
        onHide={() => setShowAvatarPreview(false)}
        onAvatarClick={() => {
          setPreviewImage({ url: avatarUrl, alt: `${primaryName} avatar` });
          setShowAvatarPreview(false);
        }}
        onStoriesClick={() => {
          setShowStoryViewer(true);
          setShowAvatarPreview(false);
        }}
        profileName={primaryName}
        hasStories={hasActiveStories}
      />

      <StoryViewerDialog
        visible={showStoryViewer}
        onHide={() => setShowStoryViewer(false)}
        initialProfileId={profile?.id}
      />
    </div>
  );
}
