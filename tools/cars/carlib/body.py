"""Assemble the lower body: lattice mesh, closed floor, wheel arches with liners, styles, doors."""
import numpy as np
from .mesh import Part, merge, STYLE, weld, drop_degenerate
from .shape import Hull, spacing
from .prims import orient_outward


def line_mid(c):
    """Mean height of a character line (a sloped line rises by c[6] per metre from z1 toward z0)."""
    if len(c) > 6 and c[6]:
        return c[0] + c[6] * (c[5] - c[4]) / 2
    return c[0]


def arch_at(d, za):
    """(radius, centre height) of the wheel opening on the axle at za: optional per-axle radius
    (arch_r front, arch_r_rear) and centre raise (arch_raise=(front, rear)) above the wheel centre."""
    front = za > 0
    Ra = d['arch_r'] if front else d.get('arch_r_rear', d['arch_r'])
    yc = d['wheel_y']
    if d.get('arch_raise'):
        yc = yc + d['arch_raise'][0 if front else 1]
    return Ra, yc


def build_hull(hull, d, res):
    B = hull.B; Lh = hull.Lh
    axle = d['axle']; Ra = d['arch_r']; yc = d['wheel_y']
    def zdens(z):
        w = 1.0 + 1.6 * np.exp(-((np.abs(z) - Lh) / .45) ** 2)
        w += 1.3 * np.exp(-((np.abs(z) - axle) / .55) ** 2)
        return w
    def ydens(y):
        return 1 + 1.4 * np.exp(-((y - d['shoulder']) / .10) ** 2) + .8 * np.exp(-((y - d['floor']) / .12) ** 2) \
            + .8 * np.exp(-((y - d['sill']) / .08) ** 2) \
            + sum(1.6 * np.exp(-((y - line_mid(c)) / .05) ** 2) for c in d.get('char_lines', ()))
    sloped = [c for c in d.get('char_lines', ()) if len(c) > 6 and c[6]]
    ywarp = None
    if sloped:
        def ywarp(y, z):
            out = y.copy()
            for c in sloped:
                yl, z0, z1 = c[0], c[4], c[5]
                shift = c[6] * (z1 - np.clip(z, z0, z1)) - c[6] * (z1 - z0) / 2
                out = out + shift * np.exp(-((y - line_mid(c)) / .11) ** 2)
            return out
    S, Q, tags = hull.mesh(res['nx'], res['ny'], res['nz'], zdens, ydens,
                           (B - .45, .30, d['core_top'], Lh - .80), ywarp=ywarp)
    nx, ny, nz = res['nx'], res['ny'], res['nz']
    # rebuild the lattice key map to find bottom ring vertices
    # (mesh() created verts in a deterministic order; recover via positions instead)
    keep = tags != 4
    Q = Q[keep]; tags = tags[keep]
    # bottom ring: vertices used by side/front/rear quads that sit at the lowest lattice row.
    # Identify them as the lowest vertex of each vertical lattice column on the side patches.
    used = np.unique(Q)
    # ladder: pair left/right side bottom vertices by z
    ybot = S[used, 1]
    low = used[ybot < d['floor'] + .035]
    left = low[S[low, 0] > 0]; right = low[S[low, 0] < 0]
    # match by z order along the outline; both sides share lattice z stations
    left = left[np.argsort(S[left, 2])]; right = right[np.argsort(S[right, 2])]
    tris = []
    # boundary edges of the open bottom (edges with one face)
    E = np.concatenate([Q[:, [0, 1]], Q[:, [1, 2]], Q[:, [2, 3]], Q[:, [3, 0]]])
    Es = np.sort(E, axis=1)
    uniq, cnt = np.unique(Es, axis=0, return_counts=True)
    bedges = uniq[cnt == 1]
    # walk the boundary loop
    adj = {}
    for a, b in bedges:
        adj.setdefault(a, []).append(b); adj.setdefault(b, []).append(a)
    start = bedges[0][0]; loop = [start]; prev = None; cur = start
    while True:
        nxt = [n for n in adj[cur] if n != prev]
        if not nxt:
            break
        prev, cur = cur, nxt[0]
        if cur == start:
            break
        loop.append(cur)
    loop = np.array(loop)
    # triangulate the floor loop by pairing points across x (zipper by z order)
    Lp = loop[S[loop, 0] >= 0]; Rp = loop[S[loop, 0] < 0]
    Lp = Lp[np.argsort(S[Lp, 2])]; Rp = Rp[np.argsort(S[Rp, 2])]
    i = j = 0
    floor = []
    while i < len(Lp) - 1 or j < len(Rp) - 1:
        if j >= len(Rp) - 1 or (i < len(Lp) - 1 and S[Lp[i + 1], 2] <= S[Rp[j + 1], 2]):
            floor.append((Lp[i], Lp[i + 1], Rp[j])); i += 1
        else:
            floor.append((Rp[j], Lp[i], Rp[j + 1])); j += 1
    # end caps: the extreme z vertices of L and R connect via the loop ends (fan if needed)
    floor = np.array(floor)
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    ftag = np.concatenate([tags, tags])
    T = np.concatenate([T, floor]); ftag = np.concatenate([ftag, np.full(len(floor), 4)])
    V = S.copy()
    part = Part('hull', V, T, 0)
    part.tag = ftag
    # orient outward with the implicit gradient at face centroids
    cen = V[T].mean(1)
    g = hull.grad(cen)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    flip = np.einsum('ij,ij->i', fn, g) < 0
    flip |= (ftag == 4) & (fn[:, 1] > 0)
    flip &= ~((ftag == 4) & (fn[:, 1] < 0))
    T[flip] = T[flip][:, ::-1]
    part.t = T
    part.vn = hull.grad(V)
    part.res = res
    return part


