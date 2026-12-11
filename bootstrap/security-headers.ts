/** Also in public/_headers for static files; keep the two in step. */
export const HSTS = "max-age=31536000";

/** Cloudflare Web Analytics, injected by the edge (automatic setup), not by the app. */
export const ANALYTICS_BEACON = "https://static.cloudflareinsights.com/beacon.min.js";

/**
 * Headers for every response the Worker generates, including errors and rejections. Static
 * files are served without the Worker; public/_headers covers those.
 * See docs/decisions/0009-security-headers.md.
 */
export function withSecurityHeaders(request: Request, response: Response): Response {
  // A WebSocket upgrade must be returned as the object the runtime created.
  if (response.status === 101) {
    return response;
  }

  let url = new URL(request.url);
  let secure = url.protocol === "https:";
  // A URL host may contain ";" or "'", which would add directives to the policy.
  let socket = /^[a-z0-9.\-\[\]:]+$/.test(url.host)
    ? ` ${secure ? "wss" : "ws"}://${url.host}`
    : "";
  let headers = new Headers(response.headers);
  headers.set(
    "Content-Security-Policy",
    [
      "default-src 'none'",
      // Cloudflare Web Analytics: the edge injects this beacon into HTML pages, and it reports
      // to /cdn-cgi/rum on this host, which connect-src 'self' already covers.
      `script-src 'self' ${ANALYTICS_BEACON}`,
      // Remix's css() writes <style> elements with no nonce. Style attributes stay blocked.
      "style-src 'self' 'unsafe-inline'",
      "style-src-attr 'none'",
      "font-src 'self'",
      "img-src 'self'",
      "manifest-src 'self'",
      // The explicit socket origin is for browsers whose 'self' does not cover ws/wss.
      `connect-src 'self'${socket}`,
      "form-action 'self'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
      ...(secure ? ["upgrade-insecure-requests"] : []),
    ].join("; "),
  );
  headers.set("X-Content-Type-Options", "nosniff");
  // Not no-referrer: that makes browsers send `Origin: null` on native form posts, which the
  // cross-origin protection rejects when there is no Sec-Fetch-Site header.
  headers.set("Referrer-Policy", "same-origin");
  headers.set("X-Frame-Options", "DENY");
  // HTTPS only: browsers ignore it over HTTP, and local development stays on HTTP. One year,
  // this host only: no includeSubDomains and no preload list, the parts that are hard to undo.
  if (secure) {
    headers.set("Strict-Transport-Security", HSTS);
  }
  // Only the home page may be indexed. Listing what is allowed, not what is private, means an
  // oddly encoded board path cannot slip through.
  if (url.pathname !== "/") {
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
