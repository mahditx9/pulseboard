import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { db } from "../../prisma/db.js";

// An opaque, 256-bit bearer secret. Never store or log the raw token.
// A session's UUID is a lookup hint, not proof of authorization.
const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([A-Za-z0-9_-]{43})$/i;

export type IssuedSession = {
  refreshToken: string;
  refreshExpiresAt: Date;
};

export type RotatedSession = IssuedSession & { userId: string };

function mintToken(sessionId: string): string {
  return `${sessionId}.${randomBytes(32).toString("base64url")}`;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function lookupToken(token: string): { sessionId: string; hash: string } | null {
  const match = TOKEN_PATTERN.exec(token);
  if (!match) return null;
  return { sessionId: match[1]!, hash: hashToken(token) };
}

function hashEquals(stored: string, provided: string): boolean {
  // SHA-256 hashes always have 64 hex characters; invalid DB values fail closed.
  if (!/^[0-9a-f]{64}$/i.test(stored)) return false;
  return timingSafeEqual(Buffer.from(stored, "hex"), Buffer.from(provided, "hex"));
}

export async function createAuthSession(userId: string): Promise<IssuedSession> {
  const sessionId = randomUUID();
  const refreshToken = mintToken(sessionId);
  const refreshExpiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);

  await db.orm.public.AuthSession.create({
    id: sessionId,
    userId,
    tokenHash: hashToken(refreshToken),
    expiresAt: refreshExpiresAt,
  });

  return { refreshToken, refreshExpiresAt };
}

/**
 * Rotate under a PostgreSQL row lock. Two concurrent requests for the same
 * token cannot both succeed. Replaying a spent token revokes this session.
 *
 * NOTE: fail-closed replay detection also revokes a legitimate session when
 * two browser requests refresh concurrently: the frontend must serialize them.
 */
export async function rotateAuthSession(token: string): Promise<RotatedSession | null> {
  const parsed = lookupToken(token);
  if (!parsed) return null;

  return db.transaction(async (tx) => {
    const row = await tx.orm.public.AuthSession
      .whereUnique({ id: parsed.sessionId })
      .forUpdate()
      .first();

    if (!row || row.revokedAt !== null || row.expiresAt.getTime() <= Date.now()) {
      return null;
    }

    if (!hashEquals(row.tokenHash, parsed.hash)) {
      // A token that was previously rotated, or tampered with: fail closed.
      await tx.orm.public.AuthSession
        .where({ id: row.id })
        .update({ revokedAt: new Date() }); // Prisma ORM 8 rc.28: update(), not updateFirst()
      return null;
    }

    const nextToken = mintToken(row.id);
    await tx.orm.public.AuthSession
      .where({ id: row.id })
      .update({ tokenHash: hashToken(nextToken), lastUsedAt: new Date() });

    // Fixed absolute lifetime (30 days from login), not endlessly sliding.
    return {
      userId: row.userId,
      refreshToken: nextToken,
      refreshExpiresAt: row.expiresAt,
    };
  }, { timeout: 5000 });
}

/** Logout works even when the 15-minute JWT has already expired. */
export async function revokeAuthSession(token: string): Promise<void> {
  const parsed = lookupToken(token);
  if (!parsed) return;

  await db.transaction(async (tx) => {
    const row = await tx.orm.public.AuthSession
      .whereUnique({ id: parsed.sessionId })
      .forUpdate()
      .first();

    if (row && row.revokedAt === null && hashEquals(row.tokenHash, parsed.hash)) {
      await tx.orm.public.AuthSession
        .where({ id: row.id })
        .update({ revokedAt: new Date() });
    }
  }, { timeout: 5000 });
}
