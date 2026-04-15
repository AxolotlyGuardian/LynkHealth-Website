/**
 * NotificationCenter — Real-time notification bell with dropdown panel
 *
 * Features:
 * - Unread count badge on bell icon
 * - Dropdown panel with notification list
 * - Mark as read / mark all as read
 * - Priority-based visual indicators
 * - Category icons and filtering
 * - Click-to-navigate for actionable notifications
 * - Keyboard accessible (Escape to close, Tab navigation)
 * - ARIA live region for screen reader announcements
 */
import { useState, useRef, useEffect } from "react";
import { Bell, Check, CheckCheck, AlertTriangle, Activity, FileText, Users, Settings, Clock, Wifi, WifiOff } from "lucide-react";
import { useNotifications, type Notification } from "@/hooks/use-notifications";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

// ── Category Icons ───────────────────────────────────────────────────────────

const categoryIcons: Record<string, React.ElementType> = {
  task: Clock,
  patient: Users,
  care_plan: FileText,
  rpm: Activity,
  communication: Bell,
  billing: FileText,
  system: Settings,
  compliance: AlertTriangle,
};

// ── Priority Styles ──────────────────────────────────────────────────────────

const priorityStyles: Record<string, string> = {
  urgent: "border-l-4 border-l-red-500 bg-red-50 dark:bg-red-950/20",
  high: "border-l-4 border-l-orange-500 bg-orange-50 dark:bg-orange-950/20",
  normal: "border-l-4 border-l-blue-500",
  low: "border-l-4 border-l-gray-300",
};

// ── Time Formatting ──────────────────────────────────────────────────────────

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return date.toLocaleDateString();
}

// ── Notification Item ────────────────────────────────────────────────────────

function NotificationItem({
  notification,
  onRead,
  onNavigate,
}: {
  notification: Notification;
  onRead: (id: number) => void;
  onNavigate: (url: string) => void;
}) {
  const CategoryIcon = categoryIcons[notification.category] || Bell;

  return (
    <div
      className={cn(
        "flex items-start gap-3 p-3 transition-colors cursor-pointer hover:bg-muted/50",
        priorityStyles[notification.priority] || "",
        !notification.read && "bg-accent/30"
      )}
      role="listitem"
      aria-label={`${notification.read ? "" : "Unread: "}${notification.title}`}
      tabIndex={0}
      onClick={() => {
        if (!notification.read) onRead(notification.id);
        if (notification.actionUrl) onNavigate(notification.actionUrl);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (!notification.read) onRead(notification.id);
          if (notification.actionUrl) onNavigate(notification.actionUrl);
        }
      }}
    >
      <div className="flex-shrink-0 mt-0.5">
        <CategoryIcon
          className={cn(
            "h-4 w-4",
            notification.priority === "urgent" ? "text-red-500" :
            notification.priority === "high" ? "text-orange-500" :
            "text-muted-foreground"
          )}
          aria-hidden="true"
        />
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn(
          "text-sm leading-tight",
          !notification.read && "font-semibold"
        )}>
          {notification.title}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
          {notification.message}
        </p>
        <p className="text-xs text-muted-foreground/70 mt-1">
          {timeAgo(notification.createdAt)}
        </p>
      </div>
      {!notification.read && (
        <button
          className="flex-shrink-0 p-1 rounded hover:bg-muted"
          onClick={(e) => {
            e.stopPropagation();
            onRead(notification.id);
          }}
          aria-label="Mark as read"
          title="Mark as read"
        >
          <Check className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

export function NotificationCenter() {
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const {
    notifications,
    unreadCount,
    isLoading,
    markAsRead,
    markAllAsRead,
    loadMore,
    hasMore,
    isRealTimeConnected,
  } = useNotifications();

  // Close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        panelRef.current &&
        !panelRef.current.contains(event.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Close on Escape
  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && isOpen) {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen]);

  const handleNavigate = (url: string) => {
    setIsOpen(false);
    window.location.href = url;
  };

  return (
    <div className="relative">
      {/* Screen reader live region for new notifications */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {unreadCount > 0 ? `${unreadCount} unread notifications` : "No unread notifications"}
      </div>

      {/* Bell Button */}
      <button
        ref={buttonRef}
        className="relative p-2 rounded-md hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={isOpen}
        aria-haspopup="true"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <Badge
            variant="destructive"
            className="absolute -top-1 -right-1 h-5 min-w-[20px] flex items-center justify-center text-[10px] px-1 rounded-full"
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </Badge>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div
          ref={panelRef}
          className="absolute right-0 top-full mt-2 w-96 bg-popover border rounded-lg shadow-lg z-50"
          role="dialog"
          aria-label="Notifications"
        >
          {/* Header */}
          <div className="flex items-center justify-between p-3 border-b">
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-sm">Notifications</h3>
              {isRealTimeConnected ? (
                <Wifi className="h-3 w-3 text-green-500" aria-label="Real-time connected" />
              ) : (
                <WifiOff className="h-3 w-3 text-red-500" aria-label="Real-time disconnected" />
              )}
            </div>
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs h-7"
                onClick={markAllAsRead}
              >
                <CheckCheck className="h-3 w-3 mr-1" aria-hidden="true" />
                Mark all read
              </Button>
            )}
          </div>

          {/* Notification List */}
          <ScrollArea className="max-h-96">
            <div role="list" aria-label="Notification list">
              {isLoading && notifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  Loading notifications...
                </div>
              ) : notifications.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  <Bell className="h-8 w-8 mx-auto mb-2 opacity-30" aria-hidden="true" />
                  No notifications yet
                </div>
              ) : (
                <>
                  {notifications.map((notif) => (
                    <NotificationItem
                      key={notif.id}
                      notification={notif}
                      onRead={markAsRead}
                      onNavigate={handleNavigate}
                    />
                  ))}
                  {hasMore && (
                    <div className="p-2 text-center">
                      <Button variant="ghost" size="sm" onClick={loadMore} className="text-xs">
                        Load more
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </ScrollArea>
        </div>
      )}
    </div>
  );
}
