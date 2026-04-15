/**
 * useWebSocket — React hook for real-time WebSocket connectivity
 *
 * Provides:
 * - Automatic connection with exponential backoff reconnection
 * - Authentication via existing session cookie
 * - Event subscription with type-safe handlers
 * - Connection status tracking
 * - Heartbeat keep-alive
 *
 * Usage:
 *   const { isConnected, subscribe, sendMessage } = useWebSocket();
 *
 *   useEffect(() => {
 *     const unsub = subscribe("notification", (payload) => {
 *       console.log("New notification:", payload);
 *     });
 *     return unsub;
 *   }, [subscribe]);
 */
import { useEffect, useRef, useCallback, useState } from "react";

// ── Types ────────────────────────────────────────────────────────────────────

export type WSEventType =
  | "connected"
  | "heartbeat"
  | "error"
  | "patient_updated"
  | "patient_status_changed"
  | "care_plan_updated"
  | "task_assigned"
  | "task_completed"
  | "followup_due"
  | "rpm_alert"
  | "comm_risk_alert"
  | "threshold_breach"
  | "notification"
  | "notification_read"
  | "notification_count"
  | "transcription_complete"
  | "soap_note_ready"
  | "user_presence"
  | "chart_locked"
  | "chart_unlocked";

export interface WSEvent {
  type: WSEventType;
  payload: Record<string, any>;
  timestamp: string;
}

type EventHandler = (payload: Record<string, any>) => void;

interface UseWebSocketReturn {
  /** Whether the WebSocket is currently connected */
  isConnected: boolean;
  /** Connection state: connecting, connected, disconnected, error */
  connectionState: "connecting" | "connected" | "disconnected" | "error";
  /** Subscribe to a specific event type. Returns an unsubscribe function. */
  subscribe: (eventType: WSEventType, handler: EventHandler) => () => void;
  /** Send a message to the server */
  sendMessage: (type: string, data?: Record<string, any>) => void;
  /** Number of reconnection attempts */
  reconnectCount: number;
}

// ── Configuration ────────────────────────────────────────────────────────────

