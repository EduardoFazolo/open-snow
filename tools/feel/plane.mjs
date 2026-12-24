/** An endless even slope, to see the board and nothing else. */
export const plane = (deg, groomed = 1, shape = () => 0) => {
  const k = Math.tan((deg * Math.PI) / 180),
    h = (x, z) => k * z + shape(-z),
    g = {
      s: {},
      sample(x, z) {
        return Object.assign(this.s, { y: h(x, z), gx: 0, gz: k - (shape(-z + 1e-4) - shape(-z)) / 1e-4 });
      },
      height: h,
      normal(x, z, o) {
        return o.set(0, 1, -g.sample(x, z).gz).normalize();
      },
      surface: (x, z, c) => (c === 0 ? groomed : 0),
    };
  return g;
};
