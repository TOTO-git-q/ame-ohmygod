/**
 * AmeHarness AME-Ω Electron 33 Shell (`app/main.js`).
 *
 * Modes:
 *   electron app/main.js                             Normal desktop app (spawns `node omega/runtime/daemon.ts --port 0`)
 *   electron app/main.js -- --selftest               Headless offscreen smoke verification (zero console errors, zero overflow)
 *   electron app/main.js -- --shot-suite <outDir>    Seeds live demo + Quantum Curtain A/B race and captures all UI views as PNGs
 */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, Notification, shell, Menu } = require('electron');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const TMP = path.join(os.tmpdir(), 'ameharness-omega');
const ICON = path.join(__dirname, 'icon', 'harness.ico');

function parseArgs(argv) {
  const out = { selftest: false, shotSuite: null, port: 0, hub: null, url: null, size: '1440x900', report: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--selftest') out.selftest = true;
    else if (a === '--shot-suite' && argv[i + 1]) out.shotSuite = argv[++i];
    else if (a === '--port' && argv[i + 1]) out.port = Number(argv[++i]);
    else if (a === '--hub' && argv[i + 1]) out.hub = argv[++i];
    else if (a === '--url' && argv[i + 1]) out.url = argv[++i];
    else if (a === '--size' && argv[i + 1]) out.size = argv[++i];
    else if (a === '--report' && argv[i + 1]) out.report = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(1));
const HEADLESS = !!(args.selftest || args.shotSuite);

fs.mkdirSync(TMP, { recursive: true });
const userData = HEADLESS
  ? fs.mkdtempSync(path.join(TMP, 'profile-'))
  : path.join(app.getPath('appData'), 'AmeHarnessOmega', 'profile');
app.setPath('userData', userData);

if (!HEADLESS && !app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

if (HEADLESS) {
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  app.commandLine.appendSwitch('use-gl', 'angle');
}
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

/* ----------------------------------------------------- Exact-PID Child Management */
const ownedChildren = [];
function killPid(pid) {
  if (!pid || pid <= 0) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      process.kill(pid, 'SIGKILL');
    }
  } catch {}
}
function killOwned() {
  while (ownedChildren.length) {
    const c = ownedChildren.pop();
    if (c && c.exitCode === null && c.signalCode === null && c.pid) {
      killPid(c.pid);
    }
  }
}

function spawnDaemon(hubDir, port = 0) {
  return new Promise((resolve, reject) => {
    const daemonScript = path.join(ROOT, 'omega', 'runtime', 'daemon.ts');
    const spawnArgs = [daemonScript, '--port', String(port)];
    if (hubDir) spawnArgs.push('--hub', hubDir);

    const child = spawn('node', spawnArgs, {
      cwd: ROOT,
      env: { ...process.env, AME_HUB_DIR: hubDir || process.env.AME_HUB_DIR || '' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    ownedChildren.push(child);

    let buf = '';
    let errBuf = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`AME-Omega daemon did not emit AME_READY within 15s. stderr: ${errBuf}`));
      }
    }, 15000);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('AME_READY ')) {
          try {
            const info = JSON.parse(line.slice('AME_READY '.length));
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              resolve(info);
            }
          } catch {}
        }
      }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (c) => { errBuf += c; });
    child.on('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`AME-Omega daemon exited (${code}) before ready. stderr: ${errBuf}`));
      }
    });
  });
}

/* --------------------------------------------------------- IPC Handlers */
let mainWin = null;

ipcMain.handle('hb:pickDir', async (_ev, opts) => {
  const res = await dialog.showOpenDialog(mainWin, {
    title: (opts && opts.title) || '选择文件夹',
    defaultPath: (opts && opts.defaultPath) || undefined,
    properties: ['openDirectory', 'createDirectory'],
  });
  return res.canceled || !res.filePaths.length ? null : res.filePaths[0];
});

ipcMain.handle('hb:capture', async (_ev, rect) => {
  if (!mainWin || mainWin.isDestroyed()) return null;
  const r = {
    x: Math.max(0, Math.round(rect.x || 0)),
    y: Math.max(0, Math.round(rect.y || 0)),
    width: Math.max(1, Math.round(rect.width || 100)),
    height: Math.max(1, Math.round(rect.height || 100)),
  };
  const img = await mainWin.webContents.capturePage(r);
  return new Uint8Array(img.toPNG());
});

