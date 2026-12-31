import { fetchWrapper } from "../fetchWrapper";
import type {
  CreatePostRequest,
  UpdatePostRequest,
  PostResponse,
  PostMediaResponse,
  PagedResult,
  PaginationResult,
  ReactionType,
  PostReactionResponse,
  CreateRepostRequest,
  RepostResponse,
  FeedItemDto,
} from "@/types";

const baseUrl = process.env.NEXT_PUBLIC_API_URL || "";

// ---------- helpers ----------
function isPlainObject(val: any) {
  return Object.prototype.toString.call(val) === "[object Object]";
}
function camelKey(k: string): string {
  if (!k) return k;
  return k[0].toLowerCase() + k.slice(1);
}
function camelize<T = any>(input: any): T {
  if (Array.isArray(input)) return input.map(camelize) as any;
  if (!isPlainObject(input)) return input;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(input)) out[camelKey(k)] = camelize(v);
  return out as T;
}

function normalizePagination<T>(res: any): PaginationResult<T> & { items: T[]; pageSize: number; totalCount: number } {
  const c = camelize(res);
  const data = Array.isArray(c?.data) ? c.data : (Array.isArray(c?.items) ? c.items : (Array.isArray(c) ? c : []));
  const page = typeof c?.page === "number" ? c.page : 1;
  const size = typeof c?.size === "number" ? c.size : (typeof c?.pageSize === "number" ? c.pageSize : data.length);
  const hasPrevious = typeof c?.hasPrevious === "boolean" ? c.hasPrevious : page > 1;
  const hasNext = typeof c?.hasNext === "boolean" ? c.hasNext : false;
  return {
    ...c,
    data,
    items: data,
    page,
    size,
    pageSize: size,
    hasPrevious,
    hasNext,
    totalCount: typeof c?.totalCount === "number" ? c.totalCount : data.length,
  };
}

// ---------- media upload with manual refresh ----------
async function uploadFiles(postId: string, files: File[]): Promise<PostMediaResponse[]> {
  if (!baseUrl) throw new Error("Missing NEXT_PUBLIC_API_URL");
  const url = `${baseUrl}/Posts/${postId}/media`;
  const form = new FormData();
  for (const f of files) form.append("files", f);

  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const idempotencyKey = crypto.randomUUID();
  const doUpload = async (bearer?: string | null) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body: form,
    });
    return res;
  };

  // first try
  let res = await doUpload(token);

  if (res.status === 401) {
    // 🔁 self-refresh: backend /auth/refresh nhận body là STRING
    const rt = typeof window !== "undefined" ? localStorage.getItem("refresh_token") : null;
    if (!rt) throw new Error("No refresh token");

    const refreshRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify(rt), 
    });
    if (!refreshRes.ok) throw new Error("Refresh token expired");

    const data = await refreshRes.json();
    const newAccess = data?.accessToken ?? data?.access_token;
    const newRefresh = data?.refreshToken ?? data?.refresh_token;
    if (newAccess && typeof window !== "undefined") localStorage.setItem("access_token", newAccess);
    if (newRefresh && typeof window !== "undefined") localStorage.setItem("refresh_token", newRefresh);

    // retry upload with new access
    res = await doUpload(newAccess);
  }

  if (!res.ok) {
    let message = "Upload failed";
    try {
      const data = await res.json();
      message = data?.message || data?.error || message;
    } catch {}
    throw new Error(message);
  }

  return camelize<PostMediaResponse[]>(await res.json());
}

