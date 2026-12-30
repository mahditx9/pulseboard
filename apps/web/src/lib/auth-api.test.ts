import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthApiError, authorizedRequest, loginRequest, refreshSession, registerRequest } from "./auth-api";

const payload = {
  accessToken: "signed-access-token", tokenType: "Bearer" as const, expiresIn: 900,
  user: { id: "user-1", name: "Test User", email: "test@example.com" },
};

function mockResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

afterEach(() => vi.unstubAllGlobals());

describe("browser auth API", () => {
  it("logs in on the same origin, without reading cookies in JS", async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse(payload));
    vi.stubGlobal("fetch", fetchMock);
    const result = await loginRequest({ email: "test@example.com", password: "long-password" });
    expect(result.accessToken).toBe(payload.accessToken);
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/login", expect.objectContaining({
      method: "POST", credentials: "same-origin", cache: "no-store",
    }));
  });

  it("registers without pretending an access token was issued", async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({ user: payload.user }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const result = await registerRequest({ name: "Test User", email: "test@example.com", password: "long-password" });
    expect(result.user.id).toBe("user-1");
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/register", expect.anything());
  });

  it("treats a 401 refresh as anonymous", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse({ error: "INVALID_REFRESH_TOKEN" }, 401)));
    await expect(refreshSession()).resolves.toBeNull();
  });

  it("deduplicates parallel refresh requests", async () => {
    let finish!: (value: Response) => void;
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; }));
    vi.stubGlobal("fetch", fetchMock);
    const a = refreshSession();
    const b = refreshSession();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    finish(mockResponse(payload));
    expect(await a).toEqual(payload);
    expect(await b).toEqual(payload);
  });

  it("does not mislabel server errors as invalid credentials", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(mockResponse({ error: "INTERNAL_SERVER_ERROR" }, 500)));
    await expect(loginRequest({ email: "test@example.com", password: "password" }))
      .rejects.toMatchObject({ status: 500, code: "INTERNAL_SERVER_ERROR" } satisfies Partial<AuthApiError>);
  });

  it("sends access tokens only to same-origin API endpoints", async () => {
    const fetchMock = vi.fn().mockResolvedValue(mockResponse({ user: payload.user }));
    vi.stubGlobal("fetch", fetchMock);
    await authorizedRequest("/api/auth/me", "secret-access");
    const [, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(options.headers).get("Authorization")).toBe("Bearer secret-access");
    await expect(authorizedRequest("https://other.example/", "secret-access"))
      .rejects.toThrow("Only same-origin");
  });
});
