"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import storyAPI from "@/lib/api/storyAPI";
import type { StoryFeedResponse } from "@/types";
import { useTranslations } from "next-intl";
import StoryViewerDialog from "@/components/StoryViewerDialog";
import StoryDialog from "@/components/StoryDialog";
import {
  getHomeStoriesCache,
  updateHomeStoriesCache,
  type StoryItem,
} from "@/lib/cache/homeCache";

const STORIES_PAGE_SIZE = 8;

function mapFeedToStoryItems(feed: StoryFeedResponse[]): StoryItem[] {
  return feed.map((item) => ({
    profileId: item.profileId,
    username: item.profileUsername,
    avatarUrl: item.profileAvatarUrl,
    stories: item.stories,
    hasViewed: item.stories.every((s) => s.hasViewed),
  }));
}

function dedupeByProfileId<T extends { profileId: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.profileId)) return false;
    seen.add(item.profileId);
    return true;
  });
}

export default function StoryFeedStrip() {
  const { isAuthenticated, user } = useAuth();
  const t = useTranslations("Stories");
  const tStoryFeed = useTranslations("StoryFeed");

  const cachedStories = getHomeStoriesCache(user?.id);

  const [stories, setStories] = useState<StoryItem[]>(
    cachedStories.isInitialized ? cachedStories.stories : []
  );
  const [storyFeeds, setStoryFeeds] = useState<StoryFeedResponse[]>(
    cachedStories.isInitialized ? cachedStories.storyFeeds : []
  );
  const [loading, setLoading] = useState(!cachedStories.isInitialized);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(cachedStories.isInitialized ? cachedStories.page : 1);
  const [hasNext, setHasNext] = useState(
    cachedStories.isInitialized ? cachedStories.hasNext : false
  );
  const [error, setError] = useState<string | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string | undefined>();
  const [selectedStoryFeed, setSelectedStoryFeed] = useState<StoryFeedResponse | undefined>(undefined);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (cachedStories.isInitialized) return;

    let cancelled = false;

    const loadStories = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await storyAPI.getFeed(1, STORIES_PAGE_SIZE);
        const feed = dedupeByProfileId(res.data || res.items || []);

        if (!cancelled) {
          const storyItems = mapFeedToStoryItems(feed);
          const loadedPage = res.page || 1;
          const loadedHasNext = res.hasNext ?? false;

          setStories(storyItems);
          setStoryFeeds(feed);
          setPage(loadedPage);
          setHasNext(loadedHasNext);

          updateHomeStoriesCache({
            stories: storyItems,
            storyFeeds: feed,
            page: loadedPage,
            hasNext: loadedHasNext,
            isInitialized: true,
            userId: user?.id,
          });
        }
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.error || e?.message || t("LoadFailed"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadStories();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, t, cachedStories.isInitialized, user?.id]);

  const handleLoadMore = async () => {
    if (loadingMore || !hasNext) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const res = await storyAPI.getFeed(nextPage, STORIES_PAGE_SIZE);
      const newFeed = res.data || res.items || [];
      const newItems = mapFeedToStoryItems(newFeed);
      const updatedStories = dedupeByProfileId([...stories, ...newItems]);
      const updatedFeeds = dedupeByProfileId([...storyFeeds, ...newFeed]);
      const updatedPage = res.page || nextPage;
      const updatedHasNext = res.hasNext ?? false;

      setStories(updatedStories);
      setStoryFeeds(updatedFeeds);
      setPage(updatedPage);
      setHasNext(updatedHasNext);

      updateHomeStoriesCache({
        stories: updatedStories,
        storyFeeds: updatedFeeds,
        page: updatedPage,
        hasNext: updatedHasNext,
        userId: user?.id,
      });
    } catch (e: any) {
      console.error("Failed to load more stories:", e);
    } finally {
      setLoadingMore(false);
    }
  };

  // Show nothing for unauthenticated users
  if (!isAuthenticated) {
    return null;
  }

  if (loading) {
    return (
      <div className="w-full border-b overflow-hidden" style={{ borderColor: "var(--border)" }}>
        <div className="flex gap-4 py-4 px-2 animate-pulse">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="shrink-0">
              <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-neutral-700" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return null;
  }

  if (stories.length === 0) {
    return (
      <>
        <div className="w-full border-b overflow-hidden" style={{ borderColor: "var(--border)" }}>
          <div className="flex flex-col items-center justify-center py-4 px-2 text-center text-sm gap-2" style={{ color: "var(--text-secondary)" }}>
            <div className="flex items-center">
              <i className="pi pi-image text-2xl mr-2 opacity-50" />
              <span className="opacity-70">{tStoryFeed("Empty")}</span>
            </div>
            <button
              onClick={() => setCreateDialogOpen(true)}
              className="px-4 py-1.5 rounded-full text-white text-xs font-medium transition-colors flex items-center gap-1.5"
              style={{ backgroundColor: "var(--primary)" }}
            >
              <i className="pi pi-plus" />
              {tStoryFeed("AddStory")}
            </button>
          </div>
        </div>
        <StoryDialog
          visible={createDialogOpen}
          onHide={() => setCreateDialogOpen(false)}
          onSuccess={() => {
            setCreateDialogOpen(false);
            // Trigger a refresh by setting loading and clearing stories
            setLoading(true);
            setStories([]);
            storyAPI.getFeed(1, STORIES_PAGE_SIZE).then((res) => {
              const feed = dedupeByProfileId(res.data || res.items || []);
              const storyItems = mapFeedToStoryItems(feed);
              const loadedPage = res.page || 1;
              const loadedHasNext = res.hasNext ?? false;
              setStories(storyItems);
              setStoryFeeds(feed);
              setPage(loadedPage);
              setHasNext(loadedHasNext);
              updateHomeStoriesCache({
                stories: storyItems,
                storyFeeds: feed,
                page: loadedPage,
                hasNext: loadedHasNext,
                isInitialized: true,
                userId: user?.id,
              });
            }).catch(console.error).finally(() => setLoading(false));
          }}
        />
      </>
    );
  }

  return (
    <>
      <div
        className="w-full border-b overflow-hidden"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex gap-4 py-4 px-2 overflow-x-auto no-scrollbar items-center">
          {stories.map((story) => (
            <StoryItem
              key={story.profileId}
              story={story}
              onClick={() => {
                // Find the story feed for this profile
                const feed = storyFeeds.find(f => f.profileId === story.profileId);
                console.log("Story clicked:", {
                  profileId: story.profileId,
                  username: story.username,
                  storiesCount: story.stories.length,
                  foundFeed: !!feed,
                  feedStoriesCount: feed?.stories.length || 0
                });
                if (feed && feed.stories.length > 0) {
                  setSelectedProfileId(story.profileId);
                  setSelectedStoryFeed(feed);
                  setViewerOpen(true);
                } else {
                  console.error("No feed found for profile:", story.profileId);
                }
              }}
            />
          ))}

          {hasNext && (
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="shrink-0 flex flex-col items-center gap-1.5 group disabled:opacity-50"
              title={tStoryFeed("LoadMoreTitle")}
            >
              <div className="w-14 h-14 rounded-full border-2 border-dashed border-sky-400 dark:border-sky-500 hover:border-sky-500 dark:hover:border-sky-400 flex items-center justify-center transition-all bg-sky-50/50 dark:bg-sky-950/20 group-hover:scale-105">
                {loadingMore ? (
                  <i className="pi pi-spin pi-spinner text-sky-500 text-base" />
                ) : (
                  <i className="pi pi-plus text-sky-500 text-base group-hover:rotate-90 transition-transform" />
                )}
              </div>
              <span className="text-xs text-center max-w-[70px] truncate" style={{ color: "var(--text)" }}>
                {loadingMore ? tStoryFeed("Loading") : tStoryFeed("More")}
              </span>
            </button>
          )}
        </div>
      </div>

      <StoryViewerDialog
        visible={viewerOpen}
        onHide={() => {
          setViewerOpen(false);
          // Don't reset the selected values immediately to prevent re-renders
          // They will be reset when the dialog opens again
        }}
        initialProfileId={selectedProfileId}
        initialStoryFeed={selectedStoryFeed || undefined}
        onStoriesViewed={() => {
          // Refresh loaded stories to update hasViewed state without breaking pagination
          const refreshSize = Math.max(1, page) * STORIES_PAGE_SIZE;
          storyAPI.getFeed(1, refreshSize).then((res) => {
            const items = dedupeByProfileId(res.data || res.items || []);
            const storyItems = mapFeedToStoryItems(items);
            const updatedHasNext = res.hasNext ?? hasNext;
            setStories(storyItems);
            setStoryFeeds(items);
            setHasNext(updatedHasNext);
            updateHomeStoriesCache({
              stories: storyItems,
              storyFeeds: items,
              hasNext: updatedHasNext,
              userId: user?.id,
            });
          }).catch(console.error);
        }}
      />
    </>
  );
}

