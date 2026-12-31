"use client";

import * as signalR from "@microsoft/signalr";
import { toast } from "@/hooks/use-toast";

export interface ChatMessage {
  backendId: string;
  senderId: string;
  senderUsername: string;
  text?: string;
  timestamp: string;
  imageUrl?: string;
  stickerUrl?: string;
  readBy?: string[];
  postPreview?: {
    id: string;
    authorProfileId: string;
    caption?: string | null;
    thumbnailUrl?: string | null;
    mediasCount: number;
    createdAt: string;
  } | null;
}

export interface ChatRecipient {
  username: string;
  displayName?: string;
  avatar: string;
  isOnline: boolean;
  lastActiveAt?: string;
  profileId?: string;
}

export interface ChatConversation {
  id: string;
  key: string;
  recipient: ChatRecipient;
  messages: ChatMessage[];
  unreadCount?: number;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
}

export interface ConversationMessagesCache {
  messages: ChatMessage[];
  messagesPage: number;
  hasMoreMessages: boolean;
  scrollTop?: number;
  isAtBottom?: boolean;
}

export interface ChatCacheState {
  cachedUserId: string | null | undefined;
  conversations: ChatConversation[];
  selectedConversationId: string | null;
  messagesByConv: Record<string, ConversationMessagesCache>;
  conversationsPage: number;
  hasNextConversations: boolean;
  searchQuery: string;
  loadedConversations: Set<string>;
  isInitialized: boolean;
  chatListScrollTop: number;
}

const initialChatState: ChatCacheState = {
  cachedUserId: undefined,
  conversations: [],
  selectedConversationId: null,
  messagesByConv: {},
  conversationsPage: 1,
  hasNextConversations: false,
  searchQuery: "",
  loadedConversations: new Set(),
  isInitialized: false,
  chatListScrollTop: 0,
};

// Singleton in-memory store for Chat
const chatState: ChatCacheState = {
  ...initialChatState,
  loadedConversations: new Set(),
};

// Global hub connection reference
let activeChatHub: signalR.HubConnection | null = null;
let activeChatHubUserId: string | null = null;
const messageListeners = new Set<(message: any) => void>();

function ensureUserConsistency(userId: string | null | undefined) {
  if (userId === undefined) {
    return;
  }
  if (chatState.cachedUserId !== undefined && chatState.cachedUserId !== userId) {
    clearChatCache();
  }
  chatState.cachedUserId = userId;
}

export function getChatCache(userId?: string | null): ChatCacheState {
  ensureUserConsistency(userId);
  return chatState;
}

export function updateChatConversations(
  conversations: ChatConversation[],
  page: number,
  hasNext: boolean,
  userId?: string | null
) {
  ensureUserConsistency(userId);
  chatState.conversations = conversations;
  chatState.conversationsPage = page;
  chatState.hasNextConversations = hasNext;
  chatState.isInitialized = true;
}

export function setSelectedChatConversationId(id: string | null) {
  chatState.selectedConversationId = id;
}

export function setChatSearchQuery(query: string) {
  chatState.searchQuery = query;
}

export function getConversationMessages(
  conversationId: string
): ConversationMessagesCache | undefined {
  return chatState.messagesByConv[conversationId];
}

export function setConversationMessages(
  conversationId: string,
  cache: ConversationMessagesCache
) {
  chatState.messagesByConv[conversationId] = cache;
}

export function appendMessageToConversation(
  conversationId: string,
  message: ChatMessage
) {
  const current = chatState.messagesByConv[conversationId];
  if (current) {
    if (
      !current.messages.some(
        (m) =>
          m.backendId?.toLowerCase() === message.backendId?.toLowerCase()
      )
    ) {
      current.messages = [...current.messages, message];
    }
  } else {
    chatState.messagesByConv[conversationId] = {
      messages: [message],
      messagesPage: 1,
      hasMoreMessages: false,
    };
  }

  // Also update preview in conversations list
  chatState.conversations = chatState.conversations.map((c) => {
    if (c.id === conversationId) {
      return {
        ...c,
        lastMessagePreview: message.text || (message.imageUrl ? "[Image]" : "[Attachment]"),
        lastMessageAt: new Date().toISOString(),
        messages: current ? current.messages : [message],
      };
    }
    return c;
  });
}

export function addLoadedChatConversation(conversationId: string) {
  chatState.loadedConversations.add(conversationId);
}

export function clearConversationUnread(conversationId: string) {
  chatState.conversations = chatState.conversations.map((c) =>
    c.id === conversationId ? { ...c, unreadCount: 0 } : c
  );
}

export function incrementConversationUnread(conversationId: string) {
  chatState.conversations = chatState.conversations.map((c) =>
    c.id === conversationId ? { ...c, unreadCount: (c.unreadCount ?? 0) + 1 } : c
  );
}

export function saveChatListScroll(scrollTop: number) {
  chatState.chatListScrollTop = Math.max(0, scrollTop);
}

export function getChatListScroll(): number {
  return chatState.chatListScrollTop || 0;
}

export function saveConversationScroll(
  conversationId: string,
  scrollTop: number,
  isAtBottom: boolean
) {
  const current = chatState.messagesByConv[conversationId];
  if (current) {
    current.scrollTop = Math.max(0, scrollTop);
    current.isAtBottom = isAtBottom;
  }
}