const WS_CONFIG = {
  /** Initial reconnection delay in ms */
  RECONNECT_BASE_DELAY: 1000,
  /** Maximum reconnection delay in ms */
  RECONNECT_MAX_DELAY: 30000,
  /** Maximum number of reconnection attempts before giving up */
  MAX_RECONNECT_ATTEMPTS: 20,
  /** Heartbeat interval in ms */
  HEARTBEAT_INTERVAL: 25000,
  /** Connection timeout in ms */
  CONNECTION_TIMEOUT: 10000,
};

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useWebSocket(): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const handlersRef = useRef<Map<WSEventType, Set<EventHandler>>>(new Map());
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reconnectCountRef = useRef(0);
  const mountedRef = useRef(true);

  const [isConnected, setIsConnected] = useState(false);
  const [connectionState, setConnectionState] = useState<UseWebSocketReturn["connectionState"]>("disconnected");
  const [reconnectCount, setReconnectCount] = useState(0);

  // Build the WebSocket URL from the current page location
  const getWsUrl = useCallback(() => {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}/ws`;
  }, []);

  // Dispatch an event to all registered handlers
  const dispatchEvent = useCallback((event: WSEvent) => {
    const handlers = handlersRef.current.get(event.type);
    if (handlers) {
      handlers.forEach((handler) => {
        try {
          handler(event.payload);
        } catch (error) {
          console.error(`[WS] Handler error for ${event.type}:`, error);
        }
      });
    }
  }, []);

  // Start heartbeat
  const startHeartbeat = useCallback(() => {
    if (heartbeatIntervalRef.current) clearInterval(heartbeatIntervalRef.current);
    heartbeatIntervalRef.current = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "heartbeat" }));
      }
    }, WS_CONFIG.HEARTBEAT_INTERVAL);
  }, []);

  // Stop heartbeat
  const stopHeartbeat = useCallback(() => {
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
  }, []);

  // Connect to WebSocket
  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    // Clean up any existing connection
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onclose = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      if (wsRef.current.readyState !== WebSocket.CLOSED) {
        wsRef.current.close();
      }
    }

    setConnectionState("connecting");

    try {
      const ws = new WebSocket(getWsUrl());
      wsRef.current = ws;

      // Connection timeout
      const connectionTimeout = setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          ws.close();
        }
      }, WS_CONFIG.CONNECTION_TIMEOUT);

      ws.onopen = () => {
        clearTimeout(connectionTimeout);
        if (!mountedRef.current) return;
        console.log("[WS] Connected");
        setIsConnected(true);
        setConnectionState("connected");
        reconnectCountRef.current = 0;
        setReconnectCount(0);
        startHeartbeat();
      };

      ws.onmessage = (event) => {
        try {
          const data: WSEvent = JSON.parse(event.data);
          dispatchEvent(data);
        } catch (error) {
          console.error("[WS] Failed to parse message:", error);
        }
      };

      ws.onclose = (event) => {
        clearTimeout(connectionTimeout);
        if (!mountedRef.current) return;
        console.log(`[WS] Disconnected (code: ${event.code}, reason: ${event.reason})`);
        setIsConnected(false);
        setConnectionState("disconnected");
        stopHeartbeat();

        // Don't reconnect if closed intentionally (4001 = auth failure)
        if (event.code === 4001) {
          console.warn("[WS] Authentication failed, not reconnecting");
          setConnectionState("error");
          return;
        }

        // Exponential backoff reconnection
        if (reconnectCountRef.current < WS_CONFIG.MAX_RECONNECT_ATTEMPTS) {
          const delay = Math.min(
            WS_CONFIG.RECONNECT_BASE_DELAY * Math.pow(2, reconnectCountRef.current),
            WS_CONFIG.RECONNECT_MAX_DELAY
          );
          reconnectCountRef.current++;
          setReconnectCount(reconnectCountRef.current);
          console.log(`[WS] Reconnecting in ${delay}ms (attempt ${reconnectCountRef.current})`);
          reconnectTimeoutRef.current = setTimeout(connect, delay);
        } else {
          console.error("[WS] Max reconnection attempts reached");
          setConnectionState("error");
        }
      };

      ws.onerror = () => {
        // onclose will fire after onerror, so we handle reconnection there
        if (!mountedRef.current) return;
        console.error("[WS] Connection error");
      };
    } catch (error) {
      console.error("[WS] Failed to create WebSocket:", error);
      setConnectionState("error");
    }
  }, [getWsUrl, dispatchEvent, startHeartbeat, stopHeartbeat]);

  // Subscribe to an event type
  const subscribe = useCallback((eventType: WSEventType, handler: EventHandler): (() => void) => {
    if (!handlersRef.current.has(eventType)) {
      handlersRef.current.set(eventType, new Set());
    }
    handlersRef.current.get(eventType)!.add(handler);

    // Return unsubscribe function
    return () => {
      const handlers = handlersRef.current.get(eventType);
      if (handlers) {
        handlers.delete(handler);
        if (handlers.size === 0) {
          handlersRef.current.delete(eventType);
        }
      }
    };
  }, []);

  // Send a message to the server
  const sendMessage = useCallback((type: string, data?: Record<string, any>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, ...data }));
    } else {
      console.warn("[WS] Cannot send message, not connected");
    }
  }, []);

  // Connect on mount, disconnect on unmount
  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      stopHeartbeat();
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (wsRef.current) {
        wsRef.current.onclose = null; // Prevent reconnection on unmount
        wsRef.current.close();
      }
    };
  }, [connect, stopHeartbeat]);

  // Reconnect when the page becomes visible again (tab switch)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !isConnected) {
        reconnectCountRef.current = 0;
        connect();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [connect, isConnected]);

  return {
    isConnected,
    connectionState,
    subscribe,
    sendMessage,
    reconnectCount,
  };
}
