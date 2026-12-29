import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { db } from "../src/prisma/db.js";

const email = `auth-session-${randomUUID()}@example.com`;
const password = "StrongSessionPassword#2026";

// Return only the name=value pair, suitable for Cookie request headers.
function cookieFrom(response: { headers: Record<string, unknown> }): string {
  const raw = response.headers["set-cookie"];
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (typeof first !== "string") throw new Error("refresh cookie missing");
  const value = first.split(";", 1)[0];
  if (!value) throw new Error("refresh cookie empty");
  return value;
}

async function login() {
  const response = await request(app)
    .post("/api/auth/login")
    .send({ email, password });
  expect(response.status).toBe(200);
  expect(response.body.accessToken).toEqual(expect.any(String));
  expect(JSON.stringify(response.body)).not.toContain("refreshToken");
  const cookie = cookieFrom(response);
  expect(response.headers["set-cookie"]).toBeDefined();
  return cookie;
}

describe("Refresh Token Rotation (PostgreSQL integration)", () => {
  beforeAll(async () => {
    await db.connect();
    const response = await request(app)
      .post("/api/auth/register")
      .send({ name: "Session Test", email, password });
    expect(response.status).toBe(201);
  });

  afterAll(async () => {
    try {
      await db.orm.public.User.where({ email }).delete(); // Prisma 8 rc.28
    } finally {
      await db.close();
    }
  });

  it("rejects refresh without a cookie", async () => {
    const response = await request(app).post("/api/auth/refresh");
    expect(response.status).toBe(401);
  });

  it("rotates refresh token and rejects reuse of the spent token", async () => {
    const original = await login();
    const first = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", original);
    expect(first.status).toBe(200);
    const rotated = cookieFrom(first);
    expect(rotated).not.toBe(original);

    const replay = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", original);
    expect(replay.status).toBe(401);

    // A replay of the old token revokes the whole session, including new token.
    const afterReplay = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", rotated);
    expect(afterReplay.status).toBe(401);
  });

  it("logout revokes the session and is idempotent", async () => {
    const cookie = await login();
    const logout = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", cookie);
    expect(logout.status).toBe(204);

    const refresh = await request(app)
      .post("/api/auth/refresh")
      .set("Cookie", cookie);
    expect(refresh.status).toBe(401);

    const again = await request(app).post("/api/auth/logout");
    expect(again.status).toBe(204);
  });

  it("blocks cross-origin cookie actions", async () => {
    const cookie = await login();
    const response = await request(app)
      .post("/api/auth/refresh")
      .set("Origin", "https://evil.example")
      .set("Cookie", cookie);
    expect(response.status).toBe(403);
  });
});
