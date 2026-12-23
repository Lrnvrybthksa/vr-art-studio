'use strict';
// upload.js — Sending pictures to the graphics chip in small pieces. Sending a whole big picture makes everything
// wait for it; usually only a small part changed.

// Send just one rectangle of a canvas to its texture. Returns false if the texture isn't on the graphics chip yet.
let slowUpload = false;
function uploadRect(tex, canvas, x, y, w, h) {
  const props = renderer.properties.get(tex),
    H = canvas.height;
  if (!props.__webglTexture || props.__version !== tex.version) return false;
  const gl = renderer.getContext();
  renderer.state.bindTexture(gl.TEXTURE_2D, props.__webglTexture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  // WebGL2 reads the rectangle straight from the canvas (no copy, nothing for the garbage collector to clean up).
  // The canvas is flipped first, so the rows to skip are counted from the bottom.
  if (!slowUpload) {
    try {
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, H - (y + h));
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, H - (y + h), w, h, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    } catch (e) {
      slowUpload = true;
    } finally {
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    }
  }
  if (slowUpload) {
    const part = canvas.getContext('2d').getImageData(x, y, w, h);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, H - (y + h), w, h, gl.RGBA, gl.UNSIGNED_BYTE, part);
  }
  return true;
}
// Rebuild the smaller copies of a texture that are used when you see it from further away.
function rebuildMips(tex) {
  const props = renderer.properties.get(tex);
  if (!props.__webglTexture) return;
  const gl = renderer.getContext();
  renderer.state.bindTexture(gl.TEXTURE_2D, props.__webglTexture);
  gl.generateMipmap(gl.TEXTURE_2D);
}
// Reserve room for a picture on the graphics chip without sending it yet.
function reserveTexture(tex) {
  tex.source.dataReady = false;
  tex.needsUpdate = true;
  // three.js would also build the smaller copies now, from an empty picture; skip that, uploadStrip() does it at the end
  const gl = renderer.getContext();
  gl.generateMipmap = () => {};
  renderer.initTexture(tex);
  delete gl.generateMipmap;
  tex.source.dataReady = true;
}
