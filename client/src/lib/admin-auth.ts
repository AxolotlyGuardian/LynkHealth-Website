/**
 * Admin Authentication Client (HIPAA-compliant)
 *
 * Auth tokens are stored exclusively in server-set httpOnly cookies.
 * Only non-sensitive display info (name, role) is stored in localStorage.
 * Email and auth tokens are never persisted client-side.
 */

const USER_KEY = "lynk_admin_user";

export interface AdminUserInfo {
  id: number;
  email?: string;
  name: string;
  role: string;
  assignedPracticeIds?: number[];
  permissions?: string[];
  activePracticeId?: number | null;
}

/** Token is held in the server-set httpOnly cookie; never stored client-side. */
export function getAdminToken(): null {
  return null;
}

export function getAdminUser(): AdminUserInfo | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setAdminAuth(_token: string, user: AdminUserInfo) {
  // Only store non-sensitive display info. Auth token lives in the server-set
  // httpOnly cookie (admin_session) and must not be stored client-side.
  const { email: _omit, ...displayInfo } = user;
  localStorage.setItem(USER_KEY, JSON.stringify(displayInfo));
}

export function updateAdminUser(updates: Partial<AdminUserInfo>) {
  const current = getAdminUser();
  if (current) {
    localStorage.setItem(USER_KEY, JSON.stringify({ ...current, ...updates }));
  }
}

export function hasPermission(permission: string): boolean {
  const user = getAdminUser();
  if (!user) return false;
  if (user.role === "super_admin") return true;
  return user.permissions?.includes(permission) ?? false;
}

export function isSuperAdmin(): boolean {
  return getAdminUser()?.role === "super_admin";
}

export function isAdmin(): boolean {
  const role = getAdminUser()?.role;
  return role === "super_admin" || role === "admin";
}

export function clearAdminAuth() {
  localStorage.removeItem(USER_KEY);
  // Purge any legacy token keys that may have been set before this refactor
  localStorage.removeItem("lynk_admin_token");
  // Expire legacy client-side cookie if present
  document.cookie = "admin_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC";
}

export async function adminFetch(url: string, options: RequestInit = {}) {
  const token = getAdminToken();
  const res = await fetch(url, {
    ...options,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (res.status === 401) {
    clearAdminAuth();
    window.location.href = "/admin/login";
    throw new Error("Unauthorized");
  }
  return res;
}
