// Server-only config. Import this from server route handlers exclusively, so
// that none of it ends up in the client bundle (CI greps the bundle for it).

export const serverRuntimeConfig = {
  clientId: process.env.CLIENT_ID ?? "frontend",
  clientSecret:
    process.env.CLIENT_SECRET ?? "511536EF-F270-4058-80CA-1C89C192F69A",
  // HMAC key for the auth transaction + session cookies. Dev default is
  // intentionally well-known; override COOKIE_SECRET in any deployed env.
  cookieSecret:
    process.env.COOKIE_SECRET ?? "dev-cookie-secret-change-me-in-prod",
}