function StoryItem({
  story,
  onClick,
}: {
  story: StoryItem;
  onClick: () => void;
}) {
  const avatar = story.avatarUrl || "/avatar-default.svg";
  const displayName = story.username;

  return (
    <button
      className="shrink-0 flex flex-col items-center gap-1.5 group"
      onClick={onClick}
      title={`${displayName} (${story.stories.length} ${story.stories.length === 1 ? "story" : "stories"})`}
    >
      <div
        className={`relative p-[2px] rounded-full ${story.hasViewed
          ? "bg-gray-300 dark:bg-neutral-600"
          : "bg-gradient-to-tr from-sky-400 via-violet-400 to-amber-400"
          }`}
      >
        <div className="bg-white dark:bg-gray-900 rounded-full p-[2px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={avatar}
            alt={displayName}
            className="w-14 h-14 object-cover rounded-full group-hover:opacity-90 transition-opacity"
          />
        </div>
        {!story.hasViewed && (
          <div className="absolute -top-0.5 -right-0.5">
            <span className="flex h-3.5 w-3.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-sky-500" />
            </span>
          </div>
        )}
      </div>
      <span className="text-xs text-center max-w-[70px] truncate" style={{ color: "var(--text)" }}>
        {displayName}
      </span>
    </button>
  );
}