def cut_arches(part, hull, d):
    """Remove side faces inside the wheel openings, snap the rim to a circle and add liners."""
    V, T = part.v, part.t
    tag = part.tag
    B = hull.B
    axle = d['axle']
    cen = V[T].mean(1)
    kill = np.zeros(len(T), bool)
    for za in (axle, -axle):
        Ra, yc = arch_at(d, za)
        r = np.hypot(cen[:, 2] - za, cen[:, 1] - yc)
        kill |= (r < Ra) & (np.abs(cen[:, 0]) > B - .40) & (tag != 4) & (cen[:, 1] > d['floor'] - .01)
        # the floor under the tyre goes too (the wheel passes below the sill line)
        xin = B - d.get('tub_depth', .34) - (d.get('steer_room', .14) if za > 0 else 0)
        kill |= (tag == 4) & (np.abs(cen[:, 2] - za) < Ra + .02) & (np.abs(cen[:, 0]) > xin)
    keepT = T[~kill]; keeptag = tag[~kill]
    # boundary edges created by the cut
    def edges(T):
        E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
        return E
    E = edges(keepT); Es = np.sort(E, axis=1)
    uniq, cnt = np.unique(Es, axis=0, return_counts=True)
    bed = uniq[cnt == 1]
    bverts = np.unique(bed)
    liners = []
    V = V.copy(); vn = part.vn.copy()
    # hull_res may switch the rolled lip off for a LOD (hull_res={1: dict(arch_lip=False)})
    # arch_fit (opt-in): low rim vertices slide along the floor line instead of under the tyre,
    # and the inner liner stays below the bonnet/deck surface
    lip_roll = d.get('arch_lip') if getattr(part, 'res', {}).get('arch_lip', True) else None
    for za in (axle, -axle):
        Ra, yc = arch_at(d, za)
        for sgn in (1, -1):
            sel = bverts[(np.sign(V[bverts, 0]) == sgn) & (np.abs(V[bverts, 2] - za) < Ra + .15)]
            if len(sel) == 0:
                continue
            ang = np.arctan2(V[sel, 1] - yc, V[sel, 2] - za)
            # snap rim vertices above the floor to the circle
            up = V[sel, 1] > d['floor'] + .012
            s2 = sel[up]; a2 = ang[up]
            zz = za + Ra * np.cos(a2); yy = yc + Ra * np.sin(a2)
            yfl = d['floor'] + .02
            low = yy < yfl
            if low.any() and d.get('arch_fit'):
                # a rim vertex the circle would put below the floor slides along the floor line to
                # where the circle meets it, never under the tyre
                reach = np.sqrt(max(Ra ** 2 - (yfl - yc) ** 2, 0.0))
                zz = np.where(low, za + np.where(np.cos(a2) >= 0, 1, -1) * reach, zz)
            yy = np.maximum(yy, yfl)
            pts = hull.side_point(zz, yy, sgn)
            V[s2] = pts; vn[s2] = hull.grad(pts)
            # order along the arch (front to rear, i.e. angle 0 -> pi)
            order = np.argsort(np.unwrap(a2) if len(a2) else a2)
            chain = s2[np.argsort(-np.cos(a2))] if False else s2[np.argsort(a2)]
            # liner rings
            P0 = V[chain]
            a3 = np.arctan2(P0[:, 1] - yc, P0[:, 2] - za)
            dirz, diry = np.cos(a3), np.sin(a3)
            r1 = Ra + .016; r2 = Ra + .026
            P1 = np.stack([P0[:, 0] - sgn * .022, yc + diry * r1, za + dirz * r1], 1)
            xin = sgn * (B - d.get('tub_depth', .34) - (d.get('steer_room', .14) if za > 0 else 0))
            P2 = np.stack([np.full(len(P0), xin), yc + diry * r2, za + dirz * r2], 1)
            P2[:, 1] = np.maximum(P2[:, 1], d['floor'])
            P1[:, 1] = np.maximum(P1[:, 1], d['floor'] + .01)
            if d.get('arch_fit'):
                # a liner never pokes up through a low bonnet or deck
                cap = hull.top(P2[:, 0], P2[:, 2]) - .025
                P2[:, 1] = np.where(P2[:, 1] > cap, cap, P2[:, 1])
            from .mesh import quad_grid
            if lip_roll:
                # rolled lip: the rim stands proud by `out` and curls round over `w` before the liner
                w, out = lip_roll
                fade = np.clip((P0[:, 1] - d['floor']) / .12, 0, 1)
                P0 = P0 + np.array([sgn * out, 0, 0]) * fade[:, None]
                V[chain] = P0
                if w > 0:
                    rad = np.stack([np.zeros(len(P0)), diry, dirz], 1)
                    Pr = P0 + rad * (.35 * w) - np.array([sgn * .75 * w, 0, 0])
                    Pr[:, 1] = np.maximum(Pr[:, 1], d['floor'] + .01)
                    G = np.stack([P0, Pr, P1, P2], 1)
                    Vg, Tg = quad_grid(G)
                    st = np.concatenate([np.tile([STYLE['paint'], STYLE['paint'], STYLE['underbody']], len(P0) - 1)] * 2)
                else:
                    # w = 0: the flared rim alone, no extra ring
                    G = np.stack([P0, P1, P2], 1)
                    Vg, Tg = quad_grid(G)
                    st = np.concatenate([np.tile([STYLE['paint'], STYLE['underbody']], len(P0) - 1)] * 2)
            else:
                G = np.stack([P0, P1, P2], 1)
                Vg, Tg = quad_grid(G)
                st = np.concatenate([np.tile([STYLE['paint'], STYLE['underbody']], len(P0) - 1)] * 2)
            # quad order is (u=chain index, v=ring) -> per-row style alternates by v index
            lip = Part('arch', Vg, Tg, st, smooth_angle=55)
            # inner wall: fan at x = xin
            cw = np.array([xin, d['floor'], za])
            Vw = np.vstack([P2, cw]); n = len(P2)
            Tw = np.stack([np.full(n - 1, n), np.arange(n - 1), np.arange(1, n)], 1)
            wall = Part('tub', Vw, Tw, STYLE['underbody'], smooth_angle=10)
            # orient: lip faces outward from the wheel centre, wall faces toward the outside (+sgn x)
            c = np.array([sgn * (B - .1), yc, za])
            lip = orient_outward(lip, np.array([sgn * (B + 1.0), yc + 2.0, za])) if False else lip
            fn = np.cross(Vg[Tg[:, 1]] - Vg[Tg[:, 0]], Vg[Tg[:, 2]] - Vg[Tg[:, 0]])
            cc = Vg[Tg].mean(1)
            radial = np.stack([np.zeros(len(cc)), cc[:, 1] - yc, cc[:, 2] - za], 1)
            flip = np.einsum('ij,ij->i', fn, -radial) < 0
            lip.t[flip] = lip.t[flip][:, ::-1]
            fw = np.cross(Vw[Tw[:, 1]] - Vw[Tw[:, 0]], Vw[Tw[:, 2]] - Vw[Tw[:, 0]])
            flipw = fw[:, 0] * sgn < 0
            wall.t[flipw] = wall.t[flipw][:, ::-1]
            liners += [lip, wall]
    # any surviving low vertex still inside an arch circle moves out along z to the circle
    used = np.unique(keepT)
    for za in (axle, -axle):
        Ra, yc = arch_at(d, za)
        for sgn in (1, -1):
            sel = used[(np.sign(V[used, 0]) == sgn) & (np.abs(V[used, 0]) > B - .40)]
            dy = V[sel, 1] - yc; dz = V[sel, 2] - za
            inside = np.hypot(dy, dz) < Ra + .004
            sel = sel[inside]; dy = dy[inside]; dz = dz[inside]
            if len(sel):
                reach = np.sqrt(np.maximum((Ra + .006) ** 2 - dy ** 2, 0))
                V[sel, 2] = za + np.where(dz >= 0, 1, -1) * reach
    out = Part('hull', V, keepT, 0)
    out.vn = vn
    out.tag = keeptag
    return out, liners


