/**
 * usePortalAuth — Authentication hook for the patient portal
 *
 * Manages patient authentication state, login via magic link,
 * and session persistence.
 */
import { useState, useEffect, useCallback, createContext, useContext, type ReactNode } from "react";
import { apiRequest } from "@/lib/queryClient";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

interface PortalPatient {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth: string | null;
}

interface PortalAuthContextType {
  patient: PortalPatient | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  requestAccess: (email: string, dateOfBirth: string) => Promise<{ success: boolean; message: string }>;
  verifyToken: (token: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
}

const PortalAuthContext = createContext<PortalAuthContextType | null>(null);

export function PortalAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  // Check if we have an active session
  const { data: meData, isLoading } = useQuery({
    queryKey: ["/api/portal/auth/me"],
    queryFn: async () => {
      try {
        const res = await fetch("/api/portal/auth/me", { credentials: "include" });
        if (!res.ok) return null;
        return res.json();
      } catch {
        return null;
      }
    },
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const requestAccess = useCallback(async (email: string, dateOfBirth: string) => {
    const res = await apiRequest("POST", "/api/portal/auth/request-access", {
      email,
      dateOfBirth,
    });
    return res.json();
  }, []);

  const verifyToken = useCallback(async (token: string) => {
    try {
      const res = await apiRequest("POST", "/api/portal/auth/verify", { token });
      const data = await res.json();
      if (data.success) {
        queryClient.invalidateQueries({ queryKey: ["/api/portal/auth/me"] });
      }
      return data;
    } catch (error: any) {
      return { success: false, error: error.message || "Verification failed" };
    }
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("POST", "/api/portal/auth/logout");
    } catch {
      // Ignore errors on logout
    }
    queryClient.setQueryData(["/api/portal/auth/me"], null);
    queryClient.invalidateQueries({ queryKey: ["/api/portal"] });
  }, [queryClient]);

  const value: PortalAuthContextType = {
    patient: meData || null,
    isAuthenticated: !!meData,
    isLoading,
    requestAccess,
    verifyToken,
    logout,
  };

  return (
    <PortalAuthContext.Provider value={value}>
      {children}
    </PortalAuthContext.Provider>
  );
}

export function usePortalAuth(): PortalAuthContextType {
  const context = useContext(PortalAuthContext);
  if (!context) {
    throw new Error("usePortalAuth must be used within a PortalAuthProvider");
  }
  return context;
}
