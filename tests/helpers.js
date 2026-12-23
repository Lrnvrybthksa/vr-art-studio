'use strict';
// helpers.js — Shared by all tests: a tiny web server, and openApp() which starts the app in an invisible browser.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const REPO = path.join(__dirname, '..');
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };

// Makes Math.random give the same numbers every run, so a test can't pass or fail by luck.
const SEED = `<script>{let a=1;window.__seed=()=>{a=12345;};Math.random=()=>{a|=0;a=a+0x6D2B79F5|0;
let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}</script>\n`;
// Pretends a Quest 3 is plugged in, so the VR code can run without a headset.
const FAKE_QUEST = `<script type="module">import {XRDevice,metaQuest3} from '/node_modules/iwer/build/iwer.module.js';
const d=new XRDevice(metaQuest3);d.installRuntime({forceInstall:true});window.__xr=d;</script>\n`;

function serve({ xr = false } = {}) {
  const server = http.createServer((req, res) => {
    let url = decodeURIComponent(req.url.split('?')[0]);
    if (url === '/') url = '/index.html';
    const file = path.normalize(path.join(REPO, url));
    if (!file.startsWith(REPO)) return res.writeHead(403).end();
    fs.readFile(file, (err, data) => {
      if (err) return res.writeHead(404).end();
      if (url === '/index.html') {
        // three.js comes from node_modules instead of the internet
        data = data
          .toString()
          .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@[0-9.]+\//g, '/node_modules/three/')
          .replace('<script type="importmap">', SEED + (xr ? FAKE_QUEST : '') + '<script type="importmap">');
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((ok) => server.listen(0, () => ok(server)));
}

// Opens the app and waits until it is running. `page.evaluate(...)` then runs code inside the app.
// When the test ends (passed or failed) the browser closes, and any error the page reported fails the test.
async function openApp(t, { xr = false } = {}) {
  const server = await serve({ xr });
  const url = 'http://localhost:' + server.address().port + '/';
  const browser = await chromium.launch({
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  });
  const errors = [];
  t.after(async () => {
    await browser.close();
    server.closeAllConnections();
    server.close();
    if (errors.length) throw new Error('The page reported errors:\n' + errors.join('\n'));
  });
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message + '\n' + (e.stack || '').split('\n')[1]));
  const ready = async () => {
    await page.waitForFunction(() => typeof clock !== 'undefined' && AUTO.ready, null, { timeout: 60000 });
    // small functions the tests use inside the app
    await page.evaluate(() => {
      // Waiting is never just a number of seconds, because slow computers (like GitHub's) need longer:
      // wait(ms) also lets the app draw a few frames, and until(check) waits for something to become true.
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      window.wait = async (ms) => {
        const f = frame;
        await sleep(ms);
        for (let i = 0; i < 100 && frame < f + 4; i++) await sleep(30);
      };
      window.until = async (check, ms = 20000) => {
        const end = performance.now() + ms;
        while (!check() && performance.now() < end) await sleep(50);
        return check();
      };
      // color of one pixel as [r,g,b,a]; u,v go from 0 to 1 like in the app (v up)
      window.pixel = (ctx, u, v) => [
        ...ctx.getImageData(Math.round(u * surf.pxW), Math.round((1 - v) * surf.pxH), 1, 1).data,
      ];
      window.dab = (u, v, n = 10) => {
        for (let i = 0; i < n; i++) paintAt({ u, v: v + i * 0.005, pressure: 1, angle: 0 }, 1 / 60);
        endStroke();
      };
    });
  };
  await page.goto(url);
  await ready();
  return {
    page,
    context,
    async reload() {
      await page.reload();
      await ready();
    },
  };
}
module.exports = { openApp, REPO };
