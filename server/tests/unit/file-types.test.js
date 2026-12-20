import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { detectImageType } from '../../src/lib/file-types.js';

function bytes(head, length = 32) {
  const buffer = Buffer.alloc(length);
  Buffer.from(head).copy(buffer);
  return buffer;
}

describe('detectImageType', function suite() {
  it('recognises PNG, JPEG and WebP from their first bytes', function known() {
    assert.equal(detectImageType(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).type, 'image/png');
    assert.equal(detectImageType(bytes([0xff, 0xd8, 0xff, 0xe0])).type, 'image/jpeg');
    const webp = bytes([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP')]);
    assert.deepEqual(detectImageType(webp), { type: 'image/webp', ext: 'webp' });
  });

  it('refuses SVG, GIF, text, a RIFF that is not WebP, and tiny files', function refused() {
    assert.equal(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')), null);
    assert.equal(detectImageType(bytes([...Buffer.from('GIF89a')])), null);
    assert.equal(detectImageType(bytes([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WAVE')])), null);
    assert.equal(detectImageType(Buffer.from([0x89, 0x50])), null);
    assert.equal(detectImageType(Buffer.alloc(0)), null);
  });
});