ipcMain.on('hb:notify', (_ev, note) => {
  if (!mainWin || mainWin.isFocused()) return;
  try {
    new Notification({ title: (note && note.who) || 'AmeHarness', body: (note && note.text) || '' }).show();
  } catch {}
});

/* ----------------------------------------------------- Demo Seed for Visual Proof */
async function seedVisualDemo(baseUrl, tempHub) {
  // 1. Empty solo project
  const soloRes = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '新对话' }),
  }).then((r) => r.json());

  // 2. Rich Reality-First project seeded directly from samples/web/v1 + v2!
  const wsDir = path.join(tempHub, 'demo-web');
  fs.cpSync(path.join(ROOT, 'samples', 'web', 'v1'), wsDir, { recursive: true });
  const projRes = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '临床研究看板', workspacePath: wsDir }),
  }).then((r) => r.json());
  const pid = projRes.project.projectId;

  // Pin 2 concrete axioms (规矩)
  await fetch(`${baseUrl}/api/projects/${pid}/pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      statement: '主标题区与数据卡片保持高对比度，1366×768 下不得出现横向滚动条',
      anchor: { kind: 'lens', lensId: 'desktop-web', path: 'index.html', locator: 'header', anchor: {} },
    }),
  });
  await fetch(`${baseUrl}/api/projects/${pid}/pin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      statement: '图表指标保留真实数值与置信区间，不允许硬编码假数据',
      anchor: { kind: 'code', path: 'app.js' },
    }),
  });

  // Add human utterance (autoRun: false so we seed deterministic A/B worlds cleanly without invoking real external CLIs!)
  await fetch(`${baseUrl}/api/projects/${pid}/say`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: '对比两种视觉重排方案，用拉帘方式让我直接挑最耐看的一版',
      superposeCount: 2,
      autoRun: false,
    }),
  });

  // Seed v2 as a competing reality directly into the temp hub's WorldStore & delta_log via tiny helper script
  const { pathToFileURL } = require('node:url');
  const dbUrl = pathToFileURL(path.join(ROOT, 'omega', 'core', 'db.ts')).href;
  const redUrl = pathToFileURL(path.join(ROOT, 'omega', 'core', 'reducer.ts')).href;
  const wsUrl = pathToFileURL(path.join(ROOT, 'omega', 'reality', 'worldstore.ts')).href;
  const seedScript = `
    import fs from 'node:fs';
    import path from 'node:path';
    import { OmegaDB } from ${JSON.stringify(dbUrl)};
    import { createEmptyState, decide, evolve } from ${JSON.stringify(redUrl)};
    import { WorldStore } from ${JSON.stringify(wsUrl)};
    const hub = process.argv[2];
    const pid = process.argv[3];
    const root = process.argv[4];
    const db = new OmegaDB(path.join(hub, 'omega.db'));
    const snap = db.loadSnapshot(pid);
    let st = snap ? snap.state : createEmptyState();
    for (const r of db.readEvents(pid, snap ? snap.seq : 0)) st = evolve(st, r.event, r.seq);
    const ws = new WorldStore(hub, pid);
    const hole = Object.values(st.holes)[0];
    const wA = ws.capture(path.join(root, 'samples', 'web', 'v1'), { parentId: st.headWorldId, cause: 'impulse', speciesId: 'claude-opus', label: '方案 A' });
    const wB = ws.capture(path.join(root, 'samples', 'web', 'v2'), { parentId: st.headWorldId, cause: 'impulse', speciesId: 'agy-neon', label: '方案 B' });
    const cmds = [
      { type: 'RECORD_WORLD', world: wA, setHead: false, ts: new Date().toISOString() },
      { type: 'RECORD_WORLD', world: wB, setHead: false, ts: new Date().toISOString() },
      { type: 'START_IMPULSE', impulse: { id: 'imp-a', holeId: hole.id, speciesId: 'claude-opus', vendor: 'Anthropic', model: 'opus', access: 'write', baseWorldId: st.headWorldId, epoch: st.epoch }, ts: new Date().toISOString() },
      { type: 'FINISH_IMPULSE', impulseId: 'imp-a', status: 'done', resultWorldId: wA.id, summary: '方案 A：保留清爽卡片网格，增强层次对比。', usage: { inputTokens: 180, cacheReadTokens: 14800, outputTokens: 420 }, ts: new Date().toISOString() },
      { type: 'START_IMPULSE', impulse: { id: 'imp-b', holeId: hole.id, speciesId: 'agy-neon', vendor: 'Google', model: 'gemini-4-neon-high', access: 'write', baseWorldId: st.headWorldId, epoch: st.epoch }, ts: new Date().toISOString() },
      { type: 'FINISH_IMPULSE', impulseId: 'imp-b', status: 'done', resultWorldId: wB.id, summary: '方案 B：重构指标摘要头与深色重点区，一眼抓重点。', usage: { inputTokens: 210, cacheReadTokens: 15100, outputTokens: 390 }, ts: new Date().toISOString() },
      { type: 'CRYSTALLIZE_CELL', cell: { id: 'dec-layout', kind: 'decision', stratum: 2, statement: '顶部摘要栏与核心表格分栏排布，避免长滚动', anchor: { kind: 'code', path: 'style.css' }, worldId: wB.id, author: 'claude-opus', status: 'live', createdAt: new Date().toISOString() }, ts: new Date().toISOString() },
      { type: 'CRYSTALLIZE_CELL', cell: { id: 'perc-opt', kind: 'perceptual', stratum: 2, statement: '实测 1440×900 与 1366×768 均无横向溢出，零控制台报错', anchor: { kind: 'lens', lensId: 'desktop-web', path: 'index.html', locator: 'body', anchor: {} }, worldId: wB.id, author: 'agy-neon', status: 'live', createdAt: new Date().toISOString() }, ts: new Date().toISOString() },
    ];
    for (const c of cmds) {
      const { events } = decide(st, c);
      const rows = db.appendEvents(pid, st.epoch, events);
      for (const r of rows) st = evolve(st, r.event, r.seq);
    }
    db.saveSnapshot(st);
    db.recordTelemetry({ projectId: pid, impulseId: 'imp-a', speciesId: 'claude-opus', vendor: 'Anthropic', model: 'opus', holeKind: 'superposition', closedOnFirstTry: true, energyBefore: 1, energyAfter: 0, cacheHitRatio: 0.96, prefixTokens: 14980, outputTokens: 420, costUsd: 0.01, durationMs: 3200, ts: new Date().toISOString() });
    db.close();
  `;
  const tmpSeed = path.join(tempHub, 'seed_demo.mjs');
  fs.writeFileSync(tmpSeed, seedScript, 'utf8');
  const r = spawnSync('node', [tmpSeed, tempHub, pid, ROOT], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`Demo seed failed: ${r.stderr}`);
  return { soloPid: soloRes.project.projectId, racePid: pid };
}

