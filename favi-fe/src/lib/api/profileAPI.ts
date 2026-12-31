import { fetchWrapper } from "@/lib/fetchWrapper";
import type { PostMediaResponse, ProfileResponse, SocialKind, FollowResponse, PaginationResult } from "@/types";

const baseUrl = process.env.NEXT_PUBLIC_API_URL || "";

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

async function uploadProfileAsset(path: string, file: File): Promise<PostMediaResponse> {
  if (!baseUrl) throw new Error("Missing NEXT_PUBLIC_API_URL");
  const url = `${baseUrl}${path}`;
  const form = new FormData();
  form.append("file", file);

  const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
  const idempotencyKey = crypto.randomUUID();
  const doUpload = async (bearer?: string | null) => {
    const headers = { "Idempotency-Key": idempotencyKey, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) };
    const res = await fetch(url, { method: "POST", headers, body: form });
    return res;
  };

  let res = await doUpload(token);

  if (res.status === 401) {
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
    res = await doUpload(newAccess);
  }

  if (!res.ok) {
    let message = "Upload failed";
    try {
      const err = await res.json();
      message = err?.message || err?.error || message;
    } catch { }
    throw new Error(message);
  }

  return camelize<PostMediaResponse>(await res.json());
}

export const profileAPI = {
  getById: (id: string, authorLookup = false) => fetchWrapper.get<ProfileResponse>(`/profiles/${id}`, true, undefined, authorLookup),
  getRecommendations: async (page = 1, size = 10, skip?: number, take?: number) => {
    const q: string[] = [`page=${page}`, `size=${size}`];
    if (typeof skip === "number") q.push(`skip=${skip}`);
    if (typeof take === "number") q.push(`take=${take}`);
    const qs = `?${q.join("&")}`;
    const res = await fetchWrapper.get<any>(`/profiles/recommendations${qs}`, true);
    return normalizePagination<ProfileResponse>(res);
  },
  getAvatar: (id: string) => fetchWrapper.get<string>(`/profiles/avatar/${id}`, false),
  getPoster: (id: string) => fetchWrapper.get<string>(`/profiles/poster/${id}`, false),
  uploadAvatar: (file: File) => uploadProfileAsset("/profiles/avatar", file),
  uploadPoster: (file: File) => uploadProfileAsset("/profiles/poster", file),

  update: async (payload: any) => {
    // Perform update, then try to update local cache if possible
    const res = await fetchWrapper.put<any>("/profiles", payload, true);
    try {
      // Best-effort: normalize and cache if response includes profile
      const { normalizeProfile, writeCachedProfile } = await import("@/lib/profileCache");
      const norm = normalizeProfile(res);
      if (norm?.id) writeCachedProfile(norm.id, norm);
    } catch { }
    return res;
  },

  follow: (targetId: string) => fetchWrapper.post<any>(`/profiles/follow/${targetId}`, undefined, true),

  unfollow: (targetId: string) => fetchWrapper.del<any>(`/profiles/follow/${targetId}`, undefined, true),

  followers: async (
    id: string,
    page = 1,
    size = 10,
    skipOrQuery?: number | string,
    take?: number,
    query?: string
  ) => {
    let effectiveQuery: string | undefined;
    let effectiveSkip: number | undefined;
    if (typeof skipOrQuery === "string") {
      effectiveQuery = skipOrQuery;
    } else {
      effectiveSkip = skipOrQuery;
      effectiveQuery = query;
    }

    const q: string[] = [`page=${page}`, `size=${size}`];
    if (effectiveSkip !== undefined) q.push(`skip=${effectiveSkip}`);
    if (take !== undefined) q.push(`take=${take}`);
    if (effectiveQuery && effectiveQuery.trim()) q.push(`query=${encodeURIComponent(effectiveQuery.trim())}`);
    const qs = `?${q.join("&")}`;
    const res = await fetchWrapper.get<any>(`/profiles/${id}/followers${qs}`, true);
    return normalizePagination<FollowResponse>(res);
  },

  followings: async (
    id: string,
    page = 1,
    size = 10,
    skipOrQuery?: number | string,
    take?: number,
    query?: string
  ) => {
    let effectiveQuery: string | undefined;
    let effectiveSkip: number | undefined;
    if (typeof skipOrQuery === "string") {
      effectiveQuery = skipOrQuery;
    } else {
      effectiveSkip = skipOrQuery;
      effectiveQuery = query;
    }

    const q: string[] = [`page=${page}`, `size=${size}`];
    if (effectiveSkip !== undefined) q.push(`skip=${effectiveSkip}`);
    if (take !== undefined) q.push(`take=${take}`);
    if (effectiveQuery && effectiveQuery.trim()) q.push(`query=${encodeURIComponent(effectiveQuery.trim())}`);
    const qs = `?${q.join("&")}`;
    const res = await fetchWrapper.get<any>(`/profiles/${id}/followings${qs}`, true);
    return normalizePagination<FollowResponse>(res);
  },

  getFriends: async (id?: string, page = 1, size = 10) => {
    const q: string[] = [`page=${page}`, `size=${size}`];
    const qs = `?${q.join("&")}`;
    const path = id ? `/profiles/${id}/friends${qs}` : `/profiles/friends${qs}`;
    const res = await fetchWrapper.get<any>(path, true);
    return normalizePagination<ProfileResponse>(res);
  },

  getLinksPublic: (id: string) => fetchWrapper.get<any>(`/profiles/${id}/links`, false),

  getMyLinks: () => fetchWrapper.get<any>("/profiles/me/links", true),

  addLink: (dto: { socialKind: SocialKind | "Website" | string; url: string; label?: string }) =>
    fetchWrapper.post<any>("/profiles/links", dto, true),

  removeLink: (linkId: string) =>
    fetchWrapper.del<any>(`/profiles/links/${linkId}`, undefined, true),

  deleteMyAccount: () => fetchWrapper.del<any>("/profiles", undefined, true),

  // Normalize response to always expose { valid, message }
  checkUsername: async (username: string) => {
    const data = await fetchWrapper.get<any>(
      `/profiles/check-username?username=${encodeURIComponent(username)}`,
      false
    );
    const valid = Boolean(
      (data && (data.valid ?? data.available ?? data.isAvailable ?? data.is_valid ?? data.ok ?? data.success))
    );
    return { valid, message: data?.message } as { valid: boolean; message?: string };
  },

  getOnlineFriends: async (withinLastMinutes?: number, page = 1, size = 10) => {
    const q: string[] = [`page=${page}`, `size=${size}`];
    if (typeof withinLastMinutes === "number") q.push(`withinLastMinutes=${withinLastMinutes}`);
    const qs = `?${q.join("&")}`;
    const res = await fetchWrapper.get<any>(`/profiles/online-friends${qs}`, true);
    return normalizePagination<ProfileResponse>(res);
  },

  heartbeat: () => fetchWrapper.post<{ message: string; lastActiveAt: string }>("/profiles/heartbeat", undefined, true),
};

export default profileAPI;
