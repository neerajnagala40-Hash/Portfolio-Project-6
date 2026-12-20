// The React site's Content Security Policy, in one place: vite preview serves
// it locally, and render.yaml copies the same string for the live site.
// style-src needs 'unsafe-inline': styled-components injects <style> tags at
// runtime (the Project 3 trade-off). Scripts stay 'self' only, which is what
// actually stops injected code from running.
export function buildCsp(apiOrigin = '') {
  const socket = apiOrigin ? ` ${apiOrigin} ${apiOrigin.replace(/^http/, 'ws')}` : '';
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    // blob: for the avatar preview before upload.
    "img-src 'self' data: blob:",
    "font-src 'self'",
    // REST goes through /api on this origin; the socket connects to the API directly.
    `connect-src 'self'${socket}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ');
}
