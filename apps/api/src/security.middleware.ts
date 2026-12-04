import type { NextFunction, Request, Response } from "express";

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isSessionCookie(cookieHeader: string | undefined) {
  return cookieHeader
    ?.split(";")
    .some((cookie) => {
      const name = cookie.slice(0, cookie.indexOf("=")).trim();
      return name === "authjs.session-token" || name === "__Secure-authjs.session-token";
    }) ?? false;
}

function getRefererOrigin(referer: string | undefined) {
  if (!referer) return undefined;
  try {
    return new URL(referer).origin;
  } catch {
    return undefined;
  }
}

export function securityMiddleware(request: Request, response: Response, next: NextFunction) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  const forwardedHttps =
    process.env.TRUST_PROXY === "true" && request.headers["x-forwarded-proto"] === "https";
  if (process.env.NODE_ENV === "production" && (request.secure || forwardedHttps)) {
    response.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  if (unsafeMethods.has(request.method) && isSessionCookie(request.headers.cookie)) {
    const origin = request.headers.origin ?? getRefererOrigin(request.headers.referer);
    const expectedOrigin = new URL(process.env.WEB_ORIGIN ?? "http://localhost:3000").origin;
    if (!origin || origin !== expectedOrigin) {
      response.status(403).json({ statusCode: 403, message: "Invalid request origin" });
      return;
    }
  }
  next();
}
