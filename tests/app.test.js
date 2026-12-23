'use strict';
// app.test.js — The basics: the app starts, every world and menu tab works, and it opens without internet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { openApp, REPO } = require('./helpers');

test('every js file is listed in index.html', () => {
  const html = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
  for (const f of fs.readdirSync(path.join(REPO, 'js')))
    assert.ok(html.includes(`'${f.replace('.js', '')}'`), `js/${f} is missing from FILES in index.html`);
});

test('every test file is listed in the GitHub workflow', () => {
  const yml = fs.readFileSync(path.join(REPO, '.github/workflows/tests.yml'), 'utf8');
  const listed = yml.match(/part: \[(.*)\]/)[1].split(', ');
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js'));
  assert.deepEqual(files.map((f) => f.replace('.test.js', '')).sort(), listed.sort());
});

test('every menu tab draws', async (t) => {
  const app = await openApp(t);
  const bad = await app.page.evaluate(() => {
    const out = [];
    for (const [id] of TABS) {
      S.tab = id;
      try {
        drawPanel();
      } catch (e) {
        out.push(id + ': ' + e.message);
      }
    }
    return out;
  });
  assert.deepEqual(bad, []);
});

test('every world loads, and visiting them does not leak memory', async (t) => {
  const app = await openApp(t);
  const [first, second] = await app.page.evaluate(async () => {
    const tour = async () => {
      for (const [k] of ROOMS) {
        gotoRoom(k);
        await until(() => roomGroup.visible);
        await wait(80);
      }
      gotoRoom('studio');
      await until(() => roomGroup.visible);
      await wait(400);
      return renderer.info.memory.geometries;
    };
    return [await tour(), await tour()];
  });
  assert.ok(second <= first + 2, `3D shapes in memory grew from ${first} to ${second}`);
});

test('opens without internet after the first visit', async (t) => {
  const app = await openApp(t);
  await app.page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await app.page.waitForTimeout(500);
  await app.reload(); // this visit goes through the service worker and fills its cache
  await app.page.waitForTimeout(1500);
  await app.context.setOffline(true);
  await app.reload();
  assert.ok(await app.page.evaluate(() => renderer.info.render.frame > 0));
});
