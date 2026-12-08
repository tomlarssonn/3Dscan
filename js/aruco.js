// Small ArUco (5x5) marker detector + mat pose, plain JS, no dependencies.
// Works on a grey Uint8Array image. Used for live guidance only; the PC script does the precise work.
(function (root) {
  'use strict';

  function integral(g, w, h) {
    const I = new Uint32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let s = 0; const ro = (y + 1) * (w + 1), rp = y * (w + 1), gi = y * w;
      for (let x = 0; x < w; x++) { s += g[gi + x]; I[ro + x + 1] = I[rp + x + 1] + s; }
    }
    return I;
  }

  // dark = 1 where pixel is clearly darker than its neighbourhood
  function threshold(g, w, h, r, C) {
    const I = integral(g, w, h), W = w + 1, out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
        const n = (x1 - x0) * (y1 - y0);
        if (g[y * w + x] * n < s - C * n) out[y * w + x] = 1;
      }
    }
    return out;
  }

  function components(bin, w, h, minA, maxA) {
    const lab = new Int32Array(w * h), comps = [], stack = new Int32Array(w * h);
    let next = 0;
    for (let i = 0; i < w * h; i++) {
      if (!bin[i] || lab[i]) continue;
      next++; let sp = 0; stack[sp++] = i; lab[i] = next;
      let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      while (sp) {
        const p = stack[--sp], x = p % w, y = (p / w) | 0; n++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && bin[p - 1] && !lab[p - 1]) { lab[p - 1] = next; stack[sp++] = p - 1; }
        if (x < w - 1 && bin[p + 1] && !lab[p + 1]) { lab[p + 1] = next; stack[sp++] = p + 1; }
        if (y > 0 && bin[p - w] && !lab[p - w]) { lab[p - w] = next; stack[sp++] = p - w; }
        if (y < h - 1 && bin[p + w] && !lab[p + w]) { lab[p + w] = next; stack[sp++] = p + w; }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
      if (n >= minA && n <= maxA && bw >= 8 && bh >= 8 && bw < 6 * bh && bh < 6 * bw && x0 > 0 && y0 > 0 && x1 < w - 1 && y1 < h - 1)
        comps.push({ l: next, n, x0, x1, y0, y1 });
    }
    return { lab, comps };
  }

  function boundary(lab, w, c) {
    const pts = [];
    for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) {
      const p = y * w + x;
      if (lab[p] !== c.l) continue;
      if (lab[p - 1] !== c.l || lab[p + 1] !== c.l || lab[p - w] !== c.l || lab[p + w] !== c.l) pts.push(x + 0.5, y + 0.5);
    }
    return pts;
  }

  function quadFrom(pts) {
    const n = pts.length / 2; let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += pts[2 * i]; cy += pts[2 * i + 1]; }
    cx /= n; cy /= n;
    const far = (fx, fy) => { let b = -1, bd = -1; for (let i = 0; i < n; i++) { const d = (pts[2*i]-fx)**2 + (pts[2*i+1]-fy)**2; if (d > bd) { bd = d; b = i; } } return b; };
    const a = far(cx, cy), b = far(pts[2*a], pts[2*a+1]);
    const ax = pts[2*a], ay = pts[2*a+1], bx = pts[2*b], by = pts[2*b+1];
    let c = -1, d = -1, cmax = 0, dmin = 0;
    for (let i = 0; i < n; i++) {
      const s = (bx - ax) * (pts[2*i+1] - ay) - (by - ay) * (pts[2*i] - ax);
      if (s > cmax) { cmax = s; c = i; } if (s < dmin) { dmin = s; d = i; }
    }
    if (c < 0 || d < 0) return null;
    let q = [a, c, b, d].map(i => [pts[2*i], pts[2*i+1]]);
    // clockwise on screen (y down): signed area > 0
    if (area(q) < 0) q = [q[0], q[3], q[2], q[1]];
    return refine(q, pts);
  }

  function area(q) { let s = 0; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; s += p[0] * r[1] - r[0] * p[1]; } return s / 2; }

  // fit a line to the boundary points near each side, intersect neighbours -> better corners
  function refine(q, pts) {
    const n = pts.length / 2, lines = [];
    for (let s = 0; s < 4; s++) {
      const p = q[s], r = q[(s + 1) % 4], dx = r[0] - p[0], dy = r[1] - p[1], L = Math.hypot(dx, dy);
      if (L < 4) return null;
      const ux = dx / L, uy = dy / L;
      let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, k = 0;
      for (let i = 0; i < n; i++) {
        const x = pts[2*i], y = pts[2*i+1], t = (x - p[0]) * ux + (y - p[1]) * uy;
        if (t < 0.12 * L || t > 0.88 * L) continue;
        if (Math.abs(-(x - p[0]) * uy + (y - p[1]) * ux) > 2.5) continue;
        sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; k++;
      }
      if (k < 4) { lines.push(lineThrough(p, r)); continue; }
      const mx = sx / k, my = sy / k, cxx = sxx / k - mx * mx, cyy = syy / k - my * my, cxy = sxy / k - mx * my;
      const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), dirx = Math.cos(th), diry = Math.sin(th);
      lines.push([-diry, dirx, diry * mx - dirx * my]); // a x + b y + c = 0
    }
    const out = [];
    for (let s = 0; s < 4; s++) {
      const l1 = lines[(s + 3) % 4], l2 = lines[s];
      const det = l1[0] * l2[1] - l2[0] * l1[1];
      if (Math.abs(det) < 1e-9) return null;
      const x = (l1[1] * l2[2] - l2[1] * l1[2]) / det, y = (l2[0] * l1[2] - l1[0] * l2[2]) / det;
      if (Math.hypot(x - q[s][0], y - q[s][1]) > 6) out.push(q[s]); else out.push([x, y]);
    }
    return out;
  }
  function lineThrough(p, r) { const a = r[1] - p[1], b = p[0] - r[0]; return [a, b, -(a * p[0] + b * p[1])]; }

  // homography from 4+ point pairs (src -> dst), normalised DLT solved by Gauss on the 8x8 normal equations
  function homography(src, dst) {
    const norm = (P) => {
      let mx = 0, my = 0; for (const p of P) { mx += p[0]; my += p[1]; } mx /= P.length; my /= P.length;
      let d = 0; for (const p of P) d += Math.hypot(p[0] - mx, p[1] - my); d = d / P.length || 1;
      const s = Math.SQRT2 / d; return [s, mx, my];
    };
    const [s1, a1, b1] = norm(src), [s2, a2, b2] = norm(dst);
    const A = Array.from({ length: 8 }, () => new Float64Array(9));
    for (let i = 0; i < src.length; i++) {
      const x = (src[i][0] - a1) * s1, y = (src[i][1] - b1) * s1, u = (dst[i][0] - a2) * s2, v = (dst[i][1] - b2) * s2;
      const r1 = [x, y, 1, 0, 0, 0, -u * x, -u * y, u], r2 = [0, 0, 0, x, y, 1, -v * x, -v * y, v];
      for (const r of [r1, r2]) for (let j = 0; j < 8; j++) { for (let k = 0; k < 8; k++) A[j][k] += r[j] * r[k]; A[j][8] += r[j] * r[8]; }
    }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      if (Math.abs(A[c][c]) < 1e-12) return null;
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    const h = []; for (let i = 0; i < 8; i++) h.push(A[i][8] / A[i][i]); h.push(1);
    // H = T2^-1 Hn T1
    const Hn = [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], h[8]]];
    const T1 = [[s1, 0, -s1 * a1], [0, s1, -s1 * b1], [0, 0, 1]];
    const T2i = [[1 / s2, 0, a2], [0, 1 / s2, b2], [0, 0, 1]];
    return mul(T2i, mul(Hn, T1));
  }
  function mul(A, B) { const C = [[0,0,0],[0,0,0],[0,0,0]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i][j] += A[i][k] * B[k][j]; return C; }
  function apply(H, x, y) { const w = H[2][0] * x + H[2][1] * y + H[2][2]; return [(H[0][0] * x + H[0][1] * y + H[0][2]) / w, (H[1][0] * x + H[1][1] * y + H[1][2]) / w]; }

  function sample(g, w, h, x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) return 128;
    const fx = x - x0, fy = y - y0, i = y0 * w + x0;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + w] * (1 - fx) + g[i + w + 1] * fx) * fy;
  }

  function popcount(v) { let c = 0; while (v) { v &= v - 1; c++; } return c; }
  function rot(bits) { // rotate 5x5 grid 90° clockwise (array of 25)
    const o = new Array(25); for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) o[c * 5 + (4 - r)] = bits[r * 5 + c]; return o;
  }
  function toInt(bits) { let v = 0; for (const b of bits) v = v * 2 + b; return v; }

  function decode(g, w, h, q, codeList) {
    const H = homography([[0, 0], [7, 0], [7, 7], [0, 7]], q);
    if (!H) return null;
    const m = new Float64Array(49);
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const p = apply(H, c + 0.5 + dx * 0.22, r + 0.5 + dy * 0.22); s += sample(g, w, h, p[0], p[1]); }
      m[r * 7 + c] = s / 9;
    }
    let mn = 255, mx = 0; for (const v of m) { if (v < mn) mn = v; if (v > mx) mx = v; }
    if (mx - mn < 25) return null;
    const t = (mn + mx) / 2;
    let border = 0;
    for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) if ((r === 0 || r === 6 || c === 0 || c === 6) && m[r * 7 + c] < t) border++;
    if (border < 22) return null;
    let bits = []; for (let r = 1; r < 6; r++) for (let c = 1; c < 6; c++) bits.push(m[r * 7 + c] > t ? 1 : 0);
    for (let k = 0; k < 4; k++) {
      const v = toInt(bits);
      for (const [id, code] of codeList) {
        if (popcount(v ^ code) <= 1) {
          // grid read with q0 at top-left; after k clockwise turns it matches: true TL is q[(4-k)%4]... see test
          const o = [0, 1, 2, 3].map(i => q[(i + 4 - k) % 4]);
          return { id, corners: o };
        }
      }
      bits = rot(bits);
    }
    return null;
  }

  function detect(g, w, h, codes) {
    const codeList = Object.entries(codes).map(([k, v]) => [+k, v]);
    const r = Math.max(5, Math.round(Math.min(w, h) / 45));
    const bin = threshold(g, w, h, r, 7);
    const { lab, comps } = components(bin, w, h, 40, w * h * 0.2);
    const found = [];
    for (const c of comps) {
      const pts = boundary(lab, w, c);
      if (pts.length < 32) continue;
      const q = quadFrom(pts);
      if (!q) continue;
      const A = area(q);
      if (A < 64 || c.n > A * 1.15 || c.n < A * 0.3) continue;
      const d = decode(g, w, h, q, codeList);
      if (d) found.push(d);
    }
    // drop duplicate ids (keep larger)
    const byId = new Map();
    for (const f of found) { const o = byId.get(f.id); if (!o || Math.abs(area(f.corners)) > Math.abs(area(o.corners))) byId.set(f.id, f); }
    return [...byId.values()];
  }

  // Mat pose from detected markers. f: focal length in px (approx). Returns camera position in the output
  // frame (mm, origin mat centre, X right, Y up the mat, Z up) plus elevation/azimuth in degrees.
  function matPose(markers, boards, w, h, f) {
    let best = null, bestN = 0;
    for (const [key, B] of Object.entries(boards)) {
      const n = markers.filter(m => m.id >= B.firstId && m.id < B.firstId + B.markers.length).length;
      if (n > bestN) { bestN = n; best = key; }
    }
    if (!best || bestN < 2) return null;
    const B = boards[best], byId = new Map(B.markers.map(m => [m.id, m.c]));
    const src = [], dst = [];
    for (const m of markers) { const c = byId.get(m.id); if (!c) continue; for (let i = 0; i < 4; i++) { src.push(c[i]); dst.push(m.corners[i]); } }
    let H = homography(src, dst);
    if (!H) return null;
    // drop markers that disagree with the others (rare false reads), then refit
    const merr = []; for (let i = 0; i < src.length; i += 4) { let e = 0; for (let k = i; k < i + 4; k++) { const p = apply(H, src[k][0], src[k][1]); e += Math.hypot(p[0] - dst[k][0], p[1] - dst[k][1]); } merr.push(e / 4); }
    const med = merr.slice().sort((a, b) => a - b)[merr.length >> 1];
    if (merr.some(e => e > 3 * med + 3)) {
      const s2 = [], d2 = [];
      merr.forEach((e, j) => { if (e <= 3 * med + 3) for (let k = 4 * j; k < 4 * j + 4; k++) { s2.push(src[k]); d2.push(dst[k]); } });
      if (s2.length < 8) return null;
      src.length = 0; dst.length = 0; src.push(...s2); dst.push(...d2);
      H = homography(src, dst); if (!H) return null;
    }
    let err = 0; for (let i = 0; i < src.length; i++) { const p = apply(H, src[i][0], src[i][1]); err += Math.hypot(p[0] - dst[i][0], p[1] - dst[i][1]); }
    err /= src.length;
    const cx = w / 2, cy = h / 2;
    // M = K^-1 H
    const M = H.map(r => r.slice());
    for (let j = 0; j < 3; j++) { M[0][j] = (H[0][j] - cx * H[2][j]) / f; M[1][j] = (H[1][j] - cy * H[2][j]) / f; }
    const c1 = [M[0][0], M[1][0], M[2][0]], c2 = [M[0][1], M[1][1], M[2][1]], c3 = [M[0][2], M[1][2], M[2][2]];
    const l = 2 / (Math.hypot(...c1) + Math.hypot(...c2));
    let r1 = c1.map(v => v * l), r2 = c2.map(v => v * l), t = c3.map(v => v * l);
    if (t[2] < 0) { r1 = r1.map(v => -v); r2 = r2.map(v => -v); t = t.map(v => -v); }
    // orthonormalise r1, r2
    const n1 = Math.hypot(...r1); r1 = r1.map(v => v / n1);
    const d = r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2]; r2 = r2.map((v, i) => v - d * r1[i]);
    const n2 = Math.hypot(...r2); r2 = r2.map(v => v / n2);
    const r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
    // camera centre in board frame: C = -R^T t, R = [r1 r2 r3] as columns
    const C = [-(r1[0] * t[0] + r1[1] * t[1] + r1[2] * t[2]), -(r2[0] * t[0] + r2[1] * t[1] + r2[2] * t[2]), -(r3[0] * t[0] + r3[1] * t[1] + r3[2] * t[2])];
    const bw = B.cols * B.square, bh = B.rows * B.square;
    const X = C[0] - bw / 2, Y = -(C[1] - bh / 2), Z = -C[2];
    const dist = Math.hypot(X, Y, Z);
    return { board: best, n: bestN, H, err, cam: [X, Y, Z], dist, el: Math.asin(Z / dist) * 180 / Math.PI,
             az: ((Math.atan2(Y, X) * 180 / Math.PI) + 360) % 360 };
  }

  const api = { detect, matPose, homography, apply, threshold };
  if (typeof module !== 'undefined') module.exports = api; else root.Aruco = api;
})(typeof self !== 'undefined' ? self : this);
