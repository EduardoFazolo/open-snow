// Straight-down picture of many small triangles with a depth test. Every corner: x y z, then K numbers to carry along.
#include <math.h>
void raster(int W, int H, int K, long n, const float *v, float *z, float *out) {
  int S = 3 + K;
  for (long t = 0; t < n; t++) {
    const float *a = v + t * 3 * S, *b = a + S, *c = b + S;
    float d = (b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0]);
    if (fabsf(d) < 1e-9f) continue;
    int x0 = (int)floorf(fminf(a[0], fminf(b[0], c[0]))), x1 = (int)ceilf(fmaxf(a[0], fmaxf(b[0], c[0])));
    int y0 = (int)floorf(fminf(a[1], fminf(b[1], c[1]))), y1 = (int)ceilf(fmaxf(a[1], fmaxf(b[1], c[1])));
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > W) x1 = W; if (y1 > H) y1 = H;
    for (int y = y0; y < y1; y++) for (int x = x0; x < x1; x++) {
      float px = x + .5f, py = y + .5f;
      float u = ((px-a[0])*(c[1]-a[1]) - (py-a[1])*(c[0]-a[0])) / d, w = ((b[0]-a[0])*(py-a[1]) - (b[1]-a[1])*(px-a[0])) / d;
      if (u < 0 || w < 0 || u + w > 1) continue;
      float q = 1 - u - w, h = a[2]*q + b[2]*u + c[2]*w; long i = (long)y * W + x;
      if (h <= z[i]) continue;
      z[i] = h; for (int k = 0; k < K; k++) out[i*K+k] = a[3+k]*q + b[3+k]*u + c[3+k]*w;
    }
  }
}