export const postAPI = {
  // Reads
  getById: async (id: string) =>
    camelize<PostResponse>(await fetchWrapper.get<any>(`/Posts/${id}`)),

  getBatch: async (ids: string[]) => {
    if (!ids || ids.length === 0) return [];
    return camelize<PostResponse[]>(
      await fetchWrapper.post<any>("/Posts/batch", { ids }, true)
    );
  },

  getByProfile: async (profileId: string, page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(`/Posts/profile/${profileId}?page=${page}&size=${size}`)
    ),

  getFeed: async (page = 1, pageSize = 20): Promise<PagedResult<PostResponse>> => {
    const response = camelize<PagedResult<PostResponse> & { data?: PostResponse[]; size?: number }>(
      await fetchWrapper.get<any>(`/Posts/feed?page=${page}&size=${pageSize}&pageSize=${pageSize}`, true)
    );
    return { ...response, items: response.data ?? response.items ?? [], pageSize: response.size ?? response.pageSize };
  },

  getFeedWithReposts: async (page = 1, size = 10) =>
    normalizePagination<FeedItemDto>(
      await fetchWrapper.get<any>(`/Posts/feed-with-reposts?page=${page}&size=${size}`, true)
    ),

  getGuestFeed: async (page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(
        `/Posts/guest-feed?page=${page}&size=${size}`, 
        false 
      )
    ),

  getExplore: async (page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(`/Posts/explore?page=${page}&size=${size}`, true)
    ),

  getLatest: async (page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(`/Posts/latest?page=${page}&size=${size}`, false)
    ),

  getByTag: async (tagId: string, page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(`/Posts/tag/${tagId}?page=${page}&size=${size}`)
    ),

  getRelated: async (postId: string, page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(`/Posts/${postId}/related?page=${page}&size=${size}`)
    ),

  // Mutations
  create: (formData: FormData) =>
  fetchWrapper.post<PostResponse>("/posts", formData, true),
  update: (id: string, payload: UpdatePostRequest) =>
    fetchWrapper.put<any>(`/posts/${id}`, payload, true),
  delete: (id: string) =>
    fetchWrapper.del<any>(`/posts/${id}`, undefined, true),

  uploadMedia: (postId: string, files: File[]) => uploadFiles(postId, files),

  toggleReaction: (postId: string, type: ReactionType) =>
    fetchWrapper.post<any>(`/posts/${postId}/reactions?type=${encodeURIComponent(type)}`, undefined, true),

  getReactors: async (postId: string, page = 1, size = 10) =>
    normalizePagination<PostReactionResponse>(
      await fetchWrapper.get<any>(`/posts/${postId}/reactors?page=${page}&size=${size}`, true)
    ),

  // ---------- Recycle Bin ----------
  restore: (id: string) =>
    fetchWrapper.post<any>(`/posts/${id}/restore`, undefined, true),

  permanentDelete: (id: string) =>
    fetchWrapper.del<any>(`/posts/${id}/permanent`, undefined, true),

  getRecycleBin: async (page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(`/posts/recycle-bin?page=${page}&size=${size}`, true)
    ),

  // ---------- Archive ----------
  archive: (id: string) =>
    fetchWrapper.post<any>(`/posts/${id}/archive`, undefined, true),

  unarchive: (id: string) =>
    fetchWrapper.post<any>(`/posts/${id}/unarchive`, undefined, true),

  getArchived: async (page = 1, size = 10) =>
    normalizePagination<PostResponse>(
      await fetchWrapper.get<any>(`/posts/archived?page=${page}&size=${size}`, true)
    ),

  // ---------- Repost/Share ----------
  sharePost: (postId: string, payload: CreateRepostRequest) =>
    fetchWrapper.post<RepostResponse>(`/Posts/${postId}/share`, payload, true),

  unsharePost: (postId: string) =>
    fetchWrapper.del<any>(`/Posts/${postId}/share`, undefined, true),

  getRepost: async (repostId: string) =>
    camelize<RepostResponse>(
      await fetchWrapper.get<any>(`/Posts/shares/${repostId}`, true)
    ),

  getProfileShares: async (profileId: string, page = 1, size = 10) =>
    normalizePagination<RepostResponse>(
      await fetchWrapper.get<any>(`/Posts/profile/${profileId}/shares?page=${page}&size=${size}`)
    ),
};

export default postAPI;
