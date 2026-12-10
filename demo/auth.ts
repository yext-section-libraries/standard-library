import { createPublicKey, verify, type KeyObject } from "node:crypto";
import type { IncomingMessage } from "node:http";

const keyUrl = "https://www.gstatic.com/iap/verify/public_key-jwk";

/** Verify the signed CiDev identity before using it to authorize a job. */
export function createDemoIdentity(): (
  request: IncomingMessage
) => Promise<string | undefined> {
  if (process.env.DEMO_MODE === "local") {
    return async (): Promise<string> => "local-demo";
  }
  const audience = process.env.DEMO_IAP_AUDIENCE;
  const allowedEmails = new Set(
    process.env.DEMO_ALLOWED_EMAILS?.split(",")
      .map((email): string => email.trim().toLowerCase())
      .filter(Boolean)
  );
  let keys = new Map<string, KeyObject>();
  let expires = 0;
  let refresh: Promise<void> | undefined;
  return async (request): Promise<string | undefined> => {
    const token = request.headers["x-goog-iap-jwt-assertion"];
    if (!audience || typeof token !== "string" || token.length > 8192) {
      return;
    }
    const parts = token.split(".");
    if (
      parts.length !== 3 ||
      parts.some((part): boolean => !/^[\w-]+$/.test(part))
    ) {
      return;
    }
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    try {
      const { alg, kid } = JSON.parse(
        Buffer.from(encodedHeader, "base64url").toString()
      );
      const { aud, iss, exp, iat, email, sub } = JSON.parse(
        Buffer.from(encodedPayload, "base64url").toString()
      );
      const now = Date.now() / 1000;
      if (
        alg !== "ES256" ||
        typeof kid !== "string" ||
        aud !== audience ||
        iss !== "https://cloud.google.com/iap" ||
        !Number.isInteger(exp) ||
        !Number.isInteger(iat) ||
        exp <= now - 30 ||
        iat > now + 30 ||
        exp < iat ||
        exp - iat > 660 ||
        typeof sub !== "string" ||
        !sub ||
        typeof email !== "string" ||
        !email.toLowerCase().endsWith("@yext.com") ||
        (allowedEmails.size && !allowedEmails.has(email.toLowerCase()))
      ) {
        return;
      }
      if (Date.now() >= expires) {
        refresh ??= (async (): Promise<void> => {
          const response = await fetch(keyUrl, {
            signal: AbortSignal.timeout(5000),
            redirect: "error",
          });
          if (!response.ok) {
            throw new Error(`IAP key lookup returned ${response.status}.`);
          }
          const body = (await response.json()) as {
            keys: (JsonWebKey & { kid: string })[];
          };
          keys = new Map(
            body.keys
              .filter((key): boolean => key.kty === "EC" && key.crv === "P-256")
              .map((key): [string, KeyObject] => [
                key.kid,
                createPublicKey({ key, format: "jwk" }),
              ])
          );
          expires = Date.now() + 60_000;
        })().finally((): void => {
          refresh = undefined;
        });
        await refresh;
      }
      const key = keys.get(kid);
      if (
        key &&
        verify(
          "sha256",
          Buffer.from(`${encodedHeader}.${encodedPayload}`),
          { key, dsaEncoding: "ieee-p1363" },
          Buffer.from(encodedSignature, "base64url")
        )
      ) {
        return sub;
      }
    } catch {
      return;
    }
  };
}
