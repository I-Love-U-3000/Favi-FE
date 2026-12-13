import { fetchWrapper } from "@/lib/fetchWrapper";
import { NotificationDto, PagedResult } from "@/types";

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
  getNotifications: async (page = 1, pageSize = 20) =>
    normalizeNotificationPage(await fetchWrapper.get<unknown>(
      `/notifications?page=${page}&pageSize=${pageSize}`,
      true
    ), page, pageSize),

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
      true
    ),
};

export default notificationAPI;
