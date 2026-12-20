import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Presence } from '../../src/sockets/presence.js';
import { inviteEmail, escapeHtml } from '../../src/lib/email-templates.js';

describe('Presence (who is on which trip and day)', function suite() {
  const ann = { id: 'u1', name: 'Ann' };
  const bob = { id: 'u2', name: 'Bob' };

  it('counts a person once across tabs and keeps them until the last tab leaves', function tabs() {
    const presence = new Presence();
    assert.equal(presence.join('t1', ann, 's1'), true);
    assert.equal(presence.join('t1', ann, 's2'), false, 'second tab: nobody new');
    assert.equal(presence.join('t1', bob, 's3'), true);
    assert.deepEqual(presence.list('t1').map(function id(p) { return p.id; }), ['u1', 'u2']);
    assert.equal(presence.connectionCount(), 3);
    presence.leave('t1', 'u1', 's1');
    assert.equal(presence.list('t1').length, 2, 'Ann still has a tab open');
    presence.leave('t1', 'u1', 's2');
    assert.deepEqual(presence.list('t1').map(function id(p) { return p.id; }), ['u2']);
    presence.leave('t1', 'u2', 's3');
    assert.equal(presence.tripCount(), 0, 'empty trips are forgotten');
  });

  it('tracks which days each person\'s tabs show', function days() {
    const presence = new Presence();
    presence.join('t1', ann, 's1');
    presence.join('t1', ann, 's2');
    assert.equal(presence.focus('t1', 'u1', 's1', 'd2'), true);
    assert.equal(presence.focus('t1', 'u1', 's1', 'd2'), false, 'no change, no broadcast');
    presence.focus('t1', 'u1', 's2', 'd1');
    assert.deepEqual(presence.list('t1')[0].days, ['d1', 'd2']);
    presence.leave('t1', 'u1', 's2');
    assert.deepEqual(presence.list('t1')[0].days, ['d2']);
  });

  it('ignores focus from sockets that never joined', function stranger() {
    const presence = new Presence();
    assert.equal(presence.focus('t1', 'u9', 's9', 'd1'), false);
    assert.equal(presence.leave('t1', 'u9', 's9'), false);
  });
});

describe('invite email', function suite() {
  it('escapes everything users typed and states the role and expiry', function email() {
    const message = inviteEmail({
      inviterName: 'Eve <script>',
      tripTitle: 'Rome & "friends"',
      destination: 'Rome',
      role: 'viewer',
      link: 'https://example.com/invite#token=abc',
      expiresAt: new Date(Date.UTC(2027, 0, 8)),
      now: Date.UTC(2027, 0, 1)
    });
    assert.match(message.subject, /Eve <script> invited you to plan "Rome & "friends""/);
    assert.ok(!message.html.includes('<script>'));
    assert.match(message.html, /Eve &lt;script&gt;/);
    assert.match(message.html, /Rome &amp; &quot;friends&quot;/);
    assert.match(message.text, /as a viewer/);
    assert.match(message.text, /works for 7 days/);
    assert.equal(escapeHtml("'"), '&#39;');
  });
});
