'use strict';
// create.js — The Create menu tab: lasso, text (with its own keyboard), color picker, tracing and 3D export.

const KEY_ROWS = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
function drawCreateTab() {
  const tool = (id, x, name, sub, onClick) =>
    button(id, x, 82, 318, 58, name, onClick, {
      active: S.mode === 'paint' && S.brush === id,
      sub,
      font: 22,
      subFont: 15,
    });
  tool('lasso', 24, '✂ Lasso', 'circle a part, then move it', () => {
    setBrush('lasso');
    toast('Lasso: draw around the part you want to move');
  });
  tool('text', 353, 'T  Text', 'press on the canvas to place it', () => setBrush('text'));
  tool('pick', 682, '◉ Color picker', 'from the canvas or your photo', pickStart);

  const p = activePiece();
  if (p) {
    slider(
      'selS',
      200,
      148,
      280,
      'Size',
      Math.round(p.s * 100) + '%',
      Math.log(p.s / 0.1) / Math.log(80),
      (u) => editPiece((q) => (q.s = 0.1 * Math.pow(80, u))),
    );
    const deg = Math.round((p.rot * 180) / Math.PI);
    slider(
      'selR',
      690,
      148,
      310,
      'Turn',
      deg + '°',
      deg / 360 + 0.5,
      (u) =>
        editPiece((q) => {
          const d = Math.round((u - 0.5) * 360);
          // easy to land on straight, quarter and half turns
          const near = Math.round(d / 45) * 45;
          q.rot = ((Math.abs(d - near) < 5 ? near : d) * Math.PI) / 180;
        }),
      510,
    );
    [
      ['Copy', duplicatePiece],
      ['Flip', () => editPiece((q) => (q.flip = !q.flip))],
      ['Delete', deletePiece],
      ['Done', dropPiece],
    ].forEach(([n, f], i) =>
      button('sel_' + n, 24 + i * 247, 200, 235, 44, n, f, { font: 19, danger: n === 'Delete' }),
    );
  } else
    wrap(
      'Lasso a part of your painting or place some text, and the size, turn, copy and flip buttons show up here. It works on the layer you are painting on.',
      24,
      178,
      970,
      26,
      18,
      '#a9a59c',
    );

  // text box + keyboard
  const t = TEXT;
  pc.fillStyle = '#0f1115';
  rr(pc, 24, 258, 800, 50, 10);
  pc.fill();
  if (t.typing) {
    pc.lineWidth = 3;
    pc.strokeStyle = '#f2b544';
    pc.stroke();
  }
  pc.save();
  pc.beginPath();
  pc.rect(30, 258, 788, 50);
  pc.clip();
  pc.font = `${TEXT_FONTS[t.font][1]} 26px ${TEXT_FONTS[t.font][2]}`;
  pc.textAlign = 'left';
  pc.textBaseline = 'middle';
  pc.fillStyle = t.str ? '#fff' : '#6d6a63';
  pc.fillText(t.str + (t.typing ? '|' : '') || 'Your name, a title…', 42, 284);
  pc.restore();
  R('tbox', 24, 258, 800, 50, () => {
    t.typing = !renderer.xr.isPresenting && !t.typing;
    if (t.typing) toast('Type on your keyboard · Enter when done');
  });
  button(
    'tclr',
    836,
    258,
    164,
    50,
    'Clear',
    () => {
      t.str = '';
      textChanged();
    },
    { font: 19 },
  );
  TEXT_FONTS.forEach(([n], i) =>
    button(
      'tf_' + i,
      24 + i * 112,
      318,
      106,
      42,
      n,
      () => {
        t.font = i;
        textChanged();
      },
      { active: t.font === i, font: 16 },
    ),
  );
  slider(
    'tsz',
    760,
    318,
    240,
    'Height',
    fmtSize(t.size),
    Math.log(t.size / 0.01) / Math.log(100),
    (u) => {
      t.size = 0.01 * Math.pow(100, u);
      textChanged();
    },
    594,
  );
  const key = (id, x, y, w, face, onClick, o = {}) =>
    button('k_' + id, x, y, w, 46, face, onClick, { font: 22, ...o });
  KEY_ROWS.forEach((row, r) => {
    const x0 = 24 + [0, 0, 40, 124][r];
    [...row].forEach((ch, i) => {
      const c = t.caps ? ch.toUpperCase() : ch;
      key(ch, x0 + i * 84, 370 + r * 52, 78, c, () => {
        typeKey(c);
        t.caps = false;
      });
    });
  });
  key('caps', 24, 526, 118, '⇧', () => (t.caps = !t.caps), { active: t.caps });
  key('back', 868, 370, 132, '⌫', () => typeKey('back'));
  ['.', ',', "'", '!'].forEach((c, i) =>
    key('p' + i, 868 + (i % 2) * 69, 422 + (i >> 1) * 52, 63, c, () => typeKey(c)),
  );
  key('space', 740, 526, 260, 'space', () => {
    typeKey(' ');
    t.caps = true;
  });

  button('trace', 24, 592, 482, 54, S.layer.on ? '📷 Tracing: ON' : '📷 Trace my photo', startTracing, {
    active: S.layer.on,
    font: 20,
    sub: 'photo see-through on top, you draw on your own layer',
    subFont: 15,
  });
  button('phput', 518, 592, 482, 54, '📷 Put my photo in the painting', placePhoto, {
    font: 20,
    sub: 'becomes part of this layer · move and resize it',
    subFont: 15,
  });
  label('Save 3D (.glb)', 24, 690, 20, '#ece9e2');
  [
    ['air', 'Air painting'],
    ['clay', 'Sculpture'],
    ['both', 'Both together'],
  ].forEach(([k, n], i) =>
    button('glb_' + k, 200 + i * 270, 660, 260, 48, n, () => exportGLB(k), { font: 19, sound: 'none' }),
  );
}
