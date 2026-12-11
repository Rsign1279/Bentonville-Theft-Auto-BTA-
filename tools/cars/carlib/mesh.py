"""Small triangle-mesh toolkit used by the car builder.

All coordinates are game/glTF vehicle space: +x is the car's left side,
+y up, +z forward, origin on the ground under the body centre.
"""
import numpy as np

STYLE = {
    'paint': 0, 'paint2': 1, 'trim': 2, 'gloss_black': 3, 'chrome': 4, 'glass': 5,
    'headlamp': 6, 'lamp_housing': 7, 'lens': 8, 'taillamp': 9, 'indicator': 10,
    'reverse': 11, 'rubber': 12, 'interior': 13, 'underbody': 14, 'grille': 15,
    'plate': 16, 'rim': 17, 'brake_disc': 18, 'caliper': 19, 'beacon_red': 20,
    'beacon_blue': 21, 'gap': 22, 'mirror': 23, 'beacon_base': 24, 'tail_lens': 25,
    'interior_light': 26, 'pad': 27,
}
# What each style id means; the runtime picks material response by id (manifest.styles).
STYLE_INFO = {
    'pad': 'pickup tailgate bike pad (trim part: drawn only on instances with the trim bit)',
    'paint': 'body colour (per-instance paint), clear-coated metallic',
    'paint2': 'second livery colour (Patrol dark panels; else a darker shade of paint)',
    'trim': 'unpainted textured black plastic (rockers, lips, diffusers, cladding)',
    'gloss_black': 'piano-black trim (window frames, pillars, bezels)',
    'chrome': 'bright metal (exhaust tips, accents)',
    'glass': 'tinted automotive glass (glass mesh only)',
    'headlamp': 'headlamp emitter / LED signature, emissive when lamps are on',
    'lamp_housing': 'reflector chrome inside lamp units',
    'lens': 'clear lamp lens (glass mesh only)',
    'taillamp': 'tail / brake lamp red, emissive with lamps or braking',
    'indicator': 'amber turn signal, emissive when blinking',
    'reverse': 'white reversing lamp, emissive in reverse',
    'rubber': 'tyre rubber',
    'interior': 'dark cabin plastics (dash, door cards, tub)',
    'underbody': 'underbody, arch liners, tubs: near-black matte',
    'grille': 'grille mesh: dark, suits a procedural honeycomb in the shader',
    'plate': 'licence plate blank (light, matte)',
    'rim': 'alloy wheel metal',
    'brake_disc': 'brake disc steel',
    'caliper': 'brake caliper (painted)',
    'beacon_red': 'Patrol light bar red, emissive when lit',
    'beacon_blue': 'Patrol light bar blue, emissive when lit',
    'gap': 'panel shut-line (near-black, no reflection)',
    'mirror': 'mirror glass (bright, sharp reflection)',
    'beacon_base': 'light bar housing',
    'tail_lens': 'red tail lamp lens (glass mesh only)',
    'interior_light': 'lighter cabin fabric (seats)',
}
GLASS_STYLES = {STYLE['glass'], STYLE['lens'], STYLE['tail_lens']}


class Part:
    """A list of triangles with per-face style/door ids and a normal policy."""

    def __init__(self, name, verts, tris, style, door=0, normals=None, smooth_angle=35.0):
        self.name = name
        self.v = np.asarray(verts, dtype=np.float64).reshape(-1, 3)
        self.t = np.asarray(tris, dtype=np.int64).reshape(-1, 3)
        n = len(self.t)
        self.style = np.broadcast_to(np.asarray(style, dtype=np.int64), (n,)).copy()
        self.door = np.broadcast_to(np.asarray(door, dtype=np.int64), (n,)).copy()
        self.vn = None if normals is None else np.asarray(normals, dtype=np.float64).reshape(-1, 3)
        self.smooth_angle = smooth_angle
        self.ao = None

    def copy(self, name=None):
        p = Part(name or self.name, self.v.copy(), self.t.copy(), self.style.copy(), self.door.copy(),
                 None if self.vn is None else self.vn.copy(), self.smooth_angle)
        return p

    def transformed(self, m3=None, offset=(0, 0, 0)):
        p = self.copy()
        if m3 is not None:
            m3 = np.asarray(m3)
            p.v = p.v @ m3.T
            if p.vn is not None:
                nm = np.linalg.inv(m3).T
                p.vn = p.vn @ nm.T
                p.vn /= np.linalg.norm(p.vn, axis=1, keepdims=True) + 1e-12
            if np.linalg.det(m3) < 0:
                p.t = p.t[:, ::-1].copy()
        p.v = p.v + np.asarray(offset)
        return p

    def mirrored_x(self):
        return self.transformed(np.diag([-1.0, 1, 1]))

    def flipped(self):
        p = self.copy()
        p.t = p.t[:, ::-1].copy()
        if p.vn is not None:
            p.vn = -p.vn
        return p

    @property
    def tri_count(self):
        return len(self.t)


