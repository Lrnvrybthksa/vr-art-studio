'use strict';
// backup.test.js — A backup brings everything back, and loading one never replaces what you have.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

const helpers = () => {
  tourEnd();
  window.fill = (color) => {
    surf.ctx.fillStyle = color;
    surf.ctx.fillRect(0, 0, surf.pxW, surf.pxH);
    surf.full = true;
    uploadSurface();
  };
  window.colorOf = async (blob) => {
    const b = await createImageBitmap(blob),
      c = mkCanvas(b.width, b.height);
    c.getContext('2d').drawImage(b, 0, 0);
    return [
      ...c
        .getContext('2d')
        .getImageData(b.width / 2, b.height / 2, 1, 1)
        .data.slice(0, 3),
    ].join();
  };
};

test('empty device + backup = everything back; again = nothing twice; broken files change nothing', async (t) => {
  const { page, reload } = await openApp(t);
  await page.evaluate(helpers);
  // make some art, back it up, then empty the device
  const file = await page.evaluate(async () => {
    fill('#ff0000');
    await savePiece('new');
    fill('#00ff00'); // not saved as a piece: only on the canvas
    await loadWallPhoto(await canvasBlob(mkCanvas(60, 40)));
    gotoRoom('city');
    const shop = WALLS.find((w) => w.id === 'shop');
    visitWall(shop);
    await until(() => CITY.wall === shop && !CITY.next, 20000);
    fill('#0000ff');
    Object.assign(wallProgress(shop), { done: true, star: true, tools: ['round'], colors: ['#0000ff'] });
    saveCity();
    const b = await makeBackup();
    for (const s of BACKUP_STORES) await DB.req(s, 'readwrite', (q) => q.clear());
    autosaveNow = async () => {}; // so leaving the page doesn't save anything again
    localStorage.clear();
    store.set('tourDone', true);
    return [...new Uint8Array(await b.arrayBuffer())];
  });
  await reload();
  await page.evaluate(helpers);
  const load = (bytes) =>
    page.evaluate(async (list) => {
      await until(() => AUTO.ready);
      const r = await mergeBackup(await readBackup(new Blob([new Uint8Array(list)])));
      const pieces = await DB.all(),
        out = { ...r, names: pieces.map((p) => p.name).sort(), colors: [] };
      for (const p of pieces) out.colors.push(await colorOf(p.png));
      out.colors.sort();
      out.photos = (await DB.allRefs()).length;
      const wall = await DB.req('autosave', 'readonly', (s) => s.get('city_shop'));
      out.wall = wall && (await colorOf(wall.layers[0].png));
      out.star = wallProgress(WALLS[0]).star;
      return out;
    }, bytes);
  const first = await load(file);
  assert.equal(first.failed, 0);
  assert.deepEqual(first.names, ['Canvas from backup', 'Piece 1']);
  assert.deepEqual(first.colors, ['0,255,0', '255,0,0']);
  assert.deepEqual([first.photos, first.wall, first.star], [1, '0,0,255', true]);
  const second = await load(file);
  assert.deepEqual([second.added, second.names.length, second.photos], [0, 2, 1]);

  const broken = await page.evaluate(async (list) => {
    const tries = [list.slice(0, -5), [1, 2, 3], list.slice(0, 40), [...list, 0]],
      out = [];
    for (const b of tries)
      out.push(
        await readBackup(new Blob([new Uint8Array(b)])).then(
          () => 'accepted',
          () => 'refused',
        ),
      );
    return out;
  }, file);
  assert.deepEqual(broken, ['refused', 'refused', 'refused', 'refused']);
});

test('loading keeps your newer version and the canvas you are painting', async (t) => {
  const { page } = await openApp(t);
  await page.evaluate(helpers);
  const loaded = page.waitForEvent('load');
  await page.evaluate(async () => {
    fill('#ff0000');
    await savePiece('new');
    const b = await makeBackup();
    fill('#ffff00');
    await savePiece('update'); // changed after the backup
    fill('#00ffff'); // on the canvas now
    S.set.autosave = false;
    await loadBackup(b);
    window.waits = !BACKUP.busy; // refuses without autosave
    if (!waits) throw new Error('should have refused');
    S.set.autosave = true;
    loadBackup(b); // restarts the app
  });
  await loaded;
  await page.waitForFunction(() => typeof clock !== 'undefined' && AUTO.ready);
  await page.evaluate(helpers);
  const r = await page.evaluate(async () => {
    const out = {};
    for (const p of await DB.all()) out[p.name] = await colorOf(p.png);
    return {
      out,
      now: [...surf.ctx.getImageData(50, 50, 1, 1).data.slice(0, 3)].join(),
      note: store.get('note', null),
    };
  });
  assert.equal(r.out['Piece 1'], '255,255,0');
  assert.equal(r.out['Piece 1 (backup)'], '255,0,0');
  assert.equal(r.now, '0,255,255');
  assert.equal(r.note, null, 'the message was shown once');
});
