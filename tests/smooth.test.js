'use strict';
// smooth.test.js — The shortcuts that keep things smooth must show exactly the same picture as doing it the slow way.
const test = require('node:test');
const assert = require('node:assert/strict');
const { openApp } = require('./helpers');

// Reads a texture back from the graphics chip and returns the biggest difference with the canvas it came from.
const textureError = (tex, canvas) => {
  const gl = renderer.getContext(),
    fb = gl.createFramebuffer(),
    { width: W, height: H } = canvas,
    got = new Uint8Array(W * H * 4),
    want = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const t = renderer.properties.get(tex).__webglTexture;
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, got);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  renderer.resetState();
  let max = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W * 4; x++)
      max = Math.max(max, Math.abs(got[(H - 1 - y) * W * 4 + x] - want[y * W * 4 + x]));
  return max;
};
const start = async (t) => {
  const app = await openApp(t);
  await app.page.evaluate(
    `window.textureError=${textureError.toString()};renderer.setAnimationLoop(null);tourEnd();`,
  );
  return app.page;
};

test('a big mural arrives in strips, complete, even if you paint meanwhile', async (t) => {
  const page = await start(t);
  const r = await page.evaluate(() => {
    S.canvasKey = 'mural';
    createSurface();
    uploadSurface();
    const small = surfMat.uniforms.map.value !== surf.tex;
    S.color = '#d02020';
    S.sizeM = 0.3;
    dab(0.5, 0.9, 20);
    dab(0.5, 0.1, 20);
    let frames = 1;
    while (surf.strip != null && ++frames < 50) uploadSurface();
    const sharp = surfMat.uniforms.map.value === surf.tex,
      first = textureError(surf.tex, surf.disp);
    clearSurface();
    uploadSurface();
    while (surf.strip != null) uploadSurface();
    return { small, sharp, frames, first, cleared: textureError(surf.tex, surf.disp) };
  });
  assert.ok(r.small && r.sharp, 'a small preview first, then the sharp one');
  assert.ok(r.frames > 4 && r.frames < 15, r.frames + ' frames');
  assert.ok(r.first <= 1 && r.cleared <= 1, JSON.stringify(r));
});

test('dragging a big piece ends up exactly like moving it the slow way', async (t) => {
  const page = await start(t);
  const r = await page.evaluate(() => {
    S.canvasKey = 'mural';
    const run = (slow) => {
      createSurface();
      setBrush('round');
      S.color = '#d02020';
      S.sizeM = 0.3;
      dab(0.35, 0.5, 30);
      setBrush('lasso');
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        paintAt({ u: 0.4 + Math.cos(a) * 0.2, v: 0.5 + Math.sin(a) * 0.3 }, 1 / 60);
      }
      endStroke();
      const before = [SEL.piece.x, SEL.piece.y];
      let floated = false;
      if (slow) editPiece((p) => (p.x += 0.2 * surf.pxW));
      else {
        for (let i = 0; i <= 10; i++) paintAt({ u: 0.4 + i * 0.02, v: 0.5 }, 1 / 60);
        floated = floater.visible;
        endStroke();
      }
      return {
        floated,
        hidden: !floater.visible,
        moved: Math.round(SEL.piece.x - before[0]) === Math.round(0.2 * surf.pxW),
        data: surf.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data,
      };
    };
    const slow = run(true),
      fast = run(false);
    let diff = 0;
    for (let i = 0; i < slow.data.length; i++) diff = Math.max(diff, Math.abs(slow.data[i] - fast.data[i]));
    // switching tools in the middle of a drag must not lose the piece
    paintAt({ u: 0.6, v: 0.5 }, 1 / 60);
    paintAt({ u: 0.62, v: 0.5 }, 1 / 60);
    const up = floater.visible;
    setBrush('round');
    selectTick();
    const safe =
      !floater.visible && pixel(surf.ctx, 0.57, 0.52)[0] > 150 && pixel(surf.ctx, 0.57, 0.52)[1] < 100;
    return { floated: fast.floated, hidden: fast.hidden, moved: fast.moved, diff, up, safe };
  });
  assert.ok(r.floated && r.hidden && r.moved && r.up && r.safe, JSON.stringify(r));
  assert.ok(r.diff <= 2, 'biggest difference: ' + r.diff);
});

