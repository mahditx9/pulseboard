import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import argon2 from "argon2";
import { jwtVerify } from "jose";

import { app } from "../src/app.js";
import { db } from "../src/prisma/db.js";

const createdEmails = new Set<string>();
const password = "AnExampleStrongPassword#2026";

const uniqueEmail = () => `pulseboard-test-${randomUUID()}@example.com`;

async function createUser() {
  const email = uniqueEmail();
  createdEmails.add(email);
  const response = await request(app)
    .post("/api/auth/register")
    .send({ name: "Test User", email, password });
  expect(response.status).toBe(201);
  return { email, response };
}

describe("Auth API (PostgreSQL integration)", () => {
  beforeAll(async () => {
    await db.connect();
  });

afterAll(async () => {
  try {
    for (const email of createdEmails) {
      await db.orm.public.User
        .where({ email })
        .delete();
    }
  } finally {
    await db.close();
  }
});
  it("registers a user without returning passwordHash", async () => {
    const { email, response } = await createUser();
    expect(response.body.user).toEqual({
      id: expect.any(String),
      email,
      name: "Test User",
    });
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");

    const stored = await db.orm.public.User.whereUnique({ email }).first();
    expect(stored).not.toBeNull();
    expect(stored!.passwordHash).not.toBe(password);
    expect(await argon2.verify(stored!.passwordHash, password)).toBe(true);
  });

  it("returns 409 when the same email is registered twice", async () => {
    const { email } = await createUser();
    const response = await request(app)
      .post("/api/auth/register")
      .send({ name: "Another User", email, password });
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "EMAIL_ALREADY_EXISTS" });
  });

  it("returns 400 for invalid registration input", async () => {
    const response = await request(app)
      .post("/api/auth/register")
      .send({ name: "A", email: "invalid", password: "123" });
    expect(response.status).toBe(400);
    expect(response.body.error).toBe("VALIDATION_ERROR");
  });

  it("logs in with correct credentials and returns a signed access token", async () => {
    const { email } = await createUser();
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email, password });
    expect(response.status).toBe(200);
    expect(response.body.tokenType).toBe("Bearer");
    expect(response.body.accessToken).toEqual(expect.any(String));
    expect(response.body.user.email).toBe(email);

    const secret = Buffer.from(process.env.JWT_SECRET!, "base64");
    const verified = await jwtVerify(response.body.accessToken, secret, {
      algorithms: ["HS256"],
      issuer: "pulseboard-api",
      audience: "pulseboard-web",
    });
    expect(verified.payload.sub).toBe(response.body.user.id);
  });

  it("returns the same generic 401 for unknown email and wrong password", async () => {
    const { email } = await createUser();
    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email, password: "DefinitelyWrongPassword" });
    const unknown = await request(app)
      .post("/api/auth/login")
      .send({ email: uniqueEmail(), password });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual({ error: "INVALID_CREDENTIALS" });
    expect(unknown.body).toEqual(wrong.body);
  });
});
