import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { SignJWT } from "jose";
import { app } from "../src/app.js";
import { db } from "../src/prisma/db.js";
import { signAccessToken } from "../src/modules/auth/auth.tokens.js";

const email = `auth-me-${randomUUID()}@example.com`;
const password = "StrongTestPassword#2026";
let userId = "";
let accessToken = "";

describe("GET /api/auth/me (PostgreSQL integration)", () => {
  beforeAll(async () => {
    await db.connect();
    const registered = await request(app)
      .post("/api/auth/register")
      .send({ name: "Profile Test", email, password });
    expect(registered.status).toBe(201);
    userId = registered.body.user.id;

    const loggedIn = await request(app)
      .post("/api/auth/login")
      .send({ email, password });
    expect(loggedIn.status).toBe(200);
    accessToken = loggedIn.body.accessToken;
  });

  afterAll(async () => {
    try {
      if (userId) {
        // rc.28 deletion syntax; do not use deleteFirst() here.
        await db.orm.public.User.where({ email }).delete();
      }
    } finally {
      await db.close();
    }
  });

  it("returns 401 when Authorization is missing", async () => {
    const response = await request(app).get("/api/auth/me");
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "UNAUTHORIZED" });
  });

  it("returns 401 for a wrong scheme", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Basic ${accessToken}`);
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "UNAUTHORIZED" });
  });

  it("returns 401 for a malformed token", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", "Bearer not-a-jwt");
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "INVALID_ACCESS_TOKEN" });
  });

  it("returns 401 for an expired, correctly signed token", async () => {
    const secret = Buffer.from(process.env.JWT_SECRET!, "base64");
    const now = Math.floor(Date.now() / 1000);
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(userId)
      .setIssuer("pulseboard-api")
      .setAudience("pulseboard-web")
      .setIssuedAt(now - 3600)
      .setExpirationTime(now - 60)
      .sign(secret);

    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${expired}`);
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "INVALID_ACCESS_TOKEN" });
  });

  it("returns 401 for a token whose user does not exist", async () => {
    const token = await signAccessToken(randomUUID());
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: "INVALID_ACCESS_TOKEN" });
  });

  it("returns the current user without passwordHash", async () => {
    const response = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: { id: userId, email, name: "Profile Test" },
    });
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
  });
});