test('pointing around the menu leaves the same picture as redrawing all of it', async (t) => {
  const page = await start(t);
  const worst = await page.evaluate(() => {
    let chipError = 0,
      odd = 0;
    // Reading a canvas back a few times makes the browser draw it with the processor from then on, which rounds
    // corners slightly differently. Get that over with first, so both pictures are drawn the same way.
    for (let i = 0; i < 6; i++) {
      drawPanel();
      P.c.getContext('2d').getImageData(0, 0, 1024, 832);
    }
    const where = {}; // tab and spot → how many pixels differ, and by how much at most
    for (const tab of ['paint', 'create', 'sculpt', 'settings']) {
      S.tab = tab;
      P.dirty = true;
      P.toast = null;
      refreshPanel();
      renderer.initTexture(panelTex);
      const version = panelTex.version;
      for (const r of P.regions.slice().filter((_, i) => i % 3 === 0)) {
        panelHover(r.x + r.w / 2, r.y + r.h / 2);
        refreshPanel();
        renderer.initTexture(panelTex);
      }
      if (tab === 'create' && panelTex.version !== version) return 'the whole menu was sent';
      const partly = P.c.getContext('2d').getImageData(0, 0, 1024, 832).data,
        chip = textureError(panelTex, P.c);
      drawPanel();
      const all = P.c.getContext('2d').getImageData(0, 0, 1024, 832).data;
      for (let i = 0; i < all.length; i++) {
        const e = Math.abs(all[i] - partly[i]);
        if (e <= 3) continue;
        odd++;
        const k = tab + ' ' + (((i >> 2) % 1024) >> 6) * 64 + ',' + ((i >> 12) >> 5) * 32;
        const w = (where[k] = where[k] || [0, 0]);
        w[0]++;
        w[1] = Math.max(w[1], e);
      }
      chipError = Math.max(chipError, chip);
    }
    return { chipError, odd, where };
  });
  // a few corner pixels may be rounded differently where the redrawn part ends
  assert.ok(worst.chipError <= 1 && worst.odd < 400, JSON.stringify(worst));
});

test('world lighting looks like the normal lighting, also with the work lamp and fire', async (t) => {
  const page = await start(t);
  const r = await page.evaluate(() => {
    const slow = fastLights,
      gl = renderer.getContext();
    panelMesh.visible = false;
    const shot = (setup) => {
      let a = 7;
      Math.random = () => (a = (a * 16807) % 2147483647) / 2147483647;
      THREE.MathUtils.generateUUID = () => 'x' + a++;
      setup();
      scene.updateMatrixWorld();
      fastLightTick();
      renderer.render(scene, camera);
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight,
        d = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
      return d;
    };
    const out = {};
    const compare = (name, room, setup = () => {}) => {
      const pics = [false, true].map((fast) =>
        shot(() => {
          fastLights = fast ? slow : () => {};
          S.room = '';
          buildRoom(room);
          roomGroup.visible = true;
          setup();
        }),
      );
      let far = 0;
      for (let i = 0; i < pics[0].length; i++) if (Math.abs(pics[0][i] - pics[1][i]) > 20) far++;
      out[name] = far / pics[0].length;
    };
    compare('studio', 'studio');
    compare('spain', 'spain');
    compare('campfire', 'backyard');
    compare('lamp', 'studio', () => {
      S.set.lamp = true;
      applyLight();
    });
    S.set.lamp = false;
    compare('fire', 'studio', () => {
      fireLight.intensity = 6;
      applyLight();
    });
    return out;
  });
  for (const k in r) assert.ok(r[k] < 0.005, `${k}: ${(r[k] * 100).toFixed(2)}% of the picture differs`);
});

test('a mural picked in the menu is prepared bit by bit and comes out the same', async (t) => {
  const page = await start(t);
  const r = await page.evaluate(() => {
    const data = () => surf.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
    S.canvasKey = 'mural';
    S.surfaceKey = 'brick';
    createSurface();
    const direct = data();
    S.canvasKey = 'medium';
    S.surfaceKey = 'canvas';
    createSurface();
    let done = 0,
      frames = 0;
    newCanvas('mural', 'brick', () => done++);
    const oldStays = S.canvasKey === 'medium' && surf.w < 1;
    while (paperJob && ++frames < 1000) paperTick();
    const sliced = data(),
      same = direct.length === sliced.length && direct.every((v, i) => v === sliced[i]);
    // opening something else in the meantime cancels it
    newCanvas('mural', 'concrete', () => done++);
    createSurface();
    paperTick();
    return { oldStays, done, frames, same, cancelled: !paperJob && S.surfaceKey === 'brick' };
  });
  assert.ok(r.oldStays && r.done === 1 && r.frames > 2 && r.same && r.cancelled, JSON.stringify(r));
});
