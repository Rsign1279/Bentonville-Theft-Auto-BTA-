"""Cabin: ring-lofted pillars and roof with window openings and recessed glass."""
import numpy as np
from .mesh import Part, STYLE
from .shape import smoothstep


def lerp(a, b, t):
    return a + (b - a) * t


class Greenhouse:
    """Rings at levels v (0 = belt, 1 = roof edge), then a crowned roof cap.

    g: dict with
      yb, yr, roof            base height, roof-edge height, roof crown height
      wb, wr                  half widths at base and roof edge
      zf0, zf1, zr0, zr1      centreline z of windshield base/top, backlight base/top
      kf, kr                  side-view curvature of windshield/backlight (neg = convex)
      bowf, bowr              plan bow of the glass edges (z drop at the sides)
      rcf, rcr                (base, top) plan corner radii front/rear
      side                    list of side window spans: (zstart(v0,v1), zend(v0,v1)) pairs, front to rear
      vb, vt                  window bottom/top levels
    """

    def __init__(self, g, res):
        self.g = g
        self.res = res

    def ring_params(self, v):
        g = self.g
        y = lerp(g['yb'], g['yr'], v)
        w = g['wb'] - (g['wb'] - g['wr']) * v ** g.get('tumble', 1.45)
        zf = g['zf0'] + (g['zf1'] - g['zf0']) * (v + g['kf'] * v * (1 - v))
        zr = g['zr0'] + (g['zr1'] - g['zr0']) * (v + g['kr'] * v * (1 - v))
        rcf = lerp(g['rcf'][0], g['rcf'][1], v)
        rcr = lerp(g['rcr'][0], g['rcr'][1], v)
        bowf = lerp(g['bowf'][0], g['bowf'][1], v)
        bowr = lerp(g['bowr'][0], g['bowr'][1], v)
        return y, w, zf, zr, rcf, rcr, bowf, bowr

    def side_breaks(self, v, zs0=None, zs1=None):
        """z breakpoints along the side piece (front to rear) at level v.

        A window edge given as a number pair interpolates bottom->top; one given
        as ('A', w) / ('C', w) sits w behind the front corner / ahead of the rear
        corner at that level, so the A- and C-pillars keep a constant width."""
        g = self.g
        vv = np.clip((v - g['vb']) / (g['vt'] - g['vb']), 0, 1)
        def at(e):
            if isinstance(e[0], str):
                # ('A', w) / ('C', w): constant pillar width; ('A', w_bottom, w_top) tapers it
                w = e[1] if len(e) < 3 else lerp(e[1], e[2], vv)
                return (zs0 - w) if e[0] == 'A' else (zs1 + w)
            return lerp(e[0], e[1], vv)
        out = []
        for a, b in g['side']:
            za, zb = at(a), at(b)
            out.append((za, min(zb, za - .012)))
        return out

    def side_span(self, v):
        """(zs0, zs1, window breaks) of the side piece at level v."""
        y, w, zf, zr, rcf, rcr, bowf, bowr = self.ring_params(v)
        a = w - rcf; b = w - rcr
        zs0 = zf - bowf * (a / w) ** 2 - rcf
        zs1 = zr + bowr * (b / w) ** 2 + rcr
        return zs0, zs1, self.side_breaks(v, zs0, zs1)

    def ring(self, v):
        """Plan ring points at level v; returns (pts (N,3), labels list)."""
        g = self.g; r = self.res
        y, w, zf, zr, rcf, rcr, bowf, bowr = self.ring_params(v)
        pts = []; lab = []
        def front_edge_z(x):
            return zf - bowf * (x / w) ** 2
        def rear_edge_z(x):
            return zr + bowr * (x / w) ** 2
        # piece 1: front edge from +x to -x (centre included)
        a = w - rcf
        for t in np.linspace(0, 1, r['nf'] + 1)[:-1]:
            x = a * (1 - 2 * t)
            pts.append((x, y, front_edge_z(x))); lab.append(('front', t))
        # corner arcs are built as quarter superellipses between edge end and side start
        nc = r['nc']
        def arc(p0, p1, center, n, name):
            for t in np.linspace(0, 1, n + 1)[:-1]:
                ang = t * np.pi / 2
                # p0 -> p1 around center, superellipse exponent 2.6
                e = 2.0 / 2.6
                u = np.sin(ang) ** e; q = np.cos(ang) ** e
                x = center[0] + (p0[0] - center[0]) * q + (p1[0] - center[0]) * u
                z = center[1] + (p0[1] - center[1]) * q + (p1[1] - center[1]) * u
                pts.append((x, y, z)); lab.append((name, t))
        # front-right corner (-x side)
        zfe = front_edge_z(-a)
        arc((-a, zfe), (-w, zfe - rcf), (-a, zfe - rcf), nc, 'cfr')
        # right side: front to rear with window breakpoints
        zs0 = zfe - rcf; zre = rear_edge_z(-(w - rcr)); zs1 = zre + rcr
        breaks = self.side_breaks(v, zs0, zs1)
        self._side(pts, lab, -w, y, zs0, zs1, breaks, 'right')
        # rear-right corner
        arc((-w, zs1), (-(w - rcr), zre), (-(w - rcr), zs1), nc, 'crr')
        # rear edge -x -> +x
        b = w - rcr
        for t in np.linspace(0, 1, r['nr'] + 1)[:-1]:
            x = -b + 2 * b * t
            pts.append((x, y, rear_edge_z(x))); lab.append(('rear', t))
        # rear-left corner
        arc((b, zre), (w, zs1), (b, zs1), nc, 'crl')
        # left side rear -> front (mirror of right)
        n0 = len(pts)
        self._side(pts, lab, w, y, zs0, zs1, breaks, 'left', reverse=True)
        arc((w, zs0), (a, zfe), (a, zs0), nc, 'cfl')
        return np.array(pts), lab

    def _side(self, pts, lab, x, y, zs0, zs1, breaks, name, reverse=False):
        r = self.res
        # segments: [zs0 -> b0.start] A remainder, windows and pillars between, [last.end -> zs1]
        zs = [zs0]
        counts = []
        segnames = []
        cur = zs0
        for i, (s0, s1) in enumerate(breaks):
            s0 = min(s0, cur - .005) if s0 > cur else s0
            zs.append(s0); counts.append(r['npil']); segnames.append('pillar%d' % i)
            zs.append(s1); counts.append(r['nwin'][i]); segnames.append('win%d' % i)
            cur = s1
        zs.append(zs1); counts.append(r['ntail']); segnames.append('pillar%d' % len(breaks))
        seq = []
        for i in range(len(counts)):
            for t in np.linspace(0, 1, counts[i] + 1)[:-1]:
                seq.append((lerp(zs[i], zs[i + 1], t), segnames[i], t))
        if reverse:
            # walk rear->front: start at zs1 end
            full = seq + [(zs1, segnames[-1], 1.0)]
            full = full[::-1][:-1]
            seq = full
        for z, nm, t in seq:
            pts.append((x, y, z)); lab.append((name + ':' + nm, t))

    def build(self, door_side=-1):
        """Returns opaque Part, glass Part."""
        g = self.g; r = self.res
        vs = np.array(r['v_levels'])
        rings = []; labels = None
        for v in vs:
            p, lab = self.ring(v)
            rings.append(p); labels = lab
        R = np.array(rings)  # (nv, n, 3)
        # the lower greenhouse widens to meet the body shoulder (no ledge at the haunches)
        bw = g.get('base_w')
        if bw is not None:
            p = g.get('base_follow', 2.5)
            for i, v in enumerate(vs):
                x = R[i, :, 0]; z = R[i, :, 2]
                extra = np.maximum(bw(z) - g['wb'], 0) * (1 - v) ** p
                # only the sides and corners move; the glass edges across the car keep their plan
                side = np.abs(x) > .55 * g['wb']
                R[i, :, 0] = np.where(side, x + np.sign(x) * extra * np.clip((np.abs(x) - .55 * g['wb']) / (.45 * g['wb']), 0, 1), x)
        # wedge: the belt rises toward the rear while the roof edge stays put
        arch = g.get('arch', 0.0)
        if arch:
            zmid = .5 * (g['zf1'] + g['zr1']); half = .5 * (g['zf1'] - g['zr1']) + .25
            for i, v in enumerate(vs):
                R[i, :, 1] += arch * v ** 1.6 * (np.clip(1 - ((R[i, :, 2] - zmid) / half) ** 2, 0, 1) - 1)
        wedge = g.get('wedge', 0.0)
        if wedge:
            zmid = g.get('wedge_z', 0.0)
            for i, v in enumerate(vs):
                R[i, :, 1] += wedge * (zmid - R[i, :, 2]) * (1 - v)
        # bury the bottom ring inside the body so no gap shows where the shoulder rolls off
        bury = g.get('bury', .06)
        R[0, :, 1] -= bury
        R[0, :, 0] *= 1 - .03
        nv, n, _ = R.shape
        # rounding of the roof rail: blend the top rings toward the roof cap
        # roof cap rings
        top = R[-1]
        zc = .5 * (top[:, 2].max() + top[:, 2].min())
        caps = []
        for q in r['cap']:
            c = top.copy()
            c[:, 0] = top[:, 0] * (1 - q)
            c[:, 2] = zc + (top[:, 2] - zc) * (1 - q * g.get('cap_pull', .06))
            # the roof crown also arches front to back (side-view roofline)
            ra = g.get('roof_arch', 0.0)
            zm = .5 * (g['zf1'] + g['zr1']); hz = .5 * (g['zf1'] - g['zr1']) + g.get('roof_arch_reach', .25)
            peak = g['roof'] + ra * (np.clip(1 - ((c[:, 2] - zm - g.get('roof_peak', 0.0)) / hz) ** 2, 0, 1) - 1)
            c[:, 1] = peak - (peak - top[:, 1]) * (1 - q) ** 2.2
            caps.append(c)
        C = np.array(caps)
        allr = np.concatenate([R, C], 0)
        nall = allr.shape[0]
        V = allr.reshape(-1, 3)
        idx = np.arange(nall * n).reshape(nall, n)
        quads = []; qinfo = []
        for i in range(nall - 1):
            for j in range(n):
                jn = (j + 1) % n
                quads.append((idx[i, j], idx[i, jn], idx[i + 1, jn], idx[i + 1, j]))
                qinfo.append((i, j))
        # ladder closure over the last cap ring (pairs mirror(j))
        last = idx[-1]
        xs = allr[-1][:, 0]; zz = allr[-1][:, 2]
        # mirror map by matching x->-x, same z
        mirror = np.array([np.argmin((xs + xs[j]) ** 2 + (zz - zz[j]) ** 2) for j in range(n)])
        # walk the -x half from the front-centre index 0 to the rear-centre
        rear_c = [j for j, l in enumerate(labels) if l[0] == 'rear']
        rc = rear_c[len(rear_c) // 2]
        chain = list(range(0, rc + 1))
        ladder = []
        for k in range(len(chain) - 1):
            a, b = chain[k], chain[k + 1]
            ma, mb = mirror[a], mirror[b]
            if a == ma:
                ladder.append((last[a], last[b], last[mb]))
            elif b == mb:
                ladder.append((last[a], last[b], last[ma]))
            else:
                ladder.append((last[a], last[b], last[mb], last[ma]))
        # classify quads
        names = [l[0] for l in labels]
        def seg_of(j):
            a = names[j]
            if a.startswith('left:'):
                a = names[(j + 1) % n]
                if not a.startswith('left:'):
                    a = 'left:' + names[j].split(':')[1]
            return a
        segs = [seg_of(j) for j in range(n)]
        def is_win(s):
            return s in ('front', 'rear') or s.split(':')[-1].startswith('win')
        colwin = np.array([is_win(s) for s in segs])
        adj = np.array([(not colwin[j]) and (colwin[(j - 1) % n] or colwin[(j + 1) % n]) for j in range(n)])
        blackp = g.get('black_pillars', ())
        doorcol = {}
        for side_name, code in (('right', 1 if door_side < 0 else 2), ('left', 2 if door_side < 0 else 1)):
            cols = [j for j in range(n) if segs[j] == side_name + ':win0']
            for j in cols:
                doorcol[j] = code
                for k in (j - 1, j + 1):
                    k %= n
                    if not colwin[k]:
                        doorcol[k] = code
        style = []; door = []; glass = []
        vb, vt = g['vb'], g['vt']
        frb, frt = g.get('frame_b', .03), g.get('frame_t', .05)
        roof_style = STYLE['gloss_black'] if g.get('black_roof') else STYLE['paint']
        for (i, j) in qinfo:
            if i >= nv - 1:
                style.append(roof_style); door.append(0); glass.append(False); continue
            vm = .5 * (vs[i] + vs[i + 1])
            s = segs[j]
            st = STYLE['paint']; gl = False; dr = 0
            in_win_rows = vb < vm < vt
            in_frame_rows = vb - frb < vm < vt + frt
            if colwin[j]:
                if in_win_rows:
                    gl = True; st = STYLE['glass']
                elif in_frame_rows:
                    st = STYLE['gloss_black']
            else:
                pname = s.split(':')[-1]
                if in_frame_rows and adj[j]:
                    st = STYLE['gloss_black']
                if in_frame_rows and pname in blackp:
                    st = STYLE['gloss_black']
            dr = doorcol.get(j, 0) if vm < vt + frt else 0
            style.append(st); door.append(dr); glass.append(gl)
        style = np.array(style); door = np.array(door); glass = np.array(glass)
        Q = np.array(quads)
        # triangulate quads
        def tri(q):
            return np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
        ot = tri(Q[~glass]); os = np.concatenate([style[~glass]] * 2); od = np.concatenate([door[~glass]] * 2)
        lad_t = []
        for l in ladder:
            if len(l) == 3:
                lad_t.append(l)
            else:
                lad_t.append((l[0], l[1], l[2])); lad_t.append((l[0], l[2], l[3]))
        lad_t = np.array(lad_t)
        roof_style = STYLE['gloss_black'] if g.get('black_roof') else STYLE['paint']
        ot = np.concatenate([ot, lad_t]); os = np.concatenate([os, np.full(len(lad_t), roof_style)])
        od = np.concatenate([od, np.zeros(len(lad_t), int)])
        gq = Q[glass]
        gt = tri(gq)
        # recess glass inward along the local horizontal-ish normal
        gv = V.copy()
        nrm = np.zeros_like(gv)
        fn = np.cross(V[gt[:, 1]] - V[gt[:, 0]], V[gt[:, 2]] - V[gt[:, 0]])
        np.add.at(nrm, gt[:, 0], fn); np.add.at(nrm, gt[:, 1], fn); np.add.at(nrm, gt[:, 2], fn)
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
        used = np.unique(gt)
        gv[used] -= nrm[used] * g.get('recess', .009)
        Vo = V.copy()
        boundary = np.intersect1d(used, np.unique(ot))
        Vo[boundary] = gv[boundary]
        opaque = Part('greenhouse', Vo, ot, os, od, smooth_angle=g.get('smooth', 40))
        gs = np.full(len(gt), STYLE['glass'])
        gd = np.concatenate([door[glass]] * 2)
        glass_part = Part('glass', gv, gt, gs, gd, smooth_angle=50)
        return opaque, glass_part, V, labels, vs
