export type AuthUser = { id: string; email: string; name: string };
export type AuthResponse = {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: AuthUser;
};
export type LoginInput = { email: string; password: string };
export type RegisterInput = LoginInput & { name: string };

export class AuthApiError extends Error {
  constructor(public readonly status: number, public readonly code: string) {
    super(code);
    this.name = "AuthApiError";
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const code =
      body && typeof body === "object" && "error" in body &&
      typeof body.error === "string" ? body.error : "REQUEST_FAILED";
    throw new AuthApiError(response.status, code);
  }
  return (await response.json()) as T;
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  return parseResponse<T>(await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  }));
}

export function loginRequest(input: LoginInput): Promise<AuthResponse> {
  return postJson<AuthResponse>("/api/auth/login", input);
}

export function registerRequest(input: RegisterInput): Promise<{ user: AuthUser }> {
  return postJson<{ user: AuthUser }>("/api/auth/register", input);
}

async function refreshRequest(): Promise<AuthResponse | null> {
  const request = async (): Promise<AuthResponse | null> => {
    const response = await fetch("/api/auth/refresh", {
      method: "POST", credentials: "same-origin", cache: "no-store",
    });
    if (response.status === 401) return null;
    return parseResponse<AuthResponse>(response);
  };

  // Serializes refresh across tabs where the Web Locks API is supported.
  // The token is read from the cookie at request time, after the lock is acquired.
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request("pulseboard-auth-refresh", request);
  }
  return request();
}

let refreshInFlight: Promise<AuthResponse | null> | null = null;
export function refreshSession(): Promise<AuthResponse | null> {
  if (!refreshInFlight) {
    const running = refreshRequest();
    refreshInFlight = running;
    void running.finally(() => {
      if (refreshInFlight === running) refreshInFlight = null;
    }).catch(() => {});
  }
  return refreshInFlight;
}

export async function logoutRequest(): Promise<void> {
  // Avoid racing a pending cookie rotation in this browser tab.
  if (refreshInFlight) await refreshInFlight.catch(() => null);
  const response = await fetch("/api/auth/logout", {
    method: "POST", credentials: "same-origin", cache: "no-store",
  });
  if (!response.ok) await parseResponse<unknown>(response);
}

export async function authorizedRequest(
  path: string, token: string, init?: RequestInit,
): Promise<Response> {
  if (!path.startsWith("/api/") || path.startsWith("//")) {
    throw new Error("Only same-origin /api/ paths are allowed");
  }
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(path, { ...init, headers, credentials: "same-origin", cache: "no-store" });
}
