// Security headers written by hand instead of helmet (not a course tool).
// The API only returns JSON, so its policy forbids everything: if a response
// were ever opened as a page, it could not run scripts or load anything.
// (The React site gets its own, looser policy from render.yaml / Vite.)
const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Swagger UI is a real page served by the API, so it gets a page policy.
export const SWAGGER_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  // Swagger UI's page has inline <style> blocks.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'"
].join('; ');

export default function securityHeaders(req, res, next) {
  res.setHeader('Content-Security-Policy', API_CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  // Cross-origin (not same-origin): the React site on another address must be
  // able to show avatars served by the API.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // HSTS only where HTTPS is guaranteed (Nginx + certbot on EC2). On localhost it would make
  // the browser refuse plain http://localhost for every other project.
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
}
