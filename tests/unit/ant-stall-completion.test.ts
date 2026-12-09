import assert from 'node:assert/strict';
import test from 'node:test';
import { successReceiptRoute } from '../../assets/Colony/popups/resultPopupNav';
import { PlayerProgress, PROGRESS_CALENDAR_START, PROGRESS_SAVE_KEY } from '../../assets/Colony/scripts/application/playerProgress';
import { readConstruction, readReceiptItem } from '../../assets/Colony/scripts/presentation/constructionPresentation';
import { leaderboardTestConfig, socialTestConfig } from '../ant/support/leaderboardTestConfig';

function setup() {
  const memory = new Map<string, string>();
  const save = { read: (key: string) => memory.get(key) ?? null, write: (key: string, value: string) => { memory.set(key, value); } };
  const clock = { now: () => PROGRESS_CALENDAR_START };
  let progress = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig);
  return { get progress() { return progress; }, restart() { progress = new PlayerProgress(save, clock, leaderboardTestConfig, socialTestConfig); }, memory };
}

function win(progress: PlayerProgress, level: number, legacy = false) {
  const round = progress.startRound(level, 'main', legacy);
  const reward = progress.settleRound(round.id, 'SUCCESS', 1);
  return readReceiptItem(progress.snapshot(), level, reward.firstClear, false, undefined, legacy, reward.collectedReplacement);
}

function checkFirstCompletion(): void {
  const f = setup();
  for (let level = 1; level <= 60; level++) {
    const themeIndex = Math.floor((level - 1) / 12);
    const receipt = win(f.progress, level)!;
    if (level % 12 !== 0) {
      assert.notEqual(receipt.milestone, 'complete');
      assert.equal(successReceiptRoute({ hasNextLevel: true, collection: receipt }), 'next');
      assert.equal(readConstruction(f.progress.snapshot(), themeIndex).completed, false);
      continue;
    }
    assert.equal(receipt.milestone, 'complete');
    assert.equal(successReceiptRoute({ hasNextLevel: level < 60, themeBoundary: true, collection: receipt }), 'stall');
    assert.equal(receipt.collected, receipt.total);
    f.restart();
    assert.equal(readConstruction(f.progress.snapshot(), themeIndex).completed, true);
    const replay = win(f.progress, level);
    assert.equal(replay?.milestone, undefined);
    assert.equal(successReceiptRoute({ hasNextLevel: level < 60, themeBoundary: true, collection: replay }), level < 60 ? 'next' : 'stall');
    assert.equal(readReceiptItem(f.progress.snapshot(), level, true, true), undefined);
  }
}

test('each of the five shelves celebrates only the settlement that actually completes it', checkFirstCompletion);

function checkReplacementCompletion(): void {
  const f = setup();
  for (let level = 1; level <= 11; level++) win(f.progress, level);
  const archive = f.progress.snapshot();
  delete archive.legacyCollectionLevels;
  delete archive.replacementCollectionLevels;
  f.memory.set(PROGRESS_SAVE_KEY, JSON.stringify(archive));
  f.restart();
  const boundary = win(f.progress, 12);
  assert.equal(boundary?.milestone, undefined, 'last level is not enough if current items are still missing');
  assert.equal(successReceiptRoute({ hasNextLevel: true, themeBoundary: true, collection: boundary }), 'next');
  assert.equal(readConstruction(f.progress.snapshot(), 0).completed, false);
  for (const level of [7, 8, 9]) assert.equal(win(f.progress, level)?.milestone, undefined);
  assert.equal(win(f.progress, 10, true)?.milestone, undefined, 'historical replay does not earn a current item');
  const replacement = win(f.progress, 10);
  assert.equal(replacement?.milestone, 'complete');
  assert.equal(successReceiptRoute({ hasNextLevel: true, collection: replacement }), 'next', 'optional stall only after an in-theme replacement');
  assert.equal(win(f.progress, 10)?.milestone, undefined, 'same replacement cannot be earned twice');
}

test('an archive finishes once when the last missing replacement arrives', checkReplacementCompletion);

function checkReceiptDestinations(): void {
  const f = setup();
  let receipt;
  for (let level = 1; level <= 6; level++) {
    receipt = win(f.progress, level);
    if (level === 2) assert.equal(receipt?.milestone, 'open');
    if (level === 6) assert.equal(receipt?.milestone, 'light');
    assert.equal(successReceiptRoute({ hasNextLevel: true, collection: receipt }), 'next');
  }
  assert.equal(successReceiptRoute({ hasNextLevel: false, daily: true }), 'replay');
  assert.equal(successReceiptRoute({ hasNextLevel: false, themeBoundary: true }), 'stall');
}

test('open and light receipts continue within a theme; Daily retries and the campaign end has no next level', checkReceiptDestinations);
