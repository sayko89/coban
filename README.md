<p align="center">
  <img src="assets/banner.svg" alt="Çoban: a persistent terminal server and attention queue for coding agents" width="100%">
</p>

<p align="center">
  <b>A persistent terminal server and attention queue for coding agents.</b><br>
  <i>Close the browser, keep the agents running, and answer only when one of them asks.</i>
</p>

<p align="center">
  <a href="https://youtu.be/N3-6S55cris"><img alt="Demo video on YouTube" src="https://img.shields.io/badge/demo-YouTube-986e6b?style=flat-square&labelColor=0b0e12"></a>
  <img alt="Node.js 22" src="https://img.shields.io/badge/node-22%20LTS-71877c?style=flat-square&labelColor=0b0e12">
  <a href="test/"><img alt="Tests: 14 passing" src="https://img.shields.io/badge/tests-14%20passing-71877c?style=flat-square&labelColor=0b0e12"></a>
  <img alt="Panel languages: English, Turkish, German, Spanish" src="https://img.shields.io/badge/panel-EN%20%C2%B7%20TR%20%C2%B7%20DE%20%C2%B7%20ES-9a896b?style=flat-square&labelColor=0b0e12">
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/badge/licence-MIT-77818e?style=flat-square&labelColor=0b0e12"></a>
</p>

<p align="center">
  <a href="#run-it"><b>Run it</b></a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="#the-coban-command-line-tool">Command line</a> &nbsp;·&nbsp;
  <a href="#writing-a-plugin">Plugins</a> &nbsp;·&nbsp;
  <a href="#known-limitations">Limitations</a>
</p>

![Herd view with three agents: one waits for approval, one is working, one asks to run a risky command](docs/herd.png)

Course assignment · Samsun University, Software Engineering · October 2026

## What it is

When you run Claude Code, Codex or OpenCode in several projects at once, the hard part is knowing which one is
working, which one finished and which one has been waiting for a "yes" for ten minutes.

Çoban keeps the terminals in its own server instead of the browser. It reads each agent's screen to work out its
state and calls you only when an agent needs an answer. You can close the browser tab; the agents keep going, and the
screen is where you left it when you come back.

