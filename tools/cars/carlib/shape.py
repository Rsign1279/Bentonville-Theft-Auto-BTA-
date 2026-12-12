"""Implicit car hull + charts that place details exactly on its surface."""
import numpy as np
from .mesh import Part, quad_grid, STYLE, weld, drop_degenerate


def pchip(xk, yk):
    """Monotone cubic interpolant (Fritsch-Carlson); returns vectorised f(x)."""
    xk = np.asarray(xk, float); yk = np.asarray(yk, float)
    h = np.diff(xk); d = np.diff(yk) / h
    m = np.zeros_like(yk)
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(xk) - 1):
        if d[i - 1] * d[i] > 0:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    def f(x):
        x = np.asarray(x, float)
        xc = np.clip(x, xk[0], xk[-1])
        i = np.clip(np.searchsorted(xk, xc) - 1, 0, len(xk) - 2)
        t = (xc - xk[i]) / h[i]
        h00 = (1 + 2 * t) * (1 - t) ** 2; h10 = t * (1 - t) ** 2
        h01 = t * t * (3 - 2 * t); h11 = t * t * (t - 1)
        return h00 * yk[i] + h10 * h[i] * m[i] + h01 * yk[i + 1] + h11 * h[i] * m[i + 1]
    return f


def smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.maximum(a, b) + h * h * k * 0.25


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def spacing(lo, hi, n, density):
    """n+1 sample positions in [lo,hi] with local density density(x)."""
    xs = np.linspace(lo, hi, 4001)
    w = density(xs)
    c = np.concatenate([[0], np.cumsum((w[1:] + w[:-1]) * 0.5 * np.diff(xs))])
    c /= c[-1]
    return np.interp(np.linspace(0, 1, n + 1), c, xs)


