// Decides what an uploaded image really is from its first bytes ("magic
// bytes"), never from its name or the Content-Type the browser sent: both are
// chosen by the uploader. Only an allow-list is accepted (PNG, JPEG, WebP):
// SVG is refused on purpose, because an SVG can carry script.
// Pure, so it is unit-tested without uploading anything.
const SIGNATURES = [
  { type: 'image/png', ext: 'png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: 'image/jpeg', ext: 'jpg', bytes: [0xff, 0xd8, 0xff] }
];

export const ALLOWED_IMAGE_DESCRIPTION = 'PNG, JPEG or WebP';

function startsWith(buffer, bytes, offset = 0) {
  return buffer.length >= offset + bytes.length && bytes.every(function same(byte, i) { return buffer[offset + i] === byte; });
}

// WebP is a RIFF container: "RIFF" <4 size bytes> "WEBP".
function isWebp(buffer) {
  return startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8);
}

export function detectImageType(buffer) {
  if (!buffer || buffer.length < 12) return null;
  for (const signature of SIGNATURES) {
    if (startsWith(buffer, signature.bytes)) return { type: signature.type, ext: signature.ext };
  }
  if (isWebp(buffer)) return { type: 'image/webp', ext: 'webp' };
  return null;
}
