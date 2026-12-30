"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AuthApiError, authorizedRequest, loginRequest, logoutRequest,
  refreshSession, registerRequest,
  type AuthResponse, type AuthUser, type LoginInput, type RegisterInput,
} from "@/lib/auth-api";

type AuthState =
  | { status: "loading" | "anonymous" | "error"; user: null; accessToken: null }
  | { status: "authenticated"; user: AuthUser; accessToken: string };

type AuthContextValue = {
  state: AuthState;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => Promise<void>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function authenticated(data: AuthResponse): AuthState {
  return { status: "authenticated", user: data.user, accessToken: data.accessToken };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading", user: null, accessToken: null });

  const bootstrap = useCallback(async () => {
    try {
      const refreshed = await refreshSession();
      setState(refreshed ? authenticated(refreshed) : { status: "anonymous", user: null, accessToken: null });
    } catch {
      // A server/network error must NOT silently sign the user out.
      setState({ status: "error", user: null, accessToken: null });
    }
  }, []);

  useEffect(() => {
    let active = true;

    void refreshSession().then(
      (refreshed) => {
        if (!active) return;
        setState(refreshed
          ? authenticated(refreshed)
          : { status: "anonymous", user: null, accessToken: null });
      },
      () => {
        if (active) setState({ status: "error", user: null, accessToken: null });
      },
    );

    return () => { active = false; };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    setState(authenticated(await loginRequest(input)));
  }, []);
  const register = useCallback(async (input: RegisterInput) => {
    await registerRequest(input); // Backend registration does not create a session.
  }, []);
  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      // Never keep a usable access token in this tab after Logout is clicked.
      setState({ status: "anonymous", user: null, accessToken: null });
    }
  }, []);

  const apiFetch = useCallback(async (path: string, init?: RequestInit): Promise<Response> => {
    let token = state.accessToken;
    if (!token) {
      const refreshed = await refreshSession();
      if (!refreshed) {
        setState({ status: "anonymous", user: null, accessToken: null });
        throw new AuthApiError(401, "UNAUTHORIZED");
      }
      token = refreshed.accessToken;
      setState(authenticated(refreshed));
    }
    let response = await authorizedRequest(path, token, init);
    if (response.status !== 401) return response;

    const refreshed = await refreshSession();
    if (!refreshed) {
      setState({ status: "anonymous", user: null, accessToken: null });
      throw new AuthApiError(401, "SESSION_EXPIRED");
    }
    setState(authenticated(refreshed));
    response = await authorizedRequest(path, refreshed.accessToken, init);
    if (response.status === 401) {
      setState({ status: "anonymous", user: null, accessToken: null });
      throw new AuthApiError(401, "UNAUTHORIZED");
    }
    return response;
  }, [state.accessToken]);

  const value = useMemo<AuthContextValue>(() => ({ state, login, register, logout, retry: bootstrap, apiFetch }),
    [state, login, register, logout, bootstrap, apiFetch]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used within AuthProvider");
  return value;
}
