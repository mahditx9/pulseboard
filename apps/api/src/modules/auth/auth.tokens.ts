import { errors, SignJWT, jwtVerify } from "jose";

const ISSUER = "pulseboard-api";
const AUDIENCE = "pulseboard-web";

function signingKey(): Uint8Array {
  const encoded = process.env.JWT_SECRET;
  if (!encoded) {
    throw new Error("JWT_SECRET is missing");
  }

  const key = Buffer.from(encoded, "base64");
  if (key.byteLength !== 32) {
    throw new Error("JWT_SECRET must contain exactly 32 random base64-encoded bytes");
  }
  return key;
}

export async function signAccessToken(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(signingKey());
}

export async function verifyAccessToken(token: string): Promise<string> {
  const { payload } = await jwtVerify(token, signingKey(), {
    algorithms: ["HS256"],
    issuer: ISSUER,
    audience: AUDIENCE,
    requiredClaims: ["exp", "sub"],
  });
  if (!payload.sub) {
    throw new errors.JWTInvalid("Access token has no subject");
  }
  return payload.sub;
}
