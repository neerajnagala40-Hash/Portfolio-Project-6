// Shrink a chosen picture to a 256 × 256 JPEG in the browser with the
// built-in canvas, centre-cropped to a square. Phone photos are often
// 3–8 MB; the server accepts 1 MB, and an avatar never needs more than
// 256 px. No image library (owner rule): the browser already decodes images.
export const AVATAR_SIZE = 256;

// Pure part (tested): the square to cut from a width × height picture.
export function centreSquare(width, height) {
  const side = Math.min(width, height);
  return { sx: Math.floor((width - side) / 2), sy: Math.floor((height - side) / 2), side };
}

export async function resizeAvatar(file, size = AVATAR_SIZE) {
  const bitmap = await createImageBitmap(file);
  try {
    const { sx, sy, side } = centreSquare(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    canvas.getContext('2d').drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
    return await new Promise(function encode(resolve, reject) {
      canvas.toBlob(function done(blob) { return blob ? resolve(blob) : reject(new Error('This picture could not be read')); }, 'image/jpeg', 0.85);
    });
  } finally {
    bitmap.close();
  }
}
