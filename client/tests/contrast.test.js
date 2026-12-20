import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CONTRAST_PAIRS } from '../src/theme/theme.js';
import { contrastRatio } from '../src/lib/contrast.js';

describe('colour contrast (WCAG AA)', function suite() {
  it('computes known ratios', function known() {
    assert.equal(Math.round(contrastRatio('#000000', '#ffffff')), 21);
    assert.equal(contrastRatio('#777777', '#777777'), 1);
  });

  for (const [fg, bg, min, where] of CONTRAST_PAIRS) {
    it(`${where}: ${fg} on ${bg} ≥ ${min}:1`, function pair() {
      const ratio = contrastRatio(fg, bg);
      assert.ok(ratio >= min, `${ratio.toFixed(2)}:1`);
    });
  }
});
