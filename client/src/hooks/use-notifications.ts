/**
 * useNotifications — React hook for real-time notification management
 *
 * Integrates with the WebSocket hook to provide:
 * - Real-time notification delivery
 * - Unread count badge
 * - Mark as read / mark all as read
 * - Notification history with pagination
 * - Toast notifications for urgent alerts
 *
 * Usage:
 *   const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
 */
import { useState, useEffect, useCallback } from "react";
import { useWebSocket, type WSEventType } from "./use-websocket";
import { useToast } from "./use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

// ── Types ────────────────────────────────────────────────────────────────────

export interface Notification {
  id: number;
  userId: number;
  title: string;
  message: string;
  category: string;
  priority: string;
  actionUrl: string | null;
  resourceType: string | null;
  resourceId: string | null;
  metadata: Record<string, any> | null;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

interface UseNotificationsReturn {
  /** List of notifications */
  notifications: Notification[];
  /** Unread notification count */
  unreadCount: number;
  /** Whether notifications are loading */
  isLoading: boolean;
  /** Mark a specific notification as read */
  markAsRead: (notificationId: number) => void;
  /** Mark all notifications as read */
  markAllAsRead: () => void;
  /** Load more notifications (pagination) */
  loadMore: () => void;
  /** Whether there are more notifications to load */
  hasMore: boolean;
  /** Whether the WebSocket is connected */
  isRealTimeConnected: boolean;
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useNotifications(): UseNotificationsReturn {
  const { subscribe, isConnected } = useWebSocket();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const LIMIT = 20;

  // Fetch unread count
  const { data: countData } = useQuery({
    queryKey: ["/api/admin/notifications/unread-count"],
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/admin/notifications/unread-count");
      return res.json();
    },
    refetchInterval: 60_000, // Fallback polling every 60s
  });

  // Fetch notification list
  const { data: notifData, isLoading } = useQuery({
    queryKey: ["/api/admin/notifications", offset],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/admin/notifications?limit=${LIMIT}&offset=${offset}`);
      return res.json();
    },
  });

  // Mark as read mutation
  const markAsReadMutation = useMutation({
    mutationFn: async (notificationId: number) => {
      await apiRequest("PATCH", `/api/admin/notifications/${notificationId}/read`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications/unread-count"] });
    },
  });

  // Mark all as read mutation
  const markAllAsReadMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/admin/notifications/mark-all-read");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications/unread-count"] });
    },
  });

  // Subscribe to real-time notification events
  useEffect(() => {
    const unsubNotification = subscribe("notification", (payload) => {
      // Invalidate queries to refresh the list
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications/unread-count"] });

      // Show toast for high-priority notifications
      if (payload.priority === "urgent" || payload.priority === "high") {
        toast({
          title: payload.title,
          description: payload.message,
          variant: payload.priority === "urgent" ? "destructive" : "default",
        });
      }
    });

    const unsubCount = subscribe("notification_count", (payload) => {
      queryClient.setQueryData(["/api/admin/notifications/unread-count"], {
        unreadCount: payload.unreadCount,
      });
    });

    // Subscribe to care alerts for toast notifications
    const unsubRpmAlert = subscribe("rpm_alert", (payload) => {
      toast({
        title: "RPM Alert",
        description: payload.message || payload.title,
        variant: "destructive",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications"] });
    });

    const unsubTaskAssigned = subscribe("task_assigned", (payload) => {
      toast({
        title: "New Task Assigned",
        description: payload.title,
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/notifications"] });
    });

    const unsubTranscription = subscribe("transcription_complete", (payload) => {
      toast({
        title: "Transcription Complete",
        description: `Call #${payload.callId} transcription is ready`,
      });
    });

    const unsubSoap = subscribe("soap_note_ready", (payload) => {
      toast({
        title: "SOAP Note Ready",
        description: `AI-generated SOAP note for call #${payload.callId} is ready`,
      });
    });

    return () => {
      unsubNotification();
      unsubCount();
      unsubRpmAlert();
      unsubTaskAssigned();
      unsubTranscription();
      unsubSoap();
    };
  }, [subscribe, queryClient, toast]);

  const loadMore = useCallback(() => {
    if (hasMore) {
      setOffset((prev) => prev + LIMIT);
    }
  }, [hasMore]);

  // Update hasMore based on response
  useEffect(() => {
    if (notifData) {
      setHasMore(offset + LIMIT < notifData.total);
    }
  }, [notifData, offset]);

  return {
    notifications: notifData?.notifications || [],
    unreadCount: countData?.unreadCount || 0,
    isLoading,
    markAsRead: (id: number) => markAsReadMutation.mutate(id),
    markAllAsRead: () => markAllAsReadMutation.mutate(),
    loadMore,
    hasMore,
    isRealTimeConnected: isConnected,
  };
}
