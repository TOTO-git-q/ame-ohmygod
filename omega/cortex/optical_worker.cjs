/* Electron 33 Optical Cortex Worker (`omega/cortex/optical_worker.cjs`).
 *
 * Hosts a reusable hidden BrowserWindow + loopback HTTP RPC server (`127.0.0.1:0`)
 * so it works 100% reliably on Windows GUI-subsystem `electron.exe` (which detaches
 * stdout/stdin pipes). Writes `{ port, pid }` to `--ready-file=<path>` on boot.
 *
 * Endpoints:
 *   GET  /__optical_host  -> Stage Lens host frame HTML (real HTTP origin!)
 *   POST /render          -> Render any Stage Lens target, capture PNG + diff heatmap + DOM metrics
 *   POST /quit            -> Graceful shutdown
 */
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { app, BrowserWindow, nativeImage } = require('electron');

app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('use-gl', 'angle');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

let readyFile = null;
for (const a of process.argv) {
  if (a.startsWith('--ready-file=')) readyFile = a.slice('--ready-file='.length);
}

let win = null;
let server = null;
let hostBaseUrl = '';
let queue = Promise.resolve();

function buildHostHtml() {
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;background:#f4eefc}
iframe{border:0;width:100%;height:100%;display:block}
</style></head><body>
<iframe id="lens" sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-popups"></iframe>
<script>
window.__opticalRun = function(req) {
  return new Promise(function(resolve) {
    var frame = document.getElementById('lens');
    var done = false;
    var rendered = null;
    var inspected = null;
    var hostErrors = [];
    var reqId = 'insp-' + Math.random().toString(36).slice(2, 9);
    var timer = setTimeout(function() {
      finish({ ok: false, error: 'optical render timeout', rendered: rendered, inspected: inspected, hostErrors: hostErrors });
    }, req.timeoutMs || 18000);

    function finish(res) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      resolve(res);
    }

    function requestInspect() {
      try {
        frame.contentWindow.postMessage({ hb: 1, type: 'stage:inspect', reqId: reqId }, '*');
      } catch (e) {
        finish({ ok: !!rendered && rendered.ok !== false, rendered: rendered, inspected: null, hostErrors: hostErrors.concat([String(e)]) });
      }
      setTimeout(function() {
        if (!done) finish({ ok: !!rendered && rendered.ok !== false, rendered: rendered, inspected: inspected, hostErrors: hostErrors });
      }, 1500);
    }

    function onMsg(e) {
      if (e.source !== frame.contentWindow) return;
      var m = e.data;
      if (!m || m.hb !== 1) return;
      if (m.type === 'stage:ready') {
        frame.contentWindow.postMessage({
          hb: 1,
          type: 'stage:load',
          chrome: 'compact',
          theme: 'ngo',
          target: { url: req.targetUrl, path: req.targetPath || '' },
          prev: req.prevUrl ? { url: req.prevUrl, path: req.targetPath || '' } : null,
          step: { n: 1 },
          mode: { annotate: false },
          annotations: []
        }, '*');
      } else if (m.type === 'stage:rendered') {
        rendered = m;
        setTimeout(requestInspect, req.settleMs || 380);
      } else if (m.type === 'stage:inspected' && (!m.reqId || m.reqId === reqId)) {
        inspected = m.metrics || null;
        finish({ ok: !!rendered && rendered.ok !== false, rendered: rendered, inspected: inspected, hostErrors: hostErrors });
      }
    }

    window.addEventListener('message', onMsg);
    frame.src = req.lensUrl;
  });
};
</script></body></html>`;
}

function analyzeBitmap(img) {
  const size = img.getSize();
  const buf = img.toBitmap();
  const totalPixels = Math.max(1, size.width * size.height);
  if (buf.length < 4) return { width: size.width, height: size.height, nonBlankRatio: 0, distinctBuckets: 0 };

  const b0 = buf[0], g0 = buf[1], r0 = buf[2];
  let diffFromCorner = 0;
  const buckets = new Set();
  const step = Math.max(1, Math.floor(totalPixels / 25000));
  let sampled = 0;

  for (let p = 0; p < totalPixels; p += step) {
    const o = p * 4;
    const b = buf[o], g = buf[o + 1], r = buf[o + 2];
    sampled++;
    if (Math.abs(b - b0) + Math.abs(g - g0) + Math.abs(r - r0) > 18) diffFromCorner++;
    if (buckets.size < 256) buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
  }
  return {
    width: size.width,
    height: size.height,
    nonBlankRatio: Number((diffFromCorner / Math.max(1, sampled)).toFixed(4)),
    distinctBuckets: buckets.size,
  };
}

function computeDiffHeatmap(currImg, prevPngPath, outHeatmapPath) {
  if (!prevPngPath || !fs.existsSync(prevPngPath)) return null;
  const prevImg = nativeImage.createFromPath(prevPngPath);
  if (prevImg.isEmpty()) return null;

  const cSize = currImg.getSize();
  const pSize = prevImg.getSize();
  const w = Math.min(cSize.width, pSize.width);
  const h = Math.min(cSize.height, pSize.height);
  if (w <= 0 || h <= 0) return null;

  const cBuf = currImg.toBitmap();
  const pBuf = prevImg.toBitmap();
  const heat = Buffer.alloc(w * h * 4);
  let changed = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const co = (y * cSize.width + x) * 4;
      const po = (y * pSize.width + x) * 4;
      const ho = (y * w + x) * 4;
      const delta =
        Math.abs(cBuf[co] - pBuf[po]) +
        Math.abs(cBuf[co + 1] - pBuf[po + 1]) +
        Math.abs(cBuf[co + 2] - pBuf[po + 2]);
      if (delta > 24) {
        changed++;
        heat[ho] = Math.min(255, Math.floor(cBuf[co] * 0.25 + 140));
        heat[ho + 1] = Math.floor(cBuf[co + 1] * 0.15);
        heat[ho + 2] = 255;
        heat[ho + 3] = 255;
      } else {
        const lum = Math.floor((cBuf[co] * 0.114 + cBuf[co + 1] * 0.587 + cBuf[co + 2] * 0.299) * 0.45);
        heat[ho] = lum;
        heat[ho + 1] = lum;
        heat[ho + 2] = lum;
        heat[ho + 3] = 255;
      }
    }
  }

  const ratio = Number((changed / Math.max(1, w * h)).toFixed(4));
  if (outHeatmapPath) {
    fs.mkdirSync(path.dirname(outHeatmapPath), { recursive: true });
    const hImg = nativeImage.createFromBuffer(heat, { width: w, height: h });
    fs.writeFileSync(outHeatmapPath, hImg.toPNG());
  }
  return { pixelDiffRatio: ratio, changedPixels: changed, width: w, height: h };
}

async function ensureWindow(width, height) {
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({
      width: width || 1280,
      height: height || 800,
      show: false,
      paintWhenInitiallyHidden: true,
      backgroundColor: '#f4eefc',
      webPreferences: {
        sandbox: false,
        contextIsolation: false,
        nodeIntegration: false,
        backgroundThrottling: false,
        webSecurity: false,
      },
    });
    await win.loadURL(`${hostBaseUrl}/__optical_host`);
  } else {
    const [cw, ch] = win.getContentSize();
    if (cw !== width || ch !== height) win.setContentSize(width, height);
  }
  return win;
}

async function handleRender(req) {
  const started = Date.now();
  const width = (req.viewport && req.viewport.w) || 1280;
  const height = (req.viewport && req.viewport.h) || 800;
  const w = await ensureWindow(width, height);

  const consoleErrors = [];
  const onConsole = (_ev, level, message) => {
    if (level >= 3) consoleErrors.push(String(message).slice(0, 400));
  };
  w.webContents.on('console-message', onConsole);

  try {
    const result = await w.webContents.executeJavaScript(
      `window.__opticalRun(${JSON.stringify({
        lensUrl: req.lensUrl,
        targetUrl: req.targetUrl,
        targetPath: req.targetPath || '',
        prevUrl: req.prevUrl || null,
        settleMs: req.settleMs || 380,
        timeoutMs: req.timeoutMs || 18000,
      })})`,
      true
    );

    const img = await w.webContents.capturePage();
    if (req.outPng) {
      fs.mkdirSync(path.dirname(req.outPng), { recursive: true });
      fs.writeFileSync(req.outPng, img.toPNG());
    }

    const bitmapStats = analyzeBitmap(img);
    const diffStats = computeDiffHeatmap(img, req.prevPng, req.outHeatmapPng);

    return {
      ok: !!result.ok,
      durationMs: Date.now() - started,
      outPng: req.outPng || null,
      outHeatmapPng: diffStats && req.outHeatmapPng ? req.outHeatmapPng : null,
      rendered: result.rendered || null,
      inspected: result.inspected || null,
      consoleErrors,
      bitmap: bitmapStats,
      diff: diffStats,
    };
  } catch (err) {
    return {
      ok: false,
      durationMs: Date.now() - started,
      error: String((err && err.message) || err),
      consoleErrors,
    };
  } finally {
    w.webContents.removeListener('console-message', onConsole);
  }
}

app.whenReady().then(() => {
  server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/__optical_host') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildHostHtml());
      return;
    }
    if (req.method === 'GET' && req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, pid: process.pid }));
      return;
    }
    if (req.method === 'POST' && req.url === '/quit') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      setTimeout(() => app.quit(), 40);
      return;
    }
    if (req.method === 'POST' && req.url === '/render') {
      let body = '';
      req.on('data', (c) => { body += c.toString('utf8'); });
      req.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(body); } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'invalid JSON' }));
          return;
        }
        queue = queue.then(async () => {
          const out = await handleRender(parsed);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(out));
        });
      });
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });

  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    hostBaseUrl = `http://127.0.0.1:${addr.port}`;
    if (readyFile) {
      fs.mkdirSync(path.dirname(readyFile), { recursive: true });
      const tmp = `${readyFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ port: addr.port, pid: process.pid }), 'utf8');
      fs.renameSync(tmp, readyFile);
    }
  });
});

app.on('window-all-closed', (e) => {
  e.preventDefault();
});
