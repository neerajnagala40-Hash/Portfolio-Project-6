import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, ACTIONS, can, permissionsFor, buildRoleMap, checkRoleChange } from '../../src/lib/permissions.js';

describe('trip permissions', function suite() {
  it('gives owners everything, editors the itinerary and expenses, viewers only reading', function table() {
    assert.deepEqual(permissionsFor('owner'), ACTIONS);
    assert.ok(can('editor', 'itinerary.edit') && can('editor', 'expenses.edit') && can('editor', 'trip.update'));
    for (const action of ['trip.delete', 'members.manage', 'invites.manage', 'share.manage']) assert.equal(can('editor', action), false, action);
    assert.deepEqual(permissionsFor('viewer'), ['trip.view', 'expenses.view']);
  });

  it('refuses unknown roles and actions', function unknown() {
    assert.equal(can('admin', 'trip.view'), false);
    assert.equal(can('owner', 'trip.explode'), false);
    assert.equal(can(undefined, 'trip.view'), false);
    assert.deepEqual(ROLES, ['owner', 'editor', 'viewer']);
  });

  it('builds a role map from plain or populated members', function map() {
    const roles = buildRoleMap([{ user: 'a', role: 'owner' }, { user: { _id: 'b' }, role: 'viewer' }]);
    assert.equal(roles.get('a'), 'owner');
    assert.equal(roles.get('b'), 'viewer');
  });

  it('never lets the last owner be demoted', function lastOwner() {
    const one = buildRoleMap([{ user: 'a', role: 'owner' }, { user: 'b', role: 'editor' }]);
    assert.equal(checkRoleChange(one, 'a', 'editor'), 'LAST_OWNER');
    assert.equal(checkRoleChange(one, 'b', 'viewer'), null);
    assert.equal(checkRoleChange(one, 'z', 'viewer'), 'NOT_A_MEMBER');
    const two = buildRoleMap([{ user: 'a', role: 'owner' }, { user: 'b', role: 'owner' }]);
    assert.equal(checkRoleChange(two, 'a', 'viewer'), null);
  });
});