export function saveConversationScrollTop(
  conversationId: string,
  scrollTop: number
) {
  const current = chatState.messagesByConv[conversationId];
  if (current) {
    current.scrollTop = Math.max(0, scrollTop);
  }
}

// ---------------- PERSISTENT SIGNALR HUB CONNECTION ----------------
export function getOrCreateChatHubConnection(
  userId: string,
  onMessageReceived?: (msg: any) => void
): signalR.HubConnection | null {
  if (typeof window === "undefined" || !userId) return null;

  if (onMessageReceived) {
    messageListeners.add(onMessageReceived);
  }

  // If existing connection for same user is available and healthy
  if (activeChatHub && activeChatHubUserId === userId) {
    return activeChatHub;
  }

  // If different user, stop old
  if (activeChatHub) {
    activeChatHub.stop().catch(() => {});
    activeChatHub = null;
    activeChatHubUserId = null;
  }

  const token = localStorage.getItem("access_token");
  if (!token) return null;

  activeChatHubUserId = userId;

  const connection = new signalR.HubConnectionBuilder()
    .withUrl(`${process.env.NEXT_PUBLIC_HUB_URL}/chatHub`, {
      skipNegotiation: false,
      withCredentials: false,
      accessTokenFactory: () => token || "",
    })
    .withAutomaticReconnect([0, 2000, 10000, 30000])
    .configureLogging({
      log: (logLevel, message) => {
        if (
          message.includes("stopped during negotiation") ||
          message.includes("Failed to start the connection") ||
          message.includes("connection was stopped")
        ) {
          return;
        }
        console.log(`[SignalR ${signalR.LogLevel[logLevel]}]`, message);
      },
    })
    .build();

  connection.on("ReceiveMessage", (message) => {
    // Notify all active listeners
    messageListeners.forEach((listener) => {
      try {
        listener(message);
      } catch (err) {
        console.error("Error in message listener:", err);
      }
    });

    // If message is from someone else, show popup notification if not currently active on this conversation
    if (message.senderId && message.senderId !== activeChatHubUserId) {
      const senderName = message.displayName || message.username || "Tin nhắn mới";
      const preview = message.content || (message.mediaUrl ? "Đã gửi một hình ảnh" : "Tin nhắn mới");

      const isCurrentConversation =
        typeof window !== "undefined" &&
        window.location.pathname.includes("/chat") &&
        chatState.selectedConversationId === message.conversationId;

      if (!isCurrentConversation) {
        try {
          toast({
            title: `💬 ${senderName}`,
            description: preview,
          });
        } catch {}
      }
    }
  });

  connection.on("UserJoined", (data: any) => {
    presenceListeners.forEach((l) => {
      try {
        l({
          conversationId: String(data?.conversationId || ""),
          userId: String(data?.userId || ""),
          isOnline: true,
        });
      } catch (err) {
        console.error("Error in presence listener:", err);
      }
    });
  });

  connection.on("UserLeft", (data: any) => {
    presenceListeners.forEach((l) => {
      try {
        l({
          conversationId: String(data?.conversationId || ""),
          userId: String(data?.userId || ""),
          isOnline: false,
        });
      } catch (err) {
        console.error("Error in presence listener:", err);
      }
    });
  });

  connection.on("MessageRead", (data: any) => {
    presenceListeners.forEach((l) => {
      try {
        l({
          conversationId: String(data?.conversationId || ""),
          userId: String(data?.userId || ""),
          isOnline: true,
        });
      } catch (err) {
        console.error("Error in presence listener:", err);
      }
    });
  });

  connection
    .start()
    .then(() => {
      console.log("Persistent ChatHub connected");
    })
    .catch((error: Error) => {
      const errorMsg = error?.message || "";
      if (
        errorMsg.includes("stopped") ||
        errorMsg.includes("negotiation") ||
        errorMsg.includes("Failed to start")
      ) {
        return;
      }
      console.error("Error connecting to ChatHub:", error);
    });

  activeChatHub = connection;
  return connection;
}

export function removeMessageListener(listener: (msg: any) => void) {
  messageListeners.delete(listener);
}

export type ChatPresenceEvent = {
  conversationId: string;
  userId: string;
  isOnline: boolean;
};

const presenceListeners = new Set<(event: ChatPresenceEvent) => void>();

export function addPresenceListener(listener: (event: ChatPresenceEvent) => void) {
  presenceListeners.add(listener);
}

export function removePresenceListener(listener: (event: ChatPresenceEvent) => void) {
  presenceListeners.delete(listener);
}

// ---------------- CLEAR ----------------
export function clearChatCache() {
  chatState.conversations = [];
  chatState.selectedConversationId = null;
  chatState.messagesByConv = {};
  chatState.conversationsPage = 1;
  chatState.hasNextConversations = false;
  chatState.searchQuery = "";
  chatState.loadedConversations = new Set();
  chatState.isInitialized = false;
  chatState.chatListScrollTop = 0;

  if (activeChatHub) {
    activeChatHub.stop().catch(() => {});
    activeChatHub = null;
    activeChatHubUserId = null;
  }
  messageListeners.clear();
}
