import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveResultPopupAction } from '../../assets/Colony/popups/resultPopupNav';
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
      assert.equal(readConstruction(f.progress.snapshot(), themeIndex).completed, false);
      continue;
    }
    assert.equal(receipt.milestone, 'complete');
    assert.equal(receipt.collected, receipt.total);
    f.restart();
    assert.equal(readConstruction(f.progress.snapshot(), themeIndex).completed, true);
    assert.equal(win(f.progress, level)?.milestone, undefined);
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
  assert.equal(win(f.progress, 12)?.milestone, undefined, 'last level is not enough if current items are still missing');
  assert.equal(readConstruction(f.progress.snapshot(), 0).completed, false);
  for (const level of [7, 8, 9]) assert.equal(win(f.progress, level)?.milestone, undefined);
  assert.equal(win(f.progress, 10, true)?.milestone, undefined, 'historical replay does not earn a current item');
  assert.equal(win(f.progress, 10)?.milestone, 'complete');
  assert.equal(win(f.progress, 10)?.milestone, undefined, 'same replacement cannot be earned twice');
}

test('an archive finishes once when the last missing replacement arrives', checkReplacementCompletion);

function checkFinalReceiptNavigation(): void {
  assert.equal(resolveResultPopupAction('success', 'primary', false, false, true), 'continue');
  assert.equal(resolveResultPopupAction('success', 'home', false, false, true), 'home');
  assert.equal(resolveResultPopupAction('success', 'primary', false, false), 'home');
  assert.equal(resolveResultPopupAction('success', 'primary', false, true), 'continue');
}

test('final first-completion receipt has distinct stall and home actions without changing replay or daily routes', checkFinalReceiptNavigation);
