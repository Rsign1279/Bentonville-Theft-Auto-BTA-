"""Primitive builders: lathes, superquadrics, tubes, ribbons, chart patches."""
import numpy as np
from .mesh import Part, quad_grid, STYLE


def lathe(profile, segs, style, axis='x', smooth_angle=30, name='lathe', closed=True):
    """Revolve (a, r) profile points about the axis; a = axial coordinate.

    Profile order + right-hand revolution decides facing; callers flip if needed."""
    prof = np.asarray(profile, float)
    ang = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    a = prof[:, 0][:, None]; r = prof[:, 1][:, None]
    c, s = np.cos(ang)[None, :], np.sin(ang)[None, :]
    if axis == 'x':
        P = np.stack([np.broadcast_to(a, (len(prof), segs)), r * c, r * s], -1)
    else:
        P = np.stack([r * c, np.broadcast_to(a, (len(prof), segs)), r * s], -1)
    V, T = quad_grid(P, closed_u=False, closed_v=True)
    # orient each face so its normal matches the profile's left-hand normal
    nq = (len(prof) - 1) * segs
    seg_index = np.concatenate([np.repeat(np.arange(len(prof) - 1), segs)] * 2)
    d = np.diff(prof, axis=0)
    n2 = np.stack([-d[:, 1], d[:, 0]], 1)  # (da, dr) components of desired normal
    cen = V[T].mean(1)
    if axis == 'x':
        radial = cen[:, 1:3] / (np.linalg.norm(cen[:, 1:3], axis=1, keepdims=True) + 1e-12)
        want = np.concatenate([n2[seg_index, 0:1], n2[seg_index, 1:2] * radial], 1)
    else:
        radial = cen[:, [0, 2]] / (np.linalg.norm(cen[:, [0, 2]], axis=1, keepdims=True) + 1e-12)
        want = np.stack([n2[seg_index, 1] * radial[:, 0], n2[seg_index, 0], n2[seg_index, 1] * radial[:, 1]], 1)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    flip = np.einsum('ij,ij->i', fn, want) < 0
    T[flip] = T[flip][:, ::-1]
    st = np.broadcast_to(np.asarray(style), (len(prof) - 1,)) if np.ndim(style) else None
    if st is not None:
        # per profile segment styles; quad_grid emits t1 then t2 blocks in (u,v) order
        nq = (len(prof) - 1) * segs
        per = np.repeat(np.asarray(style), segs)
        styles = np.concatenate([per, per])
    else:
        styles = style
    return Part(name, V, T, styles, smooth_angle=smooth_angle)


def superquadric(center, half, e1=.3, e2=.3, nu=8, nv=12, style=0, name='sq', smooth_angle=40, rot=None):
    """Rounded box-like superellipsoid. e1 (vertical), e2 (horizontal) exponents (<1 = boxier)."""
    u = np.linspace(-np.pi / 2, np.pi / 2, nu + 1)
    v = np.linspace(-np.pi, np.pi, nv, endpoint=False)
    def f(w, m):
        return np.sign(np.cos(w)) * np.abs(np.cos(w)) ** m, np.sign(np.sin(w)) * np.abs(np.sin(w)) ** m
    cu, su = f(u, e1)
    cv, sv = f(v, e2)
    X = half[0] * cu[:, None] * cv[None, :]
    Y = half[1] * su[:, None] * np.ones_like(cv)[None, :]
    Z = half[2] * cu[:, None] * sv[None, :]
    P = np.stack([X, Y, Z], -1)
    V, T = quad_grid(P, closed_v=True, flip=True)
    if rot is not None:
        V = V @ np.asarray(rot).T
    V = V + np.asarray(center)
    p = Part(name, V, T, style, smooth_angle=smooth_angle)
    from .mesh import weld
    return orient_outward(weld(p, 1e-7), np.asarray(center, float))


