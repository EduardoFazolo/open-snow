// The little that is needed of WebGL2: a program with its numbers by name, a texture, a picture to draw into.
export const ROOT = 131072, // metres: all of the land is one square, tools/map/lib.py cuts it into tiles
  CELLS = 256, // heights across a tile
  EXTRA = 4, // and beyond its edge
  WIDE = CELLS + 2 * EXTRA + 1,
  CURVE = 14800000; // how the earth bends away: metres below = distance squared / CURVE
export function program(gl, vs, fs, at = {}) {
  const p = gl.createProgram(),
    head = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp usampler2D;\n';
  for (const [kind, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(kind);
    gl.shaderSource(s, head + text);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  for (const [name, i] of Object.entries(at)) gl.bindAttribLocation(p, i, name);
  gl.linkProgram(p);
  const u = {};
  return {
    /** Ready to be drawn with. Asked for only when it is needed, so all programs are made side by side. */
    use() {
      if (!p.ok) {
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(p), ...gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s))].filter(Boolean).join('\n'));
        p.ok = true;
        for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i-- > 0; ) {
          const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
          u[name] = gl.getUniformLocation(p, name);
        }
      }
      gl.useProgram(p);
      return u;
    },
  };
}
export function texture(gl, { smooth, mips, repeat } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  const edge = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, edge);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, edge);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, smooth ? gl.LINEAR : gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : smooth ? gl.LINEAR : gl.NEAREST);
  return t;
}
/** Which texture stands in which place. */
export function bind(gl, place, t) {
  gl.activeTexture(gl.TEXTURE0 + place);
  gl.bindTexture(gl.TEXTURE_2D, t);
}