The assignment was to take a recent product and build our own version of it. I picked [Herdr](https://herdr.dev)
(YC Fall 2026), which lives in the terminal, moved the idea to the browser and added the approval features below.

## Run it

You need [Node.js 22 LTS](https://nodejs.org).

```bash
git clone https://github.com/sayko89/coban.git
cd coban
npm install
npm start
```

Open `http://localhost:4800`. On Windows the terminals open in PowerShell, on macOS and Linux in your own shell.

### Try it without a subscription

The bundled demo agent behaves like a real one and never runs the commands it asks about.

1. Click **Open demo agent**, type a task and press Enter.
2. It shows as **working**, then asks a question and the approval bar appears.
3. Close the browser tab and open it again: the screen is still there.
4. Give it a third task. This time it asks for `rm -rf` with a force push, so approving takes two clicks.
5. On the **Auto-approve** page add a rule for `npm run deploy` and give it another task: that one is approved on its
   own. A rule for `rm -rf` is never applied.

## Screenshots

| Risky command in the terminal | History |
| --- | --- |
| ![Red approval bar above a terminal asking for rm -rf and a force push](docs/terminal.png) | ![Approval counts, waiting time per agent and an event timeline](docs/history.png) |
| **Auto-approve rules** | **Plugins** |
| ![List of auto-approve rules](docs/rules.png) | ![The four bundled plugins](docs/plugins.png) |

## What it does

| | |
| --- | --- |
| Terminals that stay | Agents run in the server. After a restart the tabs and last screens come back, and Claude Code, Codex and OpenCode continue the latest conversation in that folder |
| State detection | working, blocked (waiting for approval), done, idle, exited |
| Herd view | Every agent as a card with the last lines of its terminal, live. Approve from the card |
| Workspaces and tabs | Agent in one tab, dev server in the next; each workspace shows its git branch |
| Approval from anywhere | From the panel or from an email on your phone, plus desktop notifications |
| Risky command warnings | `rm -rf`, force push, `DROP TABLE`, production deploys and similar turn the bar red and need two clicks |
| Auto-approve rules | "Always approve `npm test`". Commands recognized as risky are never auto-approved |
| History | How many approvals, how long agents waited, how much time the rules saved |
| Plugins | Small JavaScript files; four are included |
| Four languages | Panel, emails, approval page, plugins and demo agent in English, Turkish, German and Spanish |

### Compared with Herdr

As of October 2026:

| | Herdr | Çoban |
|---|---|---|
| Persistent terminals, reattach | ✓ | ✓ |
| Agent state detection | ✓ | ✓ |
| Interface | Terminal (TUI) | Browser |
| Workspaces, tabs | ✓ (tabs + split panes) | ✓ (tabs) |
| Agent type detection, git branch | ✓ | ✓ |
| Resume conversations after restart | ✓ (by session id) | ✓ (latest conversation in the folder) |
| Agents controlling each other (CLI) | ✓ | ✓ |
| Multiple machines (SSH) | ✓ | – |
| Remote approval | Attach over SSH, answer in the terminal | One click from an email |
| Risky command warnings | – | ✓ |
| Auto-approve rules | – | ✓ |
| History and statistics | – | ✓ |
| Plugins | ✓ (marketplace) | ✓ (folder based) |
| Interface languages | English (docs in 3 languages) | English, Turkish, German, Spanish |

## How it works

```mermaid
flowchart LR
    B["Browser panel<br/>xterm.js"] <-- WebSocket --> S["Çoban server<br/>:4800"]
    C["coban CLI"] -- HTTP --> S
    S --> T1["shell: claude, codex…"]
    S --> T2["shell: dev server"]
    T1 -- output --> X["invisible xterm<br/>on the server"]
    X --> D["status.js<br/>state, question, risk"]
    D -- "matches a rule, not risky" --> R["answered by the rule"]
    D -- "still waiting after 20 s" --> M["email"]
    M --> A["approval page<br/>:4801, single-use link"]
    A --> S
```

Agents like Claude Code redraw the screen by moving the cursor, so their raw output is close to unreadable. Çoban feeds
it into an invisible terminal on the server and reads the finished screen instead. Twice a second it checks the last
lines for a question and decides the state. When you press Approve, it types the key that agent expects (`y`, Enter…).

| File | Role |
|---|---|
| `server.js` | Terminal sessions, API, WebSocket, approval server |
| `status.js` | Screen reading, state detection, risky command patterns |
| `agents.js` | Agent type detection, resume commands |
| `rules.js` | Auto-approve rules |
| `history.js` | Activity history and statistics |
| `git.js` | Git branch and status |
| `notifier.js` | Email delivery |
| `plugins.js`, `plugins/` | Plugin loader and the four bundled plugins |
| `public/` | Web panel; `i18n.js` holds every text and is shared with the server |
| `bin/coban.js` | `coban` command-line tool |
| `demo-agent.js` | Demo agent |
| `test/` | Unit tests and tests against a running server |

## The `coban` command-line tool

The `coban` command works in every Çoban terminal without installing anything. To use it elsewhere, run
`node bin/coban.js …` in the project folder, or run `npm link` once and then type `coban …`.

```
coban list                                     # all agents, their state, type and git branch
coban read demo-agent-1 --lines 30             # the last 30 lines of its screen
coban send demo-agent-1 "write tests" --wait   # send an instruction, wait until it finishes or asks for approval
coban wait demo-agent-1 --until blocked        # wait until the agent asks for approval
coban approve demo-agent-1                     # approve the pending question (reject works too)
coban keys demo-agent-1 esc                    # send keys: enter, esc, tab, up, down, ctrl+c…
coban start reviewer --command claude          # open a new tab (in the same workspace if run inside Çoban)
coban close reviewer
```

While an agent is waiting for approval, `send` refuses to type (so the text doesn't accidentally answer the question);
use `--force` to send it anyway. Every command accepts `--json` for machine-readable output. Inside a Çoban terminal,
`.` as the agent name means the tab running the command.

**Agents handing work to each other.** You can tell an agent: "Open a helper with `coban start reviewer --command claude`,
give it work with `coban send reviewer "review the latest changes" --wait`, then read its answer with
`coban read reviewer --lines 80` and summarize it for me." The agent runs these commands in its own terminal and
manages the second agent itself.

## Writing a plugin

Add a `.js` file to the `plugins/` folder and restart Çoban:

```js
module.exports = {
  name: 'Hello',
  description: 'Shows a message in the panel when an agent finishes.',
  start(coban) {
    coban.on('done', event => coban.toast(`${event.agent} finished!`));
  },
};
```

| Event | When |
|---|---|
| `approval-requested` | An agent asks for approval (with `risky` and `riskLine` fields) |
| `answered` | An approval is given or rejected (`source`: panel, email, auto, cli) |
| `done` | An agent finishes its task |
| `exited` | A terminal process exits |
| `state` | Every state change |
| `created`, `removed` | A tab is opened / closed |
| `sent` | An instruction is sent from the CLI or a plugin |

Tools on the `coban` object: `toast(text, kind)`, `send(agentName, text)`, `sessions()`, `every(seconds, fn)`,
`setStatus(text)`, `log(text)`, `config` (from `plugins.<file name>` in config.json), `dataDir`.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Alt` + `↑` / `↓` | Switch between all tabs |
| `Alt` + `←` / `→` | Switch between tabs in the same workspace |
| `Alt` + `T` | New tab in this workspace |
| `Alt` + `J` | Jump to the next agent waiting for approval |
| `Alt` + `S` | Back to the herd view |

## Email notifications

1. Turn on 2-Step Verification in your Google account, then create a password on the
   [App passwords](https://myaccount.google.com/apppasswords) page.
2. Copy `config.example.json` to `config.json` and fill in your address and the app password.
3. Restart the server and try the **Test email** link in the panel.

If your phone is on the same Wi-Fi as the computer, the buttons in the email work directly. If the Windows
firewall asks for permission, allow **private networks**.

| `config.json` field | Default | Description |
|---|---|---|
| `approval.waitSeconds` | `20` | How long an agent has to wait for approval before an email is sent |
| `approval.port` | `4801` | Port of the approval pages |
| `approval.url` | your local network IP | Address used in email links (put your tunnel's address here if you use one) |
| `screenHistory` | `true` | Save screen contents under `data/screens/` and bring them back after a restart. Terminal output can contain secrets; set to `false` if you don't want that |
| `resumeAgents` | `true` | Resume Claude Code, Codex and OpenCode from their latest conversation after a restart |
| `plugins.<name>` | – | Settings for a plugin, e.g. `"plugins": { "discord": { "webhook": "…" } }` |
| `language` | browser's language | Default language (`en`, `tr`, `de`, `es`) until one is picked in the panel |

## Languages

Pick a language at the bottom of the sidebar. It is saved on the server, so emails and the approval page follow it.
The `coban` tool and the server's console output stay in English. A running demo agent keeps the language it started in.

To add a language, copy the `en` block in `public/i18n.js`, translate the values and add its code to `LANGUAGES`.
Missing keys fall back to English. Plugins can pass translations too, such as `{ en: 'Daily report', tr: 'Günlük rapor' }`.

## Security

- The panel gives full terminal access, so it only listens on this computer (`127.0.0.1`) and refuses requests that
  come from other websites. Think twice before opening it up with `HOST=0.0.0.0`: there is no password.
- Approval pages run on a separate port. They give no terminal access and can only answer the pending question.
- The link in an email opens a confirmation page and never answers by itself, because some mail apps open links to
  build previews.
- `config.json` is in `.gitignore`, so your app password is not pushed to GitHub.

## Tests

```bash
npm test
```

There are 14 tests and they take about 40 seconds. Eight check single parts (risk patterns, prompts, rules, git output,
history, translations). Six start the real server with real terminals: approving, rejecting and auto-approving with the
demo agent, closing a busy tab, the `coban` command, requests from other websites, a port that is already in use and
coming back after a restart. They were last run on Linux with Node.js 22; the restart test is skipped on Windows. Email
delivery and real Claude Code or Codex sessions are not covered.

## Known limitations

- State detection depends on the text on the screen. If Çoban doesn't know a question format, the agent may show as
  **blocked** without buttons, or as idle, and you answer in the terminal.
- Risk detection is a list of patterns, not a sandbox. A destructive command written in an unusual way can get past it.
- Rules look at the last lines on the screen, not only at the command, and a rule for `npm test` also matches
  `npm test && something-else`. Keep rules narrow.
- Resuming opens the latest conversation in a folder. Two Claude tabs in the same folder return to the same one; Herdr
  avoids this by reading each agent's session id.
- No split panes and no support for several machines.
- If the computer goes to sleep, so do the terminals.

## Licence

[MIT](LICENSE)

---

<div align="center"><sub>Safiye Özkan</sub></div>
