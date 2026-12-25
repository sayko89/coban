// Runs the real server with real terminals, in a temporary copy so your own data/ is not touched.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const WebSocket = require('ws');

const ROOT = path.resolve(__dirname, '..');
const PORT = 4870;
const BASE = `http://127.0.0.1:${PORT}`;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'coban-server-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let server;

function startServer() {
  const proc = spawn(process.execPath, ['server.js'], { cwd: DIR, env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1' } });
  proc.out = '';
  proc.stdout.on('data', d => { proc.out += d; });
  proc.stderr.on('data', d => { proc.out += d; });
  return proc;
}

async function api(method, url, body, headers = {}) {
  const res = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

async function until(name, check, what, ms = 25000) {
  const end = Date.now() + ms;
  for (;;) {
    const { data } = await api('GET', `/api/sessions/${name}/read?lines=40`);
    if (check(data)) return data;
    if (Date.now() > end) assert.fail(`${name}: ${what}\n${data.lines?.join('\n')}`);
    await sleep(200);
  }
}

const ready = name => until(name, s => s.lines?.some(l => l.trim() === '❯'), 'demo agent did not start');
const blocked = name => until(name, s => s.state === 'blocked', 'did not ask for approval');

test.before(async () => {
  for (const f of ['bin', 'plugins', 'public', 'agents.js', 'demo-agent.js', 'errors.js', 'git.js', 'history.js',
    'notifier.js', 'plugins.js', 'rules.js', 'server.js', 'status.js']) {
    fs.cpSync(path.join(ROOT, f), path.join(DIR, f), { recursive: true });
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(DIR, 'node_modules'), 'junction');
  fs.writeFileSync(path.join(DIR, 'config.json'), JSON.stringify({ approval: { port: PORT + 1, host: '127.0.0.1' } }));
  server = startServer();
  for (let i = 0; i < 50; i++) {
    if (await fetch(BASE + '/api/info').then(r => r.ok, () => false)) return;
    await sleep(100);
  }
  assert.fail(server.out);
});

test.after(() => server.kill());

test('closing a tab that is still printing does not crash the server', async () => {
  const loop = `node -e "setInterval(()=>console.log('x'.repeat(5000)),1)"`;
  assert.equal((await api('POST', '/api/sessions', { name: 'noisy', command: loop })).status, 201);
  await until('noisy', s => s.lines.some(l => l.startsWith('xxxx')), 'no output');
  await api('DELETE', '/api/sessions/noisy');
  await sleep(500);
  assert.equal(server.exitCode, null, server.out);
  assert.equal((await api('GET', '/api/sessions')).status, 200);
});

test('approve, reject and auto-approve work; a risky command is never auto-approved', async () => {
  await api('POST', '/api/sessions', { name: 'demo', command: 'demo-agent' });
  await ready('demo');
  const task = () => api('POST', '/api/sessions/demo/send', { text: 'task' });

  await task();
  assert.equal((await blocked('demo')).risk, null);
  assert.equal((await api('POST', '/api/sessions/demo/send', { text: 'oops' })).status, 409);
  await api('POST', '/api/sessions/demo/answer', { answer: 'yes' });
  await until('demo', s => s.state === 'done', 'did not finish');

  await api('POST', '/api/rules', { pattern: 'python jobs/backfill_events.py' });
  await api('POST', '/api/rules', { pattern: 'rm -rf' });
  await task();
  await until('demo', s => s.state === 'done' && s.lines.join('\n').includes('backfill_events.py --from'), 'rule was not applied');

  await task();
  assert.ok((await blocked('demo')).risk.ids.includes('rmrf'));
  await sleep(2500);
  assert.equal((await blocked('demo')).autoRule, null);
  await api('POST', '/api/sessions/demo/answer', { answer: 'no' });
  await until('demo', s => s.state !== 'blocked', 'reject was not sent');

  const { today } = (await api('GET', '/api/stats')).data;
  assert.deepEqual([today.requested, today.auto, today.risky, today.rejected], [3, 1, 1, 1]);
});

test('the coban command works inside a Çoban terminal', async () => {
  await api('POST', '/api/sessions', { name: 'shell', command: 'coban list' });
  await until('shell', s => s.lines.some(l => l.startsWith('NAME') && l.includes('WORKSPACE')), 'coban command not found');
});

test('other websites cannot reach the panel', async () => {
  const evil = { Origin: 'http://evil.example' };
  assert.equal((await api('POST', '/api/sessions/shell/restart', undefined, evil)).status, 403);
  assert.equal((await api('GET', '/api/sessions', undefined, { Origin: BASE })).status, 200);

  const { data } = await api('GET', '/api/sessions/shell/read');
  const open = origin => new Promise(resolve => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws?id=${data.id}`, { origin });
    ws.on('open', () => { ws.close(); resolve(true); });
    ws.on('error', () => resolve(false));
  });
  assert.equal(await open('http://evil.example'), false);
  assert.equal(await open(BASE), true);
});

test('a second server on the same port explains the problem', async () => {
  const second = startServer();
  await new Promise(r => second.on('exit', r));
  assert.equal(second.exitCode, 1);
  assert.match(second.out, /already in use/);
});

test('tabs and screens come back after a restart', async () => {
  if (process.platform === 'win32') return; // Windows has no SIGTERM, so the server cannot save on exit
  const exited = new Promise(r => server.on('exit', r));
  server.kill('SIGTERM');
  await exited;
  server = startServer();
  for (let i = 0; i < 50 && !(await fetch(BASE + '/api/info').then(r => r.ok, () => false)); i++) await sleep(100);
  const names = (await api('GET', '/api/sessions')).data.map(s => s.name);
  assert.deepEqual(names, ['demo', 'shell']);
});
