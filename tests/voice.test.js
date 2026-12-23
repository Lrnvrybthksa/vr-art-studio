'use strict';
// voice.test.js — Two browsers in one room: joining, sharing a lasso move, and voice chat with a pretend microphone.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { PeerServer } = require('peer');
const { openApp } = require('./helpers');

test('friends see each other’s edits and hear each other only when a mic is on', async (t) => {
  // our own small "phone book" server instead of the public one, so the test needs no internet
  const server = await new Promise((ok) =>
    PeerServer({ port: 0, host: '127.0.0.1', path: '/' }, (s) => ok(s)),
  );
  t.after(() => server.close());
  const port = server.address().port;
  const host = await openApp(t),
    guest = await openApp(t);
  for (const { page } of [host, guest]) {
    await page.addScriptTag({ path: path.join(__dirname, '../node_modules/peerjs/dist/peerjs.min.js') });
    await page.evaluate((port) => {
      const Real = window.peerjs.Peer,
        opts = { host: '127.0.0.1', port, path: '/', config: { iceServers: [] } };
      window.__Peer = function (id) {
        return typeof id === 'string' ? new Real(id, opts) : new Real(opts);
      };
    }, port);
  }
  const waitFor = (app, fn) => app.page.waitForFunction(fn, null, { timeout: 20000, polling: 100 });
  // sound coming in, measured with the browser's own meter
  const loudness = (app) =>
    app.page.evaluate(async () => {
      const a = new AudioContext(),
        meter = a.createAnalyser(),
        d = new Float32Array(meter.fftSize);
      a.createMediaStreamSource(voiceAudio.srcObject).connect(meter);
      let max = 0;
      for (let i = 0; i < 30; i++) {
        await wait(100);
        meter.getFloatTimeDomainData(d);
        max = Math.max(max, ...d.map(Math.abs));
      }
      a.close();
      return max;
    });

  await host.page.evaluate(() => mpHost());
  await waitFor(host, () => MP.code);
  const code = await host.page.evaluate(() => MP.code);
  await guest.page.evaluate((c) => {
    MP.entry = c;
    mpJoin();
  }, code);
  await waitFor(host, () => MP.conn && MP.conn.open);
  await waitFor(guest, () => MP.conn && MP.conn.open);
  await new Promise((r) => setTimeout(r, 1500)); // the canvas is copied over first

  await host.page.evaluate(() => {
    TEXT.str = 'HI';
    TEXT.size = 0.3;
    TEXT.font = 0;
    setColor('#d02020');
    setBrush('text');
    paintAt({ u: 0.5, v: 0.5 }, 1 / 60);
    endStroke();
  });
  await waitFor(guest, () => {
    const d = surf.L0.ctx.getImageData(0, 0, surf.pxW, surf.pxH).data;
    let red = 0;
    for (let i = 0; i < d.length; i += 40) if (d[i] > 150 && d[i + 1] < 100) red++;
    return red > 100;
  });

  await host.page.evaluate(() => voiceStart());
  await waitFor(guest, () => VOICE.hearing);
  const oneWay = {
    host: await host.page.evaluate(() => [VOICE.on, VOICE.hearing]),
    guest: await guest.page.evaluate(() => [VOICE.on, VOICE.hearing]),
  };
  assert.deepEqual(
    oneWay,
    { host: [true, false], guest: [false, true] },
    'one mic on does not turn on the other',
  );
  assert.ok((await loudness(guest)) > 0.01, 'the guest hears the host');
  await host.page.evaluate(() => voiceMute(true));
  await new Promise((r) => setTimeout(r, 1000));
  assert.ok((await loudness(guest)) < 0.001, 'muted means silent');

  await guest.page.evaluate(() => voiceStart());
  await waitFor(host, () => VOICE.hearing);

  await guest.page.evaluate(() => mpLeave());
  await waitFor(host, () => !MP.conn);
  const after = (app) => app.page.evaluate(() => [VOICE.on, VOICE.hearing, !!VOICE.stream]);
  assert.deepEqual(await after(host), [false, false, false], 'the mic turns off when the friend leaves');
  assert.deepEqual(await after(guest), [false, false, false]);
});