def style_hull(part, d, gh_base):
    """Per-face styles and door ids on the hull."""
    V, T = part.v, part.t
    tag = part.tag
    cen = V[T].mean(1)
    st = np.full(len(T), STYLE['paint'])
    st[tag == 4] = STYLE['underbody']
    # cabin floor under the greenhouse reads as interior through the glass
    zf, zr, wb = gh_base
    inside = (tag == 1) & (np.abs(cen[:, 0]) < wb - .03) & (cen[:, 2] < zf - .02) & (cen[:, 2] > zr + .02)
    st[inside] = STYLE['interior']
    door = np.zeros(len(T), int)
    dz0, dz1 = d['door_front'], d['door_mid']
    side_ok = (np.abs(cen[:, 0]) > d['B'] - .22) & (cen[:, 1] > d['door_bottom']) & (cen[:, 1] < d['belt'] + .04)
    inz = (cen[:, 2] < dz0) & (cen[:, 2] > dz1)
    if d.get('bed'):
        # the cab's back wall folds the lattice: keep whole faces inside the door span
        vz = V[T][:, :, 2]
        inz &= (vz.max(1) <= dz0 + .005) & (vz.min(1) >= dz1 - .005)
    dside = d.get('door_side', -1)
    door[side_ok & inz & (np.sign(cen[:, 0]) == dside)] = 1
    door[side_ok & inz & (np.sign(cen[:, 0]) == -dside)] = 2
    if d.get('livery') == 'patrol':
        # dark ends, light doors and roof
        lz0, lz1 = d['livery_front'], d['livery_rear']
        dark = ((cen[:, 2] > lz0) | (cen[:, 2] < lz1)) & (st == STYLE['paint'])
        st[dark] = STYLE['paint2']
    part.style = st
    part.door = door
    return part
