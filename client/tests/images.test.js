// The Gulp image step: optimised copies exist, are smaller, and kept what
// matters (viewBox for scaling, <title> for the accessible name).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const sourceDir = new URL('../assets/img/', import.meta.url);
const outputDir = new URL('../public/img/', import.meta.url);

describe('optimised images (npm run images)', function suite() {
  const sources = fs.readdirSync(sourceDir).filter(function image(name) { return /\.(svg|jpe?g|png)$/.test(name); });

  it('has an optimised copy of every source, smaller than the original', function copies() {
    assert.ok(sources.length > 0);
    for (const name of sources) {
      const output = new URL(name, outputDir);
      assert.ok(fs.existsSync(output), `${name} not optimised: run npm run images`);
      assert.ok(fs.statSync(output).size < fs.statSync(new URL(name, sourceDir)).size, `${name} is not smaller`);
    }
  });

  it('keeps the viewBox and the title of SVGs, and drops comments', function svg() {
    for (const name of sources.filter(function isSvg(n) { return path.extname(n) === '.svg'; })) {
      const text = fs.readFileSync(new URL(name, outputDir), 'utf8');
      assert.match(text, /viewBox="0 0 \d+ \d+"/);
      assert.match(text, /<title[^>]*>[^<]+<\/title>/);
      assert.equal(text.includes('<!--'), false);
    }
  });
});
