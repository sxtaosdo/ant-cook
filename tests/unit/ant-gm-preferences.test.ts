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

function state(preferences: GmPreferences): [boolean, boolean, boolean, boolean] {
  return [preferences.isolated, preferences.levelInfoVisible, preferences.autoEnabled, preferences.weekendPreview];
}

test('all four GM switches start off and each update survives a reload without replacing the other choices', () => {
  const { values, preferences } = fixture();
  const first = preferences();
  assert.deepEqual(state(first), [false, false, false, false]);
  assert.equal(values.size, 0);
  first.update({ isolated: true });
  preferences().update({ levelInfoVisible: true });
  preferences().update({ autoEnabled: true });
  preferences().update({ weekendPreview: true });
  assert.deepEqual(state(preferences()), [true, true, true, true]);
  preferences().update({ autoEnabled: false });
  assert.deepEqual(state(preferences()), [true, true, false, true]);
  assert.deepEqual([...values.entries()], [[GM_PREFERENCES_KEY, '{"isolated":true,"levelInfoVisible":true,"autoEnabled":false,"weekendPreview":true}']]);
});

test('old preferences preserve both existing fields, and missing, invalid or unreadable fields stay off', () => {
  const { values, failures, preferences } = fixture();
  for (const data of ['{', 'null', '{"isolated":"true","levelInfoVisible":1,"autoEnabled":"true","weekendPreview":1}', '[]']) {
    values.set(GM_PREFERENCES_KEY, data);
    assert.deepEqual(state(preferences()), [false, false, false, false]);
    assert.equal(values.get(GM_PREFERENCES_KEY), data, 'read does not overwrite invalid storage');
  }
  const legacy = '{"isolated":true,"levelInfoVisible":true}';
  values.set(GM_PREFERENCES_KEY, legacy);
  assert.deepEqual(state(preferences()), [true, true, false, false]);
  assert.equal(values.get(GM_PREFERENCES_KEY), legacy);
  failures.read = true;
  assert.deepEqual(state(preferences()), [false, false, false, false]);
});

test('a rejected preference save leaves the visible selection and durable record unchanged', () => {
  const { preferences, failures } = fixture();
  const p = preferences();
  p.update({ isolated: true, autoEnabled: true }); failures.write = true;
  assert.throws(() => p.update({ isolated: false, levelInfoVisible: true, autoEnabled: false, weekendPreview: true }), /设置未能保存/);
  assert.deepEqual(state(p), [true, false, true, false]);
  assert.deepEqual(state(preferences()), [true, false, true, false]);
});
