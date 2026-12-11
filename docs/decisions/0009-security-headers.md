# Security headers and indexing (#24, #9)

## Decision

`server.ts` wraps every response the Worker generates (`bootstrap/security-headers.ts`),
including 404s, rejections and the 500 fallback. The WebSocket upgrade is returned untouched.
Static files are served without the Worker and get `nosniff` and the referrer policy from
`public/_headers`.

- `default-src 'none'`, then only what the app loads, all from its own origin.
- `script-src 'self'`: no inline scripts and no `eval`. The hydration data is a JSON block,
  which is never executed.
  The one outside file is Cloudflare Web Analytics' `beacon.min.js`, named by its full URL.
  Cloudflare injects it at the edge (automatic setup); without it the policy blocked every
  visit from being counted. It reports to `/cdn-cgi/rum` on this host, so `connect-src 'self'`
  covers it.
- `style-src` keeps `'unsafe-inline'`: Remix `css()` renders `<style>` elements and offers no
  nonce. Rewriting the streamed HTML to add one was rejected as fragile for a small gain,
  because user text is always escaped. `style-src-attr 'none'` blocks `style=` attributes.
- `connect-src` names the socket origin as well as `'self'`, for older Safari.
- `frame-ancestors 'none'` with `X-Frame-Options: DENY`.
- `Referrer-Policy: same-origin`. #9 asks for `no-referrer` on board pages. `same-origin`
  also sends nothing to other sites, so board addresses do not leak, while `no-referrer`
  makes browsers send `Origin: null` on native form posts. Browsers without
  `Sec-Fetch-Site` would then be refused by `cop()` on every form.
  (<https://fetch.spec.whatwg.org/#append-a-request-origin-header>)
- `X-Robots-Tag: noindex, nofollow` on every Worker response except `/`, plus the matching
  `meta` element. `robots.txt` does not block these paths, so crawlers can see the `noindex`.

## CSRF

State-changing requests rely on Remix `cop()` (`Sec-Fetch-Site`, then `Origin`) and the
`SameSite=Lax` session cookie; the live socket additionally requires an exact `Origin`.
There are no synchroniser tokens: every mutation is a same-origin POST, and `cop()` needs no
per-form state, so native forms keep working. A request with neither header is allowed;
browsers send at least one on cross-site posts, and other clients do not carry a victim's
cookies.

## HSTS

- `Strict-Transport-Security: max-age=31536000` on HTTPS responses and static files (#24).
  It covers this host only: `includeSubDomains` and preloading are left out, because they
  are the parts that are hard to undo.
