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

ipcMain.handle('hb:openPath', async (_ev, targetPath) => {
  if (!targetPath || typeof targetPath !== 'string') return false;
  try {
    const err = await shell.openPath(targetPath);
    return !err;
  } catch {
    return false;
  }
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
function buildShowcaseRealityA() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>PULSE // OBSIDIAN</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%;background:#06070d;color:#eef7ff;font:14px/1.5 "Segoe UI","Microsoft YaHei UI",sans-serif;overflow:hidden}
  .grid{display:grid;grid-template-columns:1.35fr 1fr;grid-template-rows:auto 1fr auto;height:100%;padding:28px 34px;gap:22px;
    background:radial-gradient(circle at 22% 24%,rgba(144,244,228,.12),transparent 46%),radial-gradient(circle at 84% 78%,rgba(125,77,255,.16),transparent 52%),#06070d}
  header{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;border-bottom:1px solid rgba(144,244,228,.22);padding-bottom:14px}
  .brand{font-size:12px;letter-spacing:4px;color:#90f4e4;font-weight:700}
  .meta{font-family:Consolas,monospace;font-size:12px;color:#7f96a8}
  .hero{display:flex;flex-direction:column;justify-content:space-between;padding:24px;border:1px solid rgba(144,244,228,.26);background:rgba(12,16,28,.86)}
  h1{font-size:44px;line-height:1.05;font-weight:800;letter-spacing:-1px;color:#f5fbff}
  h1 em{font-style:normal;color:#90f4e4}
  .kpi-row{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:20px}
  .kpi{padding:14px;background:rgba(255,255,255,.03);border-left:2px solid #90f4e4}
  .kpi b{display:block;font-size:28px;font-family:Consolas,monospace;color:#90f4e4}
  .kpi span{font-size:11px;letter-spacing:1.5px;color:#8aa0b5}
  .scope{position:relative;border:1px solid rgba(139,98,255,.32);background:#090b17;display:flex;flex-direction:column;padding:18px;gap:14px}
  canvas{width:100%;flex:1;display:block}
  .bars{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;height:66px;align-items:end}
  .bars i{display:block;background:linear-gradient(180deg,#90f4e4,#4d23cf);border-radius:1px}
  footer{grid-column:1/-1;display:flex;justify-content:space-between;font-family:Consolas,monospace;font-size:11px;color:#6d7d94}
</style>
</head>
<body>
<div class="grid">
  <header><div class="brand">OBSIDIAN TELEMETRY // 01</div><div class="meta">SYNC 0.04ms · LOCK</div></header>
  <section class="hero">
    <div>
      <h1>深空脉冲<br/><em>实测观测舱</em></h1>
    </div>
    <div class="kpi-row">
      <div class="kpi"><b>99.94</b><span>SIGNAL</span></div>
      <div class="kpi"><b>0.31ms</b><span>DRIFT</span></div>
      <div class="kpi"><b>48.2k</b><span>FLUX</span></div>
    </div>
  </section>
  <section class="scope">
    <canvas id="c" width="520" height="280"></canvas>
    <div class="bars">
      <i style="height:42%"></i><i style="height:78%"></i><i style="height:58%"></i>
      <i style="height:94%"></i><i style="height:68%"></i><i style="height:86%"></i>
    </div>
  </section>
  <footer><span>REALITY BRANCH A</span><span>ZERO ERRORS · 60 FPS</span></footer>
</div>
<script>
const c=document.getElementById('c'),ctx=c.getContext('2d');
ctx.fillStyle='#090b17';ctx.fillRect(0,0,520,280);
ctx.strokeStyle='rgba(144,244,228,.12)';
for(let x=0;x<520;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,280);ctx.stroke();}
for(let y=0;y<280;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(520,y);ctx.stroke();}
ctx.strokeStyle='#90f4e4';ctx.lineWidth=2.5;ctx.beginPath();
for(let x=0;x<=520;x+=3){const y=140+Math.sin(x*0.032)*58*Math.cos(x*0.009)+Math.sin(x*0.11)*14;x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}
ctx.stroke();
ctx.strokeStyle='#ff4fa8';ctx.lineWidth=1.5;ctx.beginPath();
for(let x=0;x<=520;x+=3){const y=140+Math.cos(x*0.025)*42;x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}
ctx.stroke();
</script>
</body>
</html>`;
}

function buildShowcaseRealityB() {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>PULSE // SWISS PAPER</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{height:100%;background:#f6f3ec;color:#111113;font:14px/1.5 "Segoe UI","Microsoft YaHei UI",sans-serif;overflow:hidden}
  .grid{display:grid;grid-template-columns:1.35fr 1fr;grid-template-rows:auto 1fr auto;height:100%;padding:28px 34px;gap:22px}
  header{grid-column:1/-1;display:flex;align-items:baseline;justify-content:space-between;border-bottom:2px solid #111;padding-bottom:14px}
  .brand{font-size:12px;letter-spacing:4px;color:#d62839;font-weight:800}
  .meta{font-family:Consolas,monospace;font-size:12px;color:#555}
  .hero{display:flex;flex-direction:column;justify-content:space-between;padding:24px;border:2px solid #111;background:#fffdf8}
  h1{font-size:44px;line-height:1.05;font-weight:900;letter-spacing:-1.2px;color:#111}
  h1 em{font-style:normal;color:#d62839}
  .kpi-row{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:20px}
  .kpi{padding:14px;background:#f2ede2;border-top:3px solid #111}
  .kpi b{display:block;font-size:28px;font-family:Consolas,monospace;color:#111}
  .kpi span{font-size:11px;letter-spacing:1.5px;color:#666}
  .scope{border:2px solid #111;background:#fff;display:flex;flex-direction:column;padding:18px;gap:14px}
  canvas{width:100%;flex:1;display:block}
  .bars{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;height:66px;align-items:end}
  .bars i{display:block;background:#111}
  .bars i:nth-child(4){background:#d62839}
  footer{grid-column:1/-1;display:flex;justify-content:space-between;font-family:Consolas,monospace;font-size:11px;color:#555}
</style>
</head>
<body>
<div class="grid">
  <header><div class="brand">SWISS EDITORIAL // 02</div><div class="meta">SYNC 0.04ms · LOCK</div></header>
  <section class="hero">
    <div>
      <h1>极昼秩序<br/><em>印刷级观测台</em></h1>
    </div>
    <div class="kpi-row">
      <div class="kpi"><b>99.94</b><span>SIGNAL</span></div>
      <div class="kpi"><b>0.31ms</b><span>DRIFT</span></div>
      <div class="kpi"><b>48.2k</b><span>FLUX</span></div>
    </div>
  </section>
  <section class="scope">
    <canvas id="c" width="520" height="280"></canvas>
    <div class="bars">
      <i style="height:42%"></i><i style="height:78%"></i><i style="height:58%"></i>
      <i style="height:94%"></i><i style="height:68%"></i><i style="height:86%"></i>
    </div>
  </section>
  <footer><span>REALITY BRANCH B</span><span>SWISS GRID · HIGH CONTRAST</span></footer>
</div>
<script>
const c=document.getElementById('c'),ctx=c.getContext('2d');
ctx.fillStyle='#ffffff';ctx.fillRect(0,0,520,280);
ctx.strokeStyle='#e5e0d5';
for(let x=0;x<520;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,280);ctx.stroke();}
for(let y=0;y<280;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(520,y);ctx.stroke();}
ctx.strokeStyle='#111113';ctx.lineWidth=3;ctx.beginPath();
for(let x=0;x<=520;x+=3){const y=140+Math.sin(x*0.032)*58*Math.cos(x*0.009)+Math.sin(x*0.11)*14;x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}
ctx.stroke();
ctx.strokeStyle='#d62839';ctx.lineWidth=2;ctx.beginPath();
for(let x=0;x<=520;x+=3){const y=140+Math.cos(x*0.025)*42;x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}
ctx.stroke();
</script>
</body>
</html>`;
}

async function seedVisualDemo(baseUrl, tempHub) {
  // 1. Clean Solo One-Way Glass project (0 artifacts)
  const soloRes = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '新空间' }),
  }).then((r) => r.json());

  // 2. Starkly contrasting Quantum Curtain showcase (Obsidian Telemetry vs Swiss Paper Editorial)
  const wsDir = path.join(tempHub, 'demo-showcase');
  const dirA = path.join(tempHub, 'demo-branch-a');
  const dirB = path.join(tempHub, 'demo-branch-b');
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(dirA, { recursive: true });
  fs.mkdirSync(dirB, { recursive: true });
  fs.writeFileSync(path.join(wsDir, 'index.html'), buildShowcaseRealityA(), 'utf8');
  fs.writeFileSync(path.join(dirA, 'index.html'), buildShowcaseRealityA(), 'utf8');
  fs.writeFileSync(path.join(dirB, 'index.html'), buildShowcaseRealityB(), 'utf8');

  const projRes = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: '观测舱', workspacePath: wsDir }),
  }).then((r) => r.json());
  const pid = projRes.project.projectId;

  // Seed competing worlds, distilled crystal nodes, and outer Membrane sparks (absorbed / challenged / shed)
  await fetch(`${baseUrl}/api/projects/${pid}/say`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: '把观测舱做成两套完全相反的气质，拉开直接选',
      superposeCount: 2,
      autoRun: false,
    }),
  });

  const { pathToFileURL } = require('node:url');
  const dbUrl = pathToFileURL(path.join(ROOT, 'omega', 'core', 'db.ts')).href;
  const redUrl = pathToFileURL(path.join(ROOT, 'omega', 'core', 'reducer.ts')).href;
  const wsUrl = pathToFileURL(path.join(ROOT, 'omega', 'reality', 'worldstore.ts')).href;
  const seedScript = `
    import path from 'node:path';
    import { OmegaDB } from ${JSON.stringify(dbUrl)};
    import { createEmptyState, decide, evolve } from ${JSON.stringify(redUrl)};
    import { WorldStore } from ${JSON.stringify(wsUrl)};
    const hub = process.argv[2];
    const pid = process.argv[3];
    const dirA = process.argv[4];
    const dirB = process.argv[5];
    const db = new OmegaDB(path.join(hub, 'omega.db'));
    const snap = db.loadSnapshot(pid);
    let st = snap ? snap.state : createEmptyState();
    for (const r of db.readEvents(pid, snap ? snap.seq : 0)) st = evolve(st, r.event, r.seq);
    const ws = new WorldStore(hub, pid);
    const hole = Object.values(st.holes)[0];
    const wA = ws.capture(dirA, { parentId: st.headWorldId, cause: 'impulse', speciesId: 'claude-opus', label: '深空黑曜' });
    const wB = ws.capture(dirB, { parentId: st.headWorldId, cause: 'impulse', speciesId: 'agy-neon', label: '极昼瑞士' });
    const ts = new Date().toISOString();
    const rawSparkId = st.membraneOrder[0];
    const cmds = [
      { type: 'RECORD_WORLD', world: wA, setHead: false, ts },
      { type: 'RECORD_WORLD', world: wB, setHead: false, ts },
      { type: 'START_IMPULSE', impulse: { id: 'imp-a', holeId: hole.id, speciesId: 'claude-opus', vendor: 'Anthropic', model: 'opus', access: 'write', baseWorldId: st.headWorldId, epoch: st.epoch }, ts },
      { type: 'FINISH_IMPULSE', impulseId: 'imp-a', status: 'done', resultWorldId: wA.id, summary: '深空黑曜：霓虹青脉冲示波与零冗余舱体。', usage: { inputTokens: 180, cacheReadTokens: 14800, outputTokens: 420 }, ts },
      { type: 'START_IMPULSE', impulse: { id: 'imp-b', holeId: hole.id, speciesId: 'agy-neon', vendor: 'Google', model: 'gemini-4-neon-high', access: 'write', baseWorldId: st.headWorldId, epoch: st.epoch }, ts },
      { type: 'FINISH_IMPULSE', impulseId: 'imp-b', status: 'done', resultWorldId: wB.id, summary: '极昼瑞士：纸白刀刻排印与朱红极值锚点。', usage: { inputTokens: 210, cacheReadTokens: 15100, outputTokens: 390 }, ts },
      { type: 'DISTILL_MEMBRANE', sparkId: rawSparkId, action: 'absorb', kind: 'axiom', distilledStatement: '双极审美对照，零多余说明文字', author: 'claude-opus', note: '已提纯为晶体规矩', ts },
      { type: 'CRYSTALLIZE_CELL', cell: { id: 'ax-contrast', kind: 'axiom', stratum: 1, statement: '极端高对比度，拒绝灰蒙蒙', anchor: { kind: 'code', path: 'index.html' }, worldId: wA.id, author: 'claude-opus', status: 'live', createdAt: ts }, ts },
      { type: 'CRYSTALLIZE_CELL', cell: { id: 'perc-opt', kind: 'perceptual', stratum: 2, statement: '光学实测零报错零溢出', anchor: { kind: 'lens', lensId: 'desktop-web', path: 'index.html', locator: 'body', anchor: {} }, worldId: wB.id, author: 'agy-neon', status: 'live', createdAt: ts }, ts },
    ];
    for (const c of cmds) {
      const { events } = decide(st, c);
      const rows = db.appendEvents(pid, st.epoch, events);
      for (const r of rows) st = evolve(st, r.event, r.seq);
    }
    // Also inject two quarantined membrane sparks (1 challenged bad guess, 1 shed chatter) to showcase the Silicon Immune Membrane!
    const extraEvents = [
      { kind: 'MEMBRANE_SPARK_RECEIVED', spark: { id: 'sp-badguess', text: '把数据塞进三层嵌套弹窗和分页表格里', kind: 'spark', anchors: [], status: 'raw', createdAt: ts }, ts },
      { kind: 'MEMBRANE_SPARK_DISTILLED', sparkId: 'sp-badguess', status: 'challenged', counterWorldId: wA.id, note: '单屏全景信息密度更高，已用实测现场反证', ts },
      { kind: 'MEMBRANE_SPARK_RECEIVED', spark: { id: 'sp-chatter', text: '嗯要不先随便加点渐变阴影看看吧', kind: 'spark', anchors: [], status: 'raw', createdAt: ts }, ts },
      { kind: 'MEMBRANE_SPARK_DISTILLED', sparkId: 'sp-chatter', status: 'shed', note: '低维噪声已于外层滤除', ts },
    ];
    const extraRows = db.appendEvents(pid, st.epoch, extraEvents);
    for (const r of extraRows) st = evolve(st, r.event, r.seq);
    db.saveSnapshot(st);
    db.close();
  `;
  const tmpSeed = path.join(tempHub, 'seed_demo.mjs');
  fs.writeFileSync(tmpSeed, seedScript, 'utf8');
  const r = spawnSync('node', [tmpSeed, tempHub, pid, dirA, dirB], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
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
    backgroundColor: '#05050a',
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
      // Flush hidden offscreen compositor (warm capture + rAF + real capture) so PNG is never 1 frame stale
      await mainWin.webContents.executeJavaScript(
        'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 80))))',
        true
      );
      try { mainWin.webContents.invalidate(); } catch {}
      await mainWin.webContents.capturePage();
      await new Promise((r) => setTimeout(r, 120));
      const img = await mainWin.webContents.capturePage();
      const outPath = path.join(args.shotSuite, filename);
      fs.writeFileSync(outPath, img.toPNG());
      report.shots.push(outPath);
    };

    // 1. Clean Solo Obsidian Glass + Silicon Pantheon Dock (0 artifacts)
    await mainWin.loadURL(`${baseUrl}/?project=${encodeURIComponent(seeded.soloPid)}`);
    await waitReady();
    await new Promise((r) => setTimeout(r, 350));
    await checkLayout('solo_pantheon');
    await snap('01_solo_pantheon.png');

    // 2. Reality-First Stage + Quantum Curtain A/B Superposition Race (1440x900)
    await mainWin.loadURL(`${baseUrl}/?project=${encodeURIComponent(seeded.racePid)}`);
    await waitReady();
    await new Promise((r) => setTimeout(r, 900));
    await checkLayout('quantum_curtain_1440');
    await snap('02_quantum_curtain_race.png');

    // 3. Unified Diff Inspector + Silicon Fleet Local CLI Diagnostics Popover
    await mainWin.webContents.executeJavaScript(`
      window.__OMEGA_TEST.stageView.setMode('diff');
      window.__OMEGA_TEST.setView({ showFleet: true, showRules: false });
    `, true);
    await new Promise((r) => setTimeout(r, 400));
    await checkLayout('diff_and_fleet');
    await snap('03_diff_and_fleet.png');

    // 4. Optical Reticle + Command Palette (Ctrl+K)
    await mainWin.webContents.executeJavaScript(`
      window.__OMEGA_TEST.setView({ showFleet: false });
      window.__OMEGA_TEST.stageView.toggleReticle(true);
      window.__OMEGA_TEST.openPalette();
    `, true);
    await new Promise((r) => setTimeout(r, 300));
    await checkLayout('reticle_and_palette');
    await snap('04_reticle_and_palette.png');

    // 5. Interactive Zoom/Pan Living Abyss (`深渊`) + World Time-Travel Strip
    await mainWin.webContents.executeJavaScript(`
      window.__OMEGA_TEST.closePalette();
      window.__OMEGA_TEST.stageView.closeOverlays();
      window.__OMEGA_TEST.setView({ showRules: false, showFleet: false, showSpace: true, showStage: false, showChat: true });
    `, true);
    await new Promise((r) => setTimeout(r, 350));
    await checkLayout('spatial_lattice');
    await snap('05_spatial_lattice.png');

    // 6. Compact 1366x768 Stress Check on Split Quantum Curtain Stage (with 2-mind duel armed)
    mainWin.setContentSize(1366, 768);
    await mainWin.webContents.executeJavaScript(`
      window.__OMEGA_TEST.setView({ showSpace: false, showStage: true, showChat: true, selectedSpecies: ['agy-neon', 'codex-sol'], duelMode: true });
    `, true);
    await new Promise((r) => setTimeout(r, 500));
    await checkLayout('compact_1366x768');
    await snap('06_compact_1366x768.png');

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
