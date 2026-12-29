import argon2 from "argon2";
import type { LoginInput, RegisterInput } from "./auth.schema.js";
import type { UserRepository } from "./auth.repository.js";
import { signAccessToken } from "./auth.tokens.js";
import { createAuthSession, revokeAuthSession, rotateAuthSession } from "./auth.sessions.js";

export class AuthError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
  ) {
    super(code);
    this.name = "AuthError";
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "sqlState" in error &&
    error.sqlState === "23505"
  );
}

export class AuthService {
  constructor(private readonly users: UserRepository) {}

  async register(input: RegisterInput) {
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new AuthError(409, "EMAIL_ALREADY_EXISTS");
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 19 * 1024,
      timeCost: 2,
      parallelism: 1,
    });

    try {
      return await this.users.create({
        email: input.email,
        name: input.name,
        passwordHash,
      });
    } catch (error) {
      // A concurrent registration can win between the lookup and INSERT.
      if (isUniqueViolation(error)) {
        throw new AuthError(409, "EMAIL_ALREADY_EXISTS");
      }
      throw error;
    }
  }

  async getCurrentUser(userId: string) {
    const user = await this.users.findPublicById(userId);
    if (!user) {
      throw new AuthError(401, "INVALID_ACCESS_TOKEN");
    }
    return user;
  }

  async login(input: LoginInput) {
    const user = await this.users.findByEmail(input.email);
    const isValid = user
      ? await argon2.verify(user.passwordHash, input.password)
      : false;

    if (!user || !isValid) {
      throw new AuthError(401, "INVALID_CREDENTIALS");
    }

    const accessToken = await signAccessToken(user.id);
    const session = await createAuthSession(user.id);

    return {
      ...session,
      accessToken,
      tokenType: "Bearer" as const,
      expiresIn: 900,
      user: { id: user.id, email: user.email, name: user.name },
    };
  }

  async refresh(refreshToken: string) {
    const session = await rotateAuthSession(refreshToken);
    if (!session) throw new AuthError(401, "INVALID_REFRESH_TOKEN");

    const user = await this.users.findPublicById(session.userId);
    if (!user) {
      await revokeAuthSession(session.refreshToken);
      throw new AuthError(401, "INVALID_REFRESH_TOKEN");
    }

    const accessToken = await signAccessToken(user.id);
    return {
      accessToken,
      tokenType: "Bearer" as const,
      expiresIn: 900,
      user,
      ...session,
    };
  }

  async logout(refreshToken: string | null) {
    if (refreshToken) await revokeAuthSession(refreshToken);
  }
}