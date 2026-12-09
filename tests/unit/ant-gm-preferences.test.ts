import assert from 'node:assert/strict';
import test from 'node:test';
import { GM_PREFERENCES_KEY, GmPreferences } from '../../assets/Colony/scripts/application/userSettings';

function fixture() {
  const values = new Map<string, string>();
  const failures = { read: false, write: false };
  const storage = {
    getItem: (key: string) => {
      if (failures.read) throw new Error('storage unavailable');
      return values.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (failures.write) throw new Error('storage unavailable');
      values.set(key, value);
    },
  };
  return { values, failures, preferences: () => new GmPreferences(storage) };
}

function state(preferences: GmPreferences): [boolean, boolean] {
  return [preferences.isolated, preferences.levelInfoVisible];
}

test('GM checkboxes start unchecked and save each explicit choice without replacing the other', () => {
  const { values, preferences } = fixture();
  const first = preferences();
  assert.deepEqual(state(first), [false, false]);
  assert.equal(values.size, 0);
  first.update({ isolated: true });
  const second = preferences();
  assert.deepEqual(state(second), [true, false]);
  second.update({ levelInfoVisible: true });
  const third = preferences();
  assert.deepEqual(state(third), [true, true]);
  third.update({ isolated: false });
  const fourth = preferences();
  assert.deepEqual(state(fourth), [false, true]);
  fourth.update({ levelInfoVisible: false });
  assert.deepEqual(state(preferences()), [false, false]);
  assert.deepEqual([...values.entries()], [[GM_PREFERENCES_KEY, '{"isolated":false,"levelInfoVisible":false}']]);
});

test('missing, invalid or unreadable preferences never check either box by accident', () => {
  const { values, failures, preferences } = fixture();
  for (const data of ['{', 'null', '{"isolated":"true","levelInfoVisible":1}', '[]']) {
    values.set(GM_PREFERENCES_KEY, data);
    assert.deepEqual(state(preferences()), [false, false]);
    assert.equal(values.get(GM_PREFERENCES_KEY), data, 'read does not overwrite invalid storage');
  }
  values.set(GM_PREFERENCES_KEY, '{"levelInfoVisible":true}');
  assert.deepEqual(state(preferences()), [false, true]);
  failures.read = true;
  assert.deepEqual(state(preferences()), [false, false]);
});

test('a rejected preference save leaves the visible selection and durable record unchanged', () => {
  const { preferences, failures } = fixture();
  const p = preferences();
  p.update({ isolated: true }); failures.write = true;
  assert.throws(() => p.update({ isolated: false, levelInfoVisible: true }), /设置未能保存/);
  assert.deepEqual(state(p), [true, false]);
  assert.deepEqual(state(preferences()), [true, false]);
});
