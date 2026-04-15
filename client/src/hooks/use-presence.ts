/**
 * usePresence — React hook for real-time user presence tracking
 *
 * Tracks which users are currently online in the same practice,
 * useful for care coordination to see who's available.
 *
 * Usage:
 *   const { onlineUsers, isUserOnline } = usePresence();
 */
import { useState, useEffect, useCallback } from "react";
import { useWebSocket } from "./use-websocket";

interface OnlineUser {
  userId: number;
  email: string;
  status: "online" | "offline";
  lastSeen: string;
}

interface UsePresenceReturn {
  /** Map of online users by ID */
  onlineUsers: Map<number, OnlineUser>;
  /** Check if a specific user is online */
  isUserOnline: (userId: number) => boolean;
  /** Count of online users */
  onlineCount: number;
}

export function usePresence(): UsePresenceReturn {
  const { subscribe } = useWebSocket();
  const [onlineUsers, setOnlineUsers] = useState<Map<number, OnlineUser>>(new Map());

  useEffect(() => {
    const unsub = subscribe("user_presence", (payload) => {
      setOnlineUsers((prev) => {
        const next = new Map(prev);
        if (payload.status === "online") {
          next.set(payload.userId, {
            userId: payload.userId,
            email: payload.email,
            status: "online",
            lastSeen: new Date().toISOString(),
          });
        } else {
          next.delete(payload.userId);
        }
        return next;
      });
    });

    return unsub;
  }, [subscribe]);

  const isUserOnline = useCallback(
    (userId: number) => onlineUsers.has(userId),
    [onlineUsers]
  );

  return {
    onlineUsers,
    isUserOnline,
    onlineCount: onlineUsers.size,
  };
}