/* --------------------------------------------------------- Boot & Verify */
async function boot() {
  Menu.setApplicationMenu(null);
  const tempHub = HEADLESS ? fs.mkdtempSync(path.join(TMP, 'hub-')) : null;
  const hubDir = args.hub || tempHub || undefined;

  let baseUrl = args.url;
  let daemonInfo = null;
  if (!baseUrl) {
    daemonInfo = await spawnDaemon(hubDir, args.port);
    baseUrl = daemonInfo.url;
  }

  const [wStr, hStr] = String(args.size || '1440x900').split('x');
  const width = Number(wStr) || 1440;
  const height = Number(hStr) || 900;

  mainWin = new BrowserWindow({
    width,
    height,
    show: !HEADLESS,
    paintWhenInitiallyHidden: true,
    backgroundColor: '#fff8ff',
    icon: fs.existsSync(ICON) ? ICON : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: HEADLESS ? ['--hb-headless'] : [],
    },
  });

  mainWin.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });

  const consoleErrors = [];
  mainWin.webContents.on('console-message', (_ev, level, message) => {
    if (level >= 3) consoleErrors.push(String(message));
  });

  if (!HEADLESS) {
    await mainWin.loadURL(baseUrl);
    return;
  }

  // Headless `--selftest` or `--shot-suite <outDir>`
  let exitCode = 0;
  const report = { ok: true, consoleErrors: [], checks: [], shots: [] };
  try {
    // Seed realistic multi-world Quantum Curtain demo into tempHub BEFORE reloading
    const seeded = await seedVisualDemo(baseUrl, tempHub);
    // Restart daemon cleanly or reload fresh seeded state by restarting the daemon process so in-memory states hydrate from SQLite
    killOwned();
    daemonInfo = await spawnDaemon(tempHub, 0);
    baseUrl = daemonInfo.url;

    const waitReady = async () => {
      for (let i = 0; i < 60; i++) {
        const ok = await mainWin.webContents.executeJavaScript('Boolean(window.__OMEGA_READY)', true);
        if (ok) return;
        await new Promise((r) => setTimeout(r, 100));
      }
      throw new Error('Timed out waiting for window.__OMEGA_READY');
    };

    const checkLayout = async (name) => {
      const m = await mainWin.webContents.executeJavaScript(
        `(() => ({
          sw: document.documentElement.scrollWidth,
          cw: document.documentElement.clientWidth,
          sh: document.documentElement.scrollHeight,
          ch: document.documentElement.clientHeight,
          layout: document.getElementById('main-grid')?.dataset?.layout || ''
        }))()`,
        true
      );
      const overflowX = m.sw > m.cw + 1;
      report.checks.push({ name, ...m, overflowX });
      if (overflowX) throw new Error(`Horizontal overflow in ${name}: scrollWidth=${m.sw} > clientWidth=${m.cw}`);
    };

    const snap = async (filename) => {
      if (!args.shotSuite) return;
      fs.mkdirSync(args.shotSuite, { recursive: true });
      const img = await mainWin.webContents.capturePage();
      const outPath = path.join(args.shotSuite, filename);
      fs.writeFileSync(outPath, img.toPNG());
      report.shots.push(outPath);
    };

    // 1. Clean Solo JINE Start (0 artifacts)
    await mainWin.loadURL(`${baseUrl}/?project=${encodeURIComponent(seeded.soloPid)}`);
    await waitReady();
    await new Promise((r) => setTimeout(r, 350));
    await checkLayout('solo');
    await snap('01_solo_jine.png');

    // 2. Reality-First Stage + Quantum Curtain A/B Superposition Race (1440x900)
    await mainWin.loadURL(`${baseUrl}/?project=${encodeURIComponent(seeded.racePid)}`);
    await waitReady();
    await new Promise((r) => setTimeout(r, 900));
    await checkLayout('quantum_curtain_1440');
    await snap('02_quantum_curtain_race.png');

    // 3. Rules & Decisions 2-Tab NGO Sticky Drawer
    await mainWin.webContents.executeJavaScript(`window.__OMEGA_TEST.setView({ showRules: true })`, true);
    await new Promise((r) => setTimeout(r, 250));
    await checkLayout('rules_drawer');
    await snap('03_rules_drawer.png');

    // 4. Interactive Semantic Lattice Star-Map (`空间`) + World Time-Travel Scrubber
    await mainWin.webContents.executeJavaScript(`window.__OMEGA_TEST.setView({ showRules: false, showSpace: true, showStage: false, showChat: true })`, true);
    await new Promise((r) => setTimeout(r, 350));
    await checkLayout('spatial_lattice');
    await snap('04_spatial_lattice.png');

    // 5. Compact 1366x768 Stress Check on Split Quantum Curtain Stage
    mainWin.setContentSize(1366, 768);
    await mainWin.webContents.executeJavaScript(`window.__OMEGA_TEST.setView({ showSpace: false, showStage: true, showChat: true })`, true);
    await new Promise((r) => setTimeout(r, 500));
    await checkLayout('compact_1366x768');
    await snap('05_compact_1366x768.png');

    report.consoleErrors = consoleErrors;
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors detected: ${consoleErrors.join(' | ')}`);
    }
  } catch (err) {
    exitCode = 1;
    report.ok = false;
    report.error = String((err && err.message) || err);
  } finally {
    if (args.report) {
      fs.mkdirSync(path.dirname(args.report), { recursive: true });
      fs.writeFileSync(args.report, JSON.stringify(report, null, 2), 'utf8');
    }
    killOwned();
    if (tempHub) {
      try { fs.rmSync(tempHub, { recursive: true, force: true, maxRetries: 6, retryDelay: 60 }); } catch {}
    }
    app.exit(exitCode);
  }
}

app.whenReady().then(boot).catch((err) => {
  killOwned();
  app.exit(1);
});

app.on('window-all-closed', () => {
  killOwned();
  app.quit();
});

app.on('before-quit', () => {
  killOwned();
});