class Hull:
    """Lower body as an implicit rounded solid F(x,y,z) <= 0."""

    def __init__(self, d):
        self.d = d
        L = d['length']; self.Lh = Lh = L / 2
        B = d['B']
        self.B = B
        # side profile: half-width factor by height, crease at the shoulder line
        lo = d['side_lower']; up = d['side_upper']
        self.side_lo = pchip([p[0] for p in lo], [p[1] for p in lo])
        self.side_up = pchip([p[0] for p in up], [p[1] for p in up])
        self.shoulder = d['shoulder']
        tc = d['top']
        self.top_c = pchip([p[0] for p in tc], [p[1] for p in tc])
        lf = d['lean_front']; lr = d['lean_rear']
        self.lean_f = pchip([p[0] for p in lf], [p[1] for p in lf])
        self.lean_r = pchip([p[0] for p in lr], [p[1] for p in lr])

    def width(self, y, z):
        d = self.d
        B = self.B
        prof = np.where(y < self.shoulder, self.side_lo(y), self.side_up(y))
        w = B * prof
        for za, amp, spread in ((d['axle'], d['flare_front'], .62), (-d['axle'], d['flare_rear'], .70)):
            band = smoothstep(.30, .52, y) * (1 - smoothstep(self.shoulder - .02, self.shoulder + .10, y))
            w = w + amp * np.exp(-((z - za) / spread) ** 2) * band
        # crisp horizontal character lines: lit ridge above, shadowed undercut below
        for line in d.get('char_lines', ()):
            yl, amp, su, sd, z0, z1 = line[:6]
            if len(line) > 6 and line[6]:
                # sloped line: height yl at the front end z1, rising by line[6] per metre toward z0
                yl = yl + line[6] * (z1 - np.clip(z, z0, z1))
            # a negative amp cuts a scallop (soft upper edge, crisp lower lip) instead of a ridge
            dy = y - yl
            ridge = np.where(dy >= 0, np.clip(1 - dy / su, 0, 1), np.clip(1 + dy / sd, 0, 1) ** 2)
            span = smoothstep(z0 - .25, z0 + .1, z) * (1 - smoothstep(z1 - .1, z1 + .25, z))
            w = w + amp * ridge * span
        # gentle plan taper toward each end
        Lh = self.Lh
        zf = z - (d['axle'] + .25); zr = -z - (d['axle'] + .25)
        w = w - d['taper_front'] * np.clip(zf / (Lh - d['axle'] - .25), 0, 1) ** 2
        w = w - d['taper_rear'] * np.clip(zr / (Lh - d['axle'] - .25), 0, 1) ** 2
        return w

    def top(self, x, z):
        d = self.d
        ax = np.abs(x) / self.B
        t = self.top_c(z) - d['crown'] * ax ** 2
        # two crisp bonnet creases running from the lamps toward the A-pillars
        # fender peaks: the wings rise over the wheels (sports cars sit the hood between them)
        fp = d.get('fender_peak')
        if fp:
            amp_f, amp_r, x0, spread = fp
            wing = smoothstep(x0 - .18, x0 + .05, ax)
            t = t + wing * (amp_f * np.exp(-((z - d['axle']) / spread) ** 2) + amp_r * np.exp(-((z + d['axle']) / spread) ** 2))
        c = d.get('hood_crease')
        if c:
            x0, depth, z0, z1 = c
            hood = smoothstep(z0, z0 + .25, z) * (1 - smoothstep(z1 - .2, z1, z))
            t = t + depth * hood * (np.minimum(ax, x0) / x0 - np.maximum(ax - x0, 0) / (1 - x0) * .6)
        return t

    def F(self, p):
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        d = self.d; Lh = self.Lh; B = self.B
        s_side = np.abs(x) - self.width(y, z)
        s_front = z - (Lh - d['bow_front'] * (x / B) ** 2 - self.lean_f(y))
        s_rear = -z - (Lh - d['bow_rear'] * (x / B) ** 2 - self.lean_r(y))
        s_top = y - self.top(x, z)
        s_bot = d['floor'] - y
        f = smax(s_side, s_front, d['corner_front'])
        f = smax(f, s_rear, d['corner_rear'])
        f = smax(f, s_top, d['roll_top'])
        f = smax(f, s_bot, d['roll_bottom'])
        return f

    def grad(self, p, h=1.5e-3):
        g = np.zeros_like(p)
        for i in range(3):
            e = np.zeros(3); e[i] = h
            g[..., i] = (self.F(p + e) - self.F(p - e)) / (2 * h)
        n = np.linalg.norm(g, axis=-1, keepdims=True) + 1e-12
        return g / n

    def trace(self, origin, target, iters=48):
        """Bisection for F=0 along origin->target (origin inside, target outside)."""
        o = np.asarray(origin, float); t = np.asarray(target, float)
        lo = np.zeros(o.shape[:-1]); hi = np.ones(o.shape[:-1])
        for _ in range(iters):
            mid = (lo + hi) * .5
            inside = self.F(o + (t - o) * mid[..., None]) < 0
            lo = np.where(inside, mid, lo); hi = np.where(inside, hi, mid)
        return o + (t - o) * ((lo + hi) * .5)[..., None]

    # -- charts -------------------------------------------------------------
    def side_point(self, z, y, sign):
        """Point on the side surface at (z,y) with x sign."""
        z = np.asarray(z, float); y = np.asarray(y, float)
        o = np.stack([np.zeros_like(z), y, z], -1)
        t = np.stack([np.full_like(z, sign * (self.B + .4)), y, z], -1)
        return self.trace(o, t)

    def top_point(self, x, z):
        x = np.asarray(x, float); z = np.asarray(z, float)
        o = np.stack([x, np.full_like(x, .35), z], -1)
        t = np.stack([x, np.full_like(x, 2.2), z], -1)
        return self.trace(o, t)

    def end_point(self, s, y, front=True):
        """Fascia chart: s = signed arc length from the centreline around the
        plan outline at height y (positive s toward +x), y = height."""
        s = np.asarray(s, float); y = np.asarray(y, float)
        shp = np.broadcast(s, y).shape
        s = np.broadcast_to(s, shp).ravel(); y = np.broadcast_to(y, shp).ravel()
        out = np.zeros((len(s), 3))
        sg = 1 if front else -1
        zc = sg * (self.Lh - 1.1)
        th = np.linspace(0, np.pi * .62, 220)
        for yy in np.unique(y):
            sel = y == yy
            o = np.tile([0.0, yy, zc], (len(th), 1))
            dirs = np.stack([np.sin(th), np.zeros_like(th), sg * np.cos(th)], -1)
            pts = self.trace(o, o + dirs * 3.2)
            seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
            arc = np.concatenate([[0], np.cumsum(seg)])
            ss = np.abs(s[sel])
            px = np.interp(ss, arc, pts[:, 0]); pz = np.interp(ss, arc, pts[:, 2])
            out[sel, 0] = np.sign(s[sel]) * px
            out[sel, 1] = yy
            out[sel, 2] = pz
        # re-project exactly onto the surface along the local horizontal normal
        n = self.grad(out); n[:, 1] = 0
        n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        res = self.trace(out - n * .08, out + n * .08)
        return res.reshape(shp + (3,))

    # -- lattice mesher -------------------------------------------------------
    def mesh(self, nx, ny, nz, zdens, ydens, core, ywarp=None):
        d = self.d; Lh = self.Lh; B = self.B
        x0, x1 = -B - .08, B + .08
        y0, y1 = d['floor'] - .06, d['ytop'] + .06
        z0, z1 = -Lh - .08, Lh + .08
        X = spacing(x0, x1, nx, lambda x: 1 + 2.2 * np.exp(-((np.abs(x) - B) / .22) ** 2))
        Y = spacing(y0, y1, ny, ydens)
        Z = spacing(z0, z1, nz, zdens)
        for zz in d.get('z_breaks', []):
            i = np.argmin(np.abs(Z[1:-1] - zz)) + 1
            Z[i] = zz
        Z = np.sort(Z)
        verts = {}
        pts = []
        def vid(i, j, k):
            key = (i, j, k)
            if key not in verts:
                verts[key] = len(pts); pts.append((X[i], Y[j], Z[k]))
            return verts[key]
        quads = []
        tags = []  # 0 side, 1 top, 2 front, 3 rear, 4 bottom
        # top (j=ny) and bottom (j=0) faces over (i,k)
        for i in range(nx):
            for k in range(nz):
                quads.append((vid(i, ny, k), vid(i, ny, k + 1), vid(i + 1, ny, k + 1), vid(i + 1, ny, k))); tags.append(1)
        for i in range(nx):
            for k in range(nz):
                quads.append((vid(i, 0, k), vid(i + 1, 0, k), vid(i + 1, 0, k + 1), vid(i, 0, k + 1))); tags.append(4)
        for j in range(ny):
            for k in range(nz):
                quads.append((vid(nx, j, k), vid(nx, j + 1, k), vid(nx, j + 1, k + 1), vid(nx, j, k + 1))); tags.append(0)
                quads.append((vid(0, j, k), vid(0, j, k + 1), vid(0, j + 1, k + 1), vid(0, j + 1, k))); tags.append(0)
        for i in range(nx):
            for j in range(ny):
                quads.append((vid(i, j, nz), vid(i + 1, j, nz), vid(i + 1, j + 1, nz), vid(i, j + 1, nz))); tags.append(2)
                quads.append((vid(i, j, 0), vid(i, j + 1, 0), vid(i + 1, j + 1, 0), vid(i + 1, j, 0))); tags.append(3)
        P = np.array(pts)
        if ywarp is not None:
            # lattice rows bend to follow sloped character lines
            P[:, 1] = ywarp(P[:, 1], P[:, 2])
        cx, cy0, cy1, cz = core
        O = np.stack([np.clip(P[:, 0], -cx, cx), np.clip(P[:, 1], cy0, cy1), np.clip(P[:, 2], -cz, cz)], -1)
        S = self.trace(O, P)
        Q = np.array(quads); tags = np.array(tags)
        return S, Q, tags