def rot_x(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rot_y(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rot_z(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def tube(path, radius, segs=8, style=0, name='tube', smooth_angle=50, caps=True):
    path = np.asarray(path, float)
    n = len(path)
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    ref = np.array([0, 1, 0]) if abs(t[0][1]) < .9 else np.array([1, 0, 0])
    nrm = np.cross(t, ref); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    bin_ = np.cross(t, nrm)
    ang = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    rad = np.broadcast_to(np.asarray(radius, float), (n,))
    P = path[:, None, :] + rad[:, None, None] * (np.cos(ang)[None, :, None] * nrm[:, None, :] + np.sin(ang)[None, :, None] * bin_[:, None, :])
    V, T = quad_grid(P, closed_v=True)
    tris = [T]
    if caps:
        c0 = len(V); c1 = c0 + 1
        V = np.vstack([V, path[0], path[-1]])
        ring0 = np.arange(segs); ring1 = (n - 1) * segs + np.arange(segs)
        tris.append(np.stack([np.full(segs, c0), np.roll(ring0, -1), ring0], 1))
        tris.append(np.stack([np.full(segs, c1), ring1, np.roll(ring1, -1)], 1))
    T = np.concatenate(tris)
    p = Part(name, V, T, style, smooth_angle=smooth_angle)
    # orient outward: compare with radial direction from path centroid
    return orient_outward(p, path.mean(0))


def orient_outward(p, centre):
    v, t = p.v, p.t
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    c = v[t].mean(1)
    if np.sum(np.einsum('ij,ij->i', fn, c - centre)) < 0:
        p.t = p.t[:, ::-1].copy()
    return p


def ribbon(points, normals, width, lift, style, name='ribbon'):
    """Thin strip lying on a surface along a polyline."""
    P = np.asarray(points, float); N = np.asarray(normals, float)
    tng = np.gradient(P, axis=0)
    tng /= np.linalg.norm(tng, axis=1, keepdims=True) + 1e-12
    side = np.cross(N, tng); side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-12
    base = P + N * lift
    G = np.stack([base - side * width / 2, base + side * width / 2], 1)
    V, T = quad_grid(G)
    p = Part(name, V, T, style, normals=np.repeat(N, 2, axis=0).reshape(-1, 3) if False else None, smooth_angle=60)
    # orientation: face normal along N
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    nn = np.repeat(N[:-1], 2, axis=0)
    if np.sum(np.einsum('ij,ij->i', fn, nn[:len(fn)] if len(nn) >= len(fn) else fn)) < 0:
        p.t = p.t[:, ::-1].copy()
    p.vn = np.repeat(N, 2, axis=0)
    return p


def patch_from_grid(P, N, lift, styles, name='patch', skirt_style=None, skirt_depth=.0):
    """Surface patch from a (nu,nv,3) grid with normals; optional skirt down to the surface."""
    G = P + N * lift
    V, T = quad_grid(G)
    nu, nv = P.shape[:2]
    if np.ndim(styles) == 2:
        s = np.asarray(styles)
        st = np.concatenate([s.ravel(), s.ravel()])
    else:
        st = styles
    p = Part(name, V, T, st)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    if np.sum(np.einsum('ij,ij->i', fn, N.reshape(-1, 3)[T[:, 0]])) < 0:
        p.t = p.t[:, ::-1].copy()
    p.vn = N.reshape(-1, 3).copy()
    parts = [p]
    if skirt_style is not None:
        # boundary loop of the grid
        loop = [(0, j) for j in range(nv)] + [(i, nv - 1) for i in range(1, nu)] + \
               [(nu - 1, j) for j in range(nv - 2, -1, -1)] + [(i, 0) for i in range(nu - 2, 0, -1)]
        top = np.array([G[i, j] for i, j in loop]); nn = np.array([N[i, j] for i, j in loop])
        bot = top - nn * (lift + skirt_depth)
        S = np.stack([top, bot], 1)
        Vs, Ts = quad_grid(np.concatenate([S, S[:1]], 0))
        sk = Part(name + '_skirt', Vs, Ts, skirt_style, smooth_angle=45)
        cen = G.reshape(-1, 3).mean(0) - N.reshape(-1, 3).mean(0) * .05
        sk = orient_outward(sk, cen)
        parts.append(sk)
    return parts
