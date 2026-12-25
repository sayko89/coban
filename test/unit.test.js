// Unit tests: risk patterns, prompt detection, rules, git status parsing, history, translations.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createScreen, logicalLines, detect, findRisk } = require('../status');
const { createRules } = require('../rules');
const { createHistory } = require('../history');
const { parse } = require('../git');
const { STRINGS } = require('../public/i18n');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'coban-test-'));
const riskIds = cmd => findRisk([cmd])?.ids ?? [];

async function sessionWith(text, cols = 120) {
  const screen = createScreen(cols, 32);
  await new Promise(done => screen.write(text, done));
  return { screen, state: 'working', lastOutputAt: Date.now() - 5000, lastInputAt: 0 };
}

test('risky commands are recognized in their common spellings', () => {
  for (const cmd of ['rm -rf build/', 'rm -fr build/', 'rm -r -f build/', 'rm --recursive --force build/']) {
    assert.ok(riskIds(cmd).includes('rmrf'), cmd);
  }
  for (const cmd of ['Remove-Item build -Recurse', 'rm -Recurse -Force build']) {
    assert.ok(riskIds(cmd).includes('deleteFolders'), cmd);
  }
  for (const cmd of ['git push --force', 'git push -f origin main', 'git push origin +main']) {
    assert.ok(riskIds(cmd).includes('forcePush'), cmd);
  }
});

test('everyday commands are not marked as risky', () => {
  for (const cmd of ['npm test', 'git push origin feat-form', 'git push', 'rm notes.txt', 'npm run deploy -- --env staging']) {
    assert.deepEqual(riskIds(cmd), [], cmd);
  }
});

test('a risky command split by a narrow terminal is still caught', async () => {
  const s = await sessionWith('git push origin main --force\r\nProceed? (y/n) ', 24);
  assert.ok(logicalLines(s.screen).includes('git push origin main --force'));
  const r = detect(s);
  assert.equal(r.state, 'blocked');
  assert.deepEqual(r.risk.ids, ['forcePush']);
});

test('approval prompts are detected with the right keys', async () => {
  const yn = detect(await sessionWith('Proceed? (y/n) '));
  assert.deepEqual([yn.state, yn.answers], ['blocked', { yes: 'y\r', no: 'n\r' }]);
  const claude = detect(await sessionWith('Do you want to proceed?\r\n❯ 1. Yes\r\n  2. No'));
  assert.deepEqual([claude.state, claude.answers], ['blocked', { yes: '\r', no: '\x1b' }]);
  assert.equal(detect(await sessionWith('✓ Task complete.\r\n\r\n❯ ')).state, 'done');
});

test('"contains" rules match whole words only', () => {
  const rules = createRules(tmp());
  rules.add({ pattern: 'ls' });
  assert.equal(rules.match(['  npm install false-tools', 'Proceed? (y/n)']), null);
  assert.ok(rules.match(['  ls src/', 'Proceed? (y/n)']));
  rules.add({ pattern: 'npm run deploy' });
  assert.ok(rules.match(['  npm run deploy -- --env staging', 'Proceed? (y/n)']));
});

test('git branch names with dots are read in full', () => {
  assert.deepEqual(parse('## release/1.0...origin/release/1.0 [ahead 1, behind 2]\n M a.js\n'),
    { branch: 'release/1.0', dirty: true, ahead: 1, behind: 2 });
  assert.equal(parse('## main\n').branch, 'main');
  assert.equal(parse('## No commits yet on main\n').branch, 'main');
  assert.equal(parse('## HEAD (no branch)\n').branch, 'detached HEAD');
});

test('one broken line does not erase the history', () => {
  const dir = tmp();
  const line = JSON.stringify({ time: Date.now(), type: 'done', agent: 'a' });
  fs.writeFileSync(path.join(dir, 'history.jsonl'), `${line}\n{"time":12\n${line}\n`);
  assert.equal(createHistory(dir).recent().length, 2);
});

test('every language has every key', () => {
  const keys = Object.keys(STRINGS.en).sort();
  for (const [lang, strings] of Object.entries(STRINGS)) assert.deepEqual(Object.keys(strings).sort(), keys, lang);
});