def merge(parts, name='merged'):
    parts = [p for p in parts if p is not None and p.tri_count]
    vs, ts, ss, ds, ns, angles = [], [], [], [], [], []
    base = 0
    analytic = all(p.vn is not None for p in parts)
    for p in parts:
        vs.append(p.v)
        ts.append(p.t + base)
        ss.append(p.style)
        ds.append(p.door)
        base += len(p.v)
    out = Part(name, np.concatenate(vs), np.concatenate(ts), np.concatenate(ss), np.concatenate(ds))
    return out


def quad_grid(P, closed_u=False, closed_v=False, flip=False):
    """Triangulate a (nu, nv, 3) grid of points. Returns verts, tris."""
    nu, nv = P.shape[0], P.shape[1]
    idx = np.arange(nu * nv).reshape(nu, nv)
    if closed_u:
        idx = np.concatenate([idx, idx[:1]], axis=0)
    if closed_v:
        idx = np.concatenate([idx, idx[:, :1]], axis=1)
    a = idx[:-1, :-1].ravel(); b = idx[1:, :-1].ravel(); c = idx[1:, 1:].ravel(); d = idx[:-1, 1:].ravel()
    V = P.reshape(-1, 3)
    # split each quad along its shorter diagonal
    ac = np.linalg.norm(V[a] - V[c], axis=1); bd = np.linalg.norm(V[b] - V[d], axis=1)
    use_ac = ac <= bd
    t1 = np.where(use_ac[:, None], np.stack([a, b, c], 1), np.stack([a, b, d], 1))
    t2 = np.where(use_ac[:, None], np.stack([a, c, d], 1), np.stack([b, c, d], 1))
    T = np.concatenate([t1, t2])
    if flip:
        T = T[:, ::-1]
    return V, T


def drop_degenerate(part, eps=1e-10):
    v, t = part.v, part.t
    area = np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1)
    keep = area > eps
    part.t = part.t[keep]; part.style = part.style[keep]; part.door = part.door[keep]
    return part


def weld(part, tol=1e-6):
    """Merge coincident vertices (keeps analytic normals of the first copy)."""
    key = np.round(part.v / tol).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    part.v = part.v[first]
    if part.vn is not None:
        part.vn = part.vn[first]
    part.t = inv[part.t]
    return drop_degenerate(part)


def face_normals(v, t):
    n = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    return n  # area weighted (2x area)


def corner_normals(part):
    """Per-corner normals: analytic vertex normals, else smoothing by angle."""
    v, t = part.v, part.t
    if part.vn is not None:
        return part.vn[t]  # (F,3,3)
    fn = face_normals(v, t)
    fl = np.linalg.norm(fn, axis=1, keepdims=True) + 1e-20
    fu = fn / fl
    cos_lim = np.cos(np.radians(part.smooth_angle))
    F = len(t)
    out = np.zeros((F, 3, 3))
    if part.smooth_angle <= 0:
        out[:] = fu[:, None, :]
        return out
    # group corners by vertex
    corners_v = t.ravel()
    order = np.argsort(corners_v, kind='stable')
    sv = corners_v[order]
    bounds = np.flatnonzero(np.diff(sv)) + 1
    groups = np.split(order, bounds)
    for g in groups:
        faces = g // 3
        nu = fu[faces]
        nw = fn[faces]
        sim = nu @ nu.T >= cos_lim
        acc = sim.astype(np.float64) @ nw
        acc /= np.linalg.norm(acc, axis=1, keepdims=True) + 1e-20
        out[faces, g % 3] = acc
    return out
