import { fetchWrapper } from "@/lib/fetchWrapper";
import { NotificationDto, PagedResult, PaginationResult } from "@/types";

function normalizePagination<T>(res: any): PaginationResult<T> & { items: T[]; pageSize: number; totalCount: number } {
  const data = Array.isArray(res?.data) ? res.data : (Array.isArray(res?.items) ? res.items : (Array.isArray(res) ? res : []));
  const page = typeof res?.page === "number" ? res.page : 1;
  const size = typeof res?.size === "number" ? res.size : (typeof res?.pageSize === "number" ? res.pageSize : data.length);
  const hasPrevious = typeof res?.hasPrevious === "boolean" ? res.hasPrevious : page > 1;
  const hasNext = typeof res?.hasNext === "boolean" ? res.hasNext : false;
  return {
    ...res,
    data,
    items: data,
    page,
    size,
    pageSize: size,
    hasPrevious,
    hasNext,
    totalCount: typeof res?.totalCount === "number" ? res.totalCount : data.length,
  };
}

// REST normalizes casing in fetchWrapper; SignalR bypasses that boundary.
export function normalizeNotification(payload: unknown): NotificationDto | null {
  if (!payload || typeof payload !== "object") return null;
  const fields = Object.fromEntries(Object.entries(payload).map(([key, value]) =>
    [key.charAt(0).toLowerCase() + key.slice(1), value]
  ));
  if (typeof fields.id !== "string" || !fields.id) return null;
  return fields as NotificationDto;
}

export function normalizeNotificationPage(payload: unknown, page = 1, pageSize = 20): PagedResult<NotificationDto> {
  const result = (payload ?? {}) as Partial<PagedResult<unknown>> & { data?: unknown[]; size?: number };
  const rows = result.items ?? result.data;
  const items = Array.isArray(rows)
    ? rows.map(normalizeNotification).filter((item): item is NotificationDto => item !== null)
    : [];
  return { items, page: result.page ?? page, pageSize: result.pageSize ?? result.size ?? pageSize,
    totalCount: result.totalCount ?? items.length };
}

export const notificationAPI = {
  getNotifications: async (page = 1, pageSize = 20) => {
    const raw = await fetchWrapper.get<unknown>(
      `/notifications?page=${page}&pageSize=${pageSize}&size=${pageSize}`,
      true
    );
    return normalizeNotificationPage(raw, page, pageSize);
  },

  getUnreadCount: () =>
    fetchWrapper.get<number>(
      `/notifications/unread-count`,
      true
    ),

  markAsRead: (notificationId: string) =>
    fetchWrapper.put<void>(
      `/notifications/${notificationId}/read`,
      undefined,
      true
    ),

  markAllAsRead: () =>
    fetchWrapper.put<void>(
      `/notifications/read-all`,
      undefined,
      true
    ),

  deleteNotification: (notificationId: string) =>
    fetchWrapper.del<void>(
      `/notifications/${notificationId}`,
      undefined,
      true
    ),

  deleteAllRead: () =>
    fetchWrapper.del<{ message: string; count: number }>(
      `/notifications/read`,
      undefined,
      true
    ),
};

export default notificationAPI;
