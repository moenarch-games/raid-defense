"""What the Raid Defense settlement is made of (kits/raid-settlement.md): beams, logs, boards, shingles and stones as low-poly
toys, with a colour per face, rounded edges in the normals and soft shade in the vertex colours.

``raid_settlement.py`` declares this file as its Python input ``shapes``.

Everything is written in glTF's frame: metres, +Y up, a front looks along +Z, +X to the right of who looks at it from the
front. A ``Shape`` collects *parts*. A part is one beam, one shingle, one stone: what can break off. ``hurt`` breaks a share
of the loose parts and blackens the rest, so a damaged building is the same building.

There is no randomness: ``wobble`` turns names and numbers into the small differences between neighbours.
"""
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

UP = np.array((0.0, 1.0, 0.0))
# How much lighter a worn edge is.
EDGE = 1.38


def v(*p):
    return np.array(p, float)


def unit(a):
    a = np.asarray(a, float)
    n = np.linalg.norm(a)
    return a / n if n > 1e-9 else a


def turn(axis, degrees):
    """A 3x3 turn about ``x``, ``y``, ``z`` or a vector."""
    axis = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1)}.get(axis, axis) if isinstance(axis, str) else axis
    return np.array(Matrix.Rotation(math.radians(degrees), 3, Vector(axis)))


def wobble(*key):
    """A number from -1 to 1 that is always the same for the same key."""
    h = 2166136261
    for part in key:
        for byte in str(part).encode():
            h = ((h ^ byte) * 16777619) & 0xFFFFFFFF
    h ^= h >> 16
    h = (h * 0x85EBCA6B) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 0xC2B2AE35) & 0xFFFFFFFF
    h ^= h >> 16
    return h / 0xFFFFFFFF * 2 - 1


def linear(value):
    """0xRRGGBB to linear light."""
    c = np.array([((value >> s) & 255) / 255 for s in (16, 8, 0)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


class Part:
    """One piece of material: points with a normal each, triangles with a colour each corner."""

    def __init__(self, loose, name):
        self.points, self.normals, self.colours, self.triangles = [], [], [], []
        self.loose, self.name, self.glow = loose, name, 0.0
        # Without shade of its own, so that neighbouring cells go on without a seam.
        self.flat = False
        # How gladly moss grows on it, 0 not at all.
        self.moss = 0.0


class Shape:
    def __init__(self, name):
        self.name = name
        self.parts = []
        self.frame = np.eye(4)
        self.loose = False
        self.vary = 0.07
        # Where lanterns hang.
        self.lamps = []
        # Drawn for far away: the same shapes and colours from fewer, larger parts.
        self.plain = False

    # -- placing

    def at(self, origin=(0, 0, 0), rotation=None, scale=1.0):
        """What follows is drawn in this frame, until the next call."""
        self.frame = np.eye(4)
        self.frame[:3, :3] = (np.eye(3) if rotation is None else rotation) * scale
        self.frame[:3, 3] = origin
        return self

    def part(self, colour, loose=None, glow=0.0, vary=None):
        """Starts a part and returns it with its colour, a little off its neighbours'."""
        part = Part(self.loose if loose is None else loose, f"{self.name}:{len(self.parts)}")
        part.glow = glow
        self.parts.append(part)
        share = self.vary if vary is None else vary
        if glow:
            return part, linear(colour)
        warm = 0.55 * share * wobble(part.name, "hue")
        return part, linear(colour) * (1 + share * 1.7 * wobble(part.name, "tone")) * np.array((1 + warm, 1.0, 1 - warm))

    def put(self, part, points, normals, colour, faces):
        """Adds points in the present frame. ``colour`` is one for all or one per point."""
        base = len(part.points)
        turned = self.frame[:3, :3]
        colours = np.broadcast_to(np.asarray(colour, float), (len(points), 3))
        for p, n, c in zip(points, normals, colours):
            part.points.append(turned @ np.asarray(p, float) + self.frame[:3, 3])
            part.normals.append(unit(turned @ np.asarray(n, float)))
            part.colours.append(np.array(c))
        for face in faces:
            for k in range(1, len(face) - 1):
                part.triangles.append((base + face[0], base + face[k], base + face[k + 1]))

    # -- shapes

    def box(self, centre, size, colour, rotation=None, bevel=0.0, taper=(1.0, 1.0), loose=None, glow=0.0, skip="", top=None):
        """A beam or a block. With a ``bevel`` its edges are cut and catch the light, though it has no more points.
        ``taper`` narrows its top along x and z. ``skip`` names faces nobody sees: any of ``x X y Y z Z`` (small is minus)."""
        part, c = self.part(colour, loose, glow)
        turned = np.eye(3) if rotation is None else rotation
        half = np.asarray(size, float) / 2
        b = 0.0 if self.plain else min(bevel, half.min() * 0.7)
        points, normals, colours, ids = [], [], [], {}
        for axis in range(3):
            for side in (-1, 1):
                if "xXyYzZ"[axis * 2 + (side > 0)] in skip and not b:
                    continue
                normal = np.zeros(3)
                normal[axis] = side
                for corner in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                    p = np.zeros(3)
                    p[axis] = side * half[axis]
                    others = [i for i in range(3) if i != axis]
                    signs = np.zeros(3)
                    signs[axis] = side
                    for i, s in zip(others, corner):
                        p[i] = s * (half[i] - b)
                        signs[i] = s
                    if p[1] > 0:
                        p[0] *= taper[0]
                        p[2] *= taper[1]
                    ids[axis, tuple(signs)] = len(points)
                    points.append(np.asarray(centre) + turned @ p)
                    normals.append(turned @ normal)
                    colours.append(linear(top) if top is not None and axis == 1 and side > 0 else c)
        faces = []

        def face(corners):
            # Outward, whichever way round they came.
            p = [points[i] for i in corners]
            middle = sum(p) / len(p) - np.asarray(centre)
            across = np.cross(p[1] - p[0], p[2] - p[0])
            faces.append(corners if across @ middle > 0 else corners[::-1])

        def worn(corners):
            # Edges are worn: lighter than the faces, and they catch the light by themselves. On thin things nobody sees it.
            if half.min() < 0.026:
                face(corners)
                return
            normal = unit(sum(normals[i] for i in corners))
            base = len(points)
            for i in corners:
                points.append(points[i])
                normals.append(unit(normal + normals[i] * 0.6))
                colours.append(np.minimum(1.0, c * EDGE))
            face(list(range(base, base + len(corners))))
        for axis in range(3):
            for side in (-1, 1):
                if "xXyYzZ"[axis * 2 + (side > 0)] in skip:
                    continue
                key = [k for k in ids if k[0] == axis and k[1][axis] == side]
                face([ids[k] for k in key])
        if b:
            for a in range(3):
                for bb in range(a + 1, 3):
                    c_ = 3 - a - bb
                    for sa in (-1, 1):
                        for sb in (-1, 1):
                            if any("xXyYzZ"[k * 2 + (s > 0)] in skip for k, s in ((a, sa), (bb, sb))):
                                continue
                            s1, s2 = np.zeros(3), np.zeros(3)
                            s1[a], s1[bb], s1[c_] = sa, sb, -1
                            s2[a], s2[bb], s2[c_] = sa, sb, 1
                            worn([ids[a, tuple(s1)], ids[a, tuple(s2)], ids[bb, tuple(s2)], ids[bb, tuple(s1)]])
            for signs in np.ndindex(2, 2, 2):
                s = tuple(np.array(signs) * 2.0 - 1)
                if any("xXyYzZ"[k * 2 + (s[k] > 0)] in skip for k in range(3)):
                    continue
                worn([ids[0, s], ids[1, s], ids[2, s]])
        self.put(part, points, normals, colours, faces)
        return part

    def rod(self, start, end, radius, colour, sides=6, ends=None, caps=(True, True), loose=None, glow=0.0, start_turn=0.0):
        """A log, a post or a shaft. ``radius`` may be a pair, ``ends`` is the colour of the cut wood."""
        part, c = self.part(colour, loose, glow)
        cut = c if ends is None else linear(ends)
        sides = max(4, sides // 2 + 1) if self.plain else sides
        start, end = np.asarray(start, float), np.asarray(end, float)
        r0, r1 = (radius, radius) if np.isscalar(radius) else radius
        along = unit(end - start)
        side = unit(np.cross(along, v(0, 0, 1) if abs(along[2]) < 0.9 else v(1, 0, 0)))
        other = np.cross(along, side)
        slope = (r0 - r1) / max(1e-6, np.linalg.norm(end - start))
        points, normals, faces = [], [], []
        for i in range(sides):
            t = math.tau * (i + start_turn) / sides
            d = side * math.cos(t) + other * math.sin(t)
            points += [start + d * r0, end + d * r1]
            normals += [d + along * slope] * 2
        for i in range(sides):
            j = (i + 1) % sides
            faces.append([2 * i, 2 * j, 2 * j + 1, 2 * i + 1])
        self.put(part, points, normals, c, faces)
        for k, (centre, sign) in enumerate(((start, -1), (end, 1))):
            r = (r0, r1)[k]
            if caps[k] and r > 1e-4:
                ring = [points[2 * i + k] for i in range(sides)]
                self.put(part, ring, [along * sign] * sides, cut, [list(range(sides))[::-1] if sign < 0 else list(range(sides))])
        return part

    def lathe(self, profile, colour, sides=10, origin=(0, 0, 0), loose=None, glow=0.0, soft=True, colours=None, cap=True, start=0.0):
        """Turns (radius, height) pairs about Y. ``colours`` gives each band its own. Hard-edged between bands with
        ``soft=False``."""
        part, c = self.part(colour, loose, glow)
        o = np.asarray(origin, float)
        for k in range(len(profile) - 1):
            (r0, y0), (r1, y1) = profile[k], profile[k + 1]
            tone = c if colours is None else linear(colours[k]) * (1 + self.vary * wobble(part.name, k))
            points, normals, faces = [], [], []
            for i in range(sides):
                t = math.tau * (i + start) / sides
                d = v(math.cos(t), 0, math.sin(t))
                n = unit(d * (y1 - y0) + UP * (r0 - r1)) if abs(y1 - y0) + abs(r0 - r1) > 1e-9 else UP
                if not soft:
                    n = n
                points += [o + d * r0 + UP * y0, o + d * r1 + UP * y1]
                normals += [n, n]
            for i in range(sides):
                j = (i + 1) % sides
                a, b, e, f = 2 * i, 2 * j, 2 * j + 1, 2 * i + 1
                if r1 < 1e-5:
                    faces.append([a, f, b])
                elif r0 < 1e-5:
                    faces.append([a, f, e])
                else:
                    faces.append([a, f, e, b])
            self.put(part, points, normals, tone, faces)
        if cap and profile[-1][0] > 1e-5:
            r, y = profile[-1]
            ring = [o + v(math.cos(math.tau * (i + start) / sides) * r, y, math.sin(math.tau * (i + start) / sides) * r) for i in range(sides)]
            tone = c if colours is None else linear(colours[-1])
            self.put(part, ring, [UP] * sides, tone, [list(range(sides))[::-1]])
        return part

    def ball(self, centre, radius, colour, sides=7, rows=4, loose=None, glow=0.0, dent=0.0):
        """A round stone or a puff; ``dent`` makes it uneven."""
        part, c = self.part(colour, loose, glow)
        r = np.broadcast_to(np.asarray(radius, float), (3,))
        points, normals, faces = [], [], []
        for k in range(rows + 1):
            t = math.pi * k / rows
            for i in range(1 if k in (0, rows) else sides):
                a = math.tau * (i + 0.5 * (k % 2)) / sides
                d = v(math.sin(t) * math.cos(a), math.cos(t), math.sin(t) * math.sin(a))
                points.append(np.asarray(centre) + d * r * (1 + dent * wobble(part.name, k, i)))
                normals.append(d / r)
        def index(k, i):
            return 0 if k == 0 else 1 + (rows - 1) * sides if k == rows else 1 + (k - 1) * sides + i % sides
        for k in range(rows):
            for i in range(sides):
                a, b, e, f = index(k, i), index(k, i + 1), index(k + 1, i + 1), index(k + 1, i)
                corners = list(dict.fromkeys([a, b, e, f]))
                if len(corners) < 3:
                    continue
                p = [points[q] for q in corners]
                across = np.cross(p[1] - p[0], p[2] - p[0])
                faces.append(corners if across @ (sum(p) / len(p) - np.asarray(centre)) > 0 else corners[::-1])
        self.put(part, points, normals, c, faces)
        return part

    def slab(self, outline, thickness, colour, origin=(0, 0, 0), rotation=None, loose=None, glow=0.0, edge=None):
        """A board of any outline in its XY plane, ``thickness`` along Z."""
        part, c = self.part(colour, loose, glow)
        turned = np.eye(3) if rotation is None else rotation
        o = np.asarray(origin, float)
        p = [np.array((x, y, 0.0)) for x, y in outline]
        if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(p, p[1:] + p[:1])) < 0:
            p = p[::-1]
        n = len(p)
        for sign in (1, -1):
            shift = v(0, 0, sign * thickness / 2)
            self.put(part, [o + turned @ (q + shift) for q in p], [turned @ v(0, 0, sign)] * n, c, [list(range(n)) if sign > 0 else list(range(n))[::-1]])
        rim = c if edge is None else linear(edge)
        for i in range(n):
            a, b = p[i], p[(i + 1) % n]
            out = unit(np.cross(b - a, v(0, 0, 1)))
            shift = v(0, 0, thickness / 2)
            self.put(part, [o + turned @ q for q in (a - shift, b - shift, b + shift, a + shift)], [turned @ out] * 4, rim, [[0, 1, 2, 3]])
        return part

    # -- what a settlement is built of

    def boards(self, low, high, count, colour, axis="x", gap=0.006, bevel=0.0, loose=True, skip=""):
        """Boards side by side that fill the box from ``low`` to ``high``, laid out along ``axis``. No two are as wide or as long."""
        low, high = np.asarray(low, float), np.asarray(high, float)
        k = "xyz".index(axis)
        cuts = np.linspace(low[k], high[k], count + 1)
        cuts[1:-1] += [(high[k] - low[k]) / count * 0.16 * wobble(self.name, len(self.parts), "cut", i) for i in range(count - 1)]
        for i in range(count):
            a, b = low.copy(), high.copy()
            a[k], b[k] = cuts[i] + gap / 2, cuts[i + 1] - gap / 2
            grow = 0.014 * wobble(self.name, len(self.parts), "length")
            longest = max((j for j in range(3) if j != k), key=lambda j: high[j] - low[j])
            if longest != 1:
                a[longest] -= grow
                b[longest] += grow
            self.box((a + b) / 2, b - a, colour, bevel=bevel, loose=loose, skip=skip)

    def beam(self, a, b, size, colour, loose=False, bevel=0.16, taper=1.0):
        """A squared beam from ``a`` to ``b``. ``size`` may be (across, high)."""
        a, b = np.asarray(a, float), np.asarray(b, float)
        wide, high = (size, size) if np.isscalar(size) else size
        along = unit(b - a)
        side = unit(np.cross(UP, along)) if abs(along[1]) < 0.96 else v(1, 0, 0)
        frame = np.stack([side, along, np.cross(side, along)], axis=1)
        return self.box((a + b) / 2, (wide, np.linalg.norm(b - a), high), colour, frame, bevel=min(wide, high) * bevel, loose=loose, taper=(taper, taper))

    # -- roofs

    def tile(self, a, b, c, d, out, thick, colour, cut=0.32, moss=0.0):
        """One shingle: ``a`` and ``b`` are its upper corners, ``c`` and ``d`` the lower ones, which are cut off."""
        part, tone = self.part(colour)
        part.moss = moss
        lift = thick * (1 + 0.45 * wobble(part.name, "lift"))
        a, b, c, d = a + out * lift * 0.15, b + out * lift * 0.15, c + out * lift, d + out * lift
        if self.plain:
            order = [0, 1, 2, 3] if np.cross(b - a, c - a) @ out > 0 else [3, 2, 1, 0]
            self.put(part, [a, b, c, d], [out] * 4, [tone * 0.78, tone * 0.78, tone, tone], [order])
            return part
        points = [a, b, c + (b - c) * cut, c + (d - c) * cut * 0.8, d + (c - d) * cut * 0.8, d + (a - d) * cut]
        order = list(range(6))
        if np.cross(points[1] - points[0], points[4] - points[0]) @ out < 0:
            order = order[::-1]
        dark, light = tone * 0.72, np.minimum(1.0, tone * 1.16)
        self.put(part, points, [out] * 6, [dark, dark, light, light, light, light], [order])
        down = unit((c + d) - (a + b))
        rim = [points[i] for i in (2, 3, 4, 5)]
        facings = [unit(unit(b - a) + down * 0.6 + out * 0.4), unit(down + out * 0.4), unit(down + out * 0.4), unit(unit(a - b) + down * 0.6 + out * 0.4)]
        strip = [*rim, *(p - out * lift * 1.1 for p in rim)]
        flip = np.cross(strip[2] - strip[1], strip[5] - strip[1]) @ down < 0
        self.put(part, strip, facings * 2, tone * 0.62, [[i, i + 1, i + 5, i + 4][::-1 if flip else 1] for i in range(3)])
        return part

    @staticmethod
    def fall(t, flare):
        """How far a roof has fallen at the share ``t`` of its way out: steep at the top, flatter at the eaves."""
        return (1 - flare) * t + flare * (1 - (1 - t) ** 2)

    def roof(self, width, depth, eaves, ridge, colour, courses=7, tiles=9, thick=0.022, over=0.09, ridge_colour=None, gable=None, wall=0.0,
             sag=0.05, flare=0.4, moss=0.25, board=0x5A3D28, boards=True, lift=0.0):
        """A gable roof whose ridge runs along X, as old houses have it: the ridge hangs through, the eaves swing out. ``width`` and
        ``depth`` are the walls'. ``gable`` closes the two ends in that colour."""
        # The rafters lie on the walls.
        eaves, ridge = eaves + 0.03, ridge + 0.03
        half, long = depth / 2 + over, width / 2 + over
        if self.plain:
            courses, tiles = math.ceil(courses / 2), math.ceil(tiles / 2)
        share = (depth / 2) / half

        def line(e):
            return ridge - sag * (1 - e * e) + lift * e

        def at(e, t, side):
            top = line(e)
            low = top - (top - eaves) / self.fall(share, flare)
            return v(e * long, top - (top - low) * self.fall(t, flare), side * half * t)

        def out(e, t, side):
            along = at(min(1, e + 0.05), t, side) - at(max(-1, e - 0.05), t, side)
            down = at(e, min(1, t + 0.05), side) - at(e, max(0, t - 0.05), side)
            n = unit(np.cross(down, along))
            return n if n[1] > 0 else -n
        for side in (1, -1):
            for course in range(courses):
                # Laid from the eaves up, each course over the one below.
                t1, t0 = 1 - course / courses, max(0.0, 1 - (course + 1.35) / courses)
                shift = 0.5 if course % 2 else 0.0
                cuts = [0.0] + [(i + shift + 0.16 * wobble(self.name, side, course, i)) / tiles for i in range(0 if shift else 1, tiles)] + [1.0]
                for e0, e1 in zip(cuts, cuts[1:]):
                    gap = 0.004 / long
                    x0, x1 = e0 * 2 - 1 + gap, e1 * 2 - 1 - gap
                    foot = min(1.0, t1 + 0.012 * wobble(self.name, side, course, e0, "foot"))
                    self.tile(at(x0, t0, side), at(x1, t0, side), at(x1, foot, side), at(x0, foot, side), out((x0 + x1) / 2, (t0 + t1) / 2, side),
                              thick, colour, moss=moss * (1.4 if side < 0 else 0.8))
            # What one sees from below and through a hole.
            part, c = self.part(0x4E3726, loose=False)
            dark = linear(0x241A15)
            for i in range(4):
                for k in range(3):
                    es, ts = (-1 + i * 0.5, -0.5 + i * 0.5), (k / 3, (k + 1) / 3)
                    q = [at(e * 0.985, t * 0.985, side) - out(e, t, side) * 0.004 for e, t in ((es[0], ts[0]), (es[1], ts[0]), (es[1], ts[1]), (es[0], ts[1]))]
                    n = out(sum(es) / 2, sum(ts) / 2, side)
                    up = [0, 1, 2, 3] if np.cross(q[1] - q[0], q[2] - q[0]) @ n > 0 else [3, 2, 1, 0]
                    self.put(part, q, [n] * 4, dark, [up])
                    self.put(part, q, [-n] * 4, c, [up[::-1]])
            if boards:
                for e in (-1, 1):
                    for k in range(3):
                        a, b = at(e, k / 3, side), at(e, (k + 1) / 3, side)
                        self.beam(a + v(e * 0.004, -0.012, 0), b + v(e * 0.004, -0.012, 0), (0.028, 0.05), board)
        for i in range(5):
            a, b = -1 + i * 0.4, -1 + (i + 1) * 0.4
            self.beam((a * long * 1.02, line(a) + thick * 0.9, 0), (b * long * 1.02 + 0.01, line(b) + thick * 0.9, 0), (0.055, 0.04), ridge_colour or colour, loose=False, bevel=0.3)
        if gable is not None:
            for s in (1, -1):
                part, c = self.part(gable, loose=False)
                x = s * (width / 2 - wall)
                e = x / long
                steps = [0, 0.25, 0.5, 0.75, 1]
                points = [v(x, eaves - 0.07, side * depth / 2) for side in (1,)]
                points += [at(e, share * (1 - k), 1) - UP * 0.012 for k in steps]
                points += [at(e, share * k, -1) - UP * 0.012 for k in steps[1:]]
                points += [v(x, eaves - 0.07, -depth / 2)]
                middle = v(x, eaves, 0)
                fan = [middle] + [v(x, p[1], p[2]) for p in points]
                faces = [[0, i, i + 1] for i in range(1, len(fan) - 1)] + [[0, len(fan) - 1, 1]]
                self.put(part, fan, [v(s, 0, 0)] * len(fan), c, [f[::-1] if s > 0 else f for f in faces])

    def cone(self, inner, outer, high, low, colour, sides=4, courses=5, wide=0.11, thick=0.022, start=0.5, flare=0.35, moss=0.2, hips=None, under=True):
        """Shingles round a centre on ``sides`` sides, from ``high`` at the distance ``inner`` down to ``low`` at ``outer``: a pointed
        roof when ``inner`` is 0, a skirt round a tower otherwise. ``hips`` lays beams over the edges."""
        if self.plain:
            courses, wide = math.ceil(courses / 2), wide * 2
        grow = 1 / math.cos(math.pi / sides) if sides <= 6 else 1.0
        spokes = [v(math.cos(math.tau * (i + start) / sides), 0, math.sin(math.tau * (i + start) / sides)) * grow for i in range(sides + 1)]

        def at(i, u, t):
            return (spokes[i] * (1 - u) + spokes[i + 1] * u) * (inner + (outer - inner) * t) + UP * (high - (high - low) * self.fall(t, flare))
        for i in range(sides):
            face_out = unit(np.cross(at(i, 1, 1) - at(i, 0, 1), at(i, 0.5, 0.3) - at(i, 0.5, 1)))
            face_out = face_out if face_out[1] > 0 else -face_out
            for course in range(courses):
                t1, t0 = 1 - course / courses, max(0.0, 1 - (course + 1.35) / courses)
                count = max(1, round(np.linalg.norm(at(i, 1, (t0 + t1) / 2) - at(i, 0, (t0 + t1) / 2)) / wide))
                shift = 0.5 if course % 2 and count > 1 else 0.0
                cuts = [0.0] + [(k + shift + 0.14 * wobble(self.name, i, course, k)) / count for k in range(0 if shift else 1, count)] + [1.0]
                for u0, u1 in zip(cuts, cuts[1:]):
                    a, b, c, d = at(i, u0, t0), at(i, u1, t0), at(i, u1, t1), at(i, u0, t1)
                    along = unit(c - d)
                    out = unit(np.cross(along, (a + b) / 2 - (c + d) / 2))
                    out = out if out[1] > 0 else -out
                    self.tile(a + along * 0.003, b - along * 0.003, c - along * 0.003, d + along * 0.003, out, thick, colour, cut=0.32 if count > 1 else 0.12, moss=moss)
            part, tone = self.part(0x4E3726, loose=False)
            q = [at(i, 0, 0), at(i, 1, 0), at(i, 1, 1), at(i, 0, 1)]
            q = [p * 0.985 for p in q]
            up = [0, 1, 2, 3] if np.cross(q[1] - q[3], q[2] - q[3]) @ face_out > 0 else [3, 2, 1, 0]
            self.put(part, q, [face_out] * 4, linear(0x241A15), [up])
            if under:
                self.put(part, q, [-face_out] * 4, tone, [up[::-1]])
            if hips is not None:
                for k in range(3):
                    a, b = at(i, 0, k / 3), at(i, 0, (k + 1) / 3)
                    self.beam(a + UP * thick, b + UP * thick, (0.045, 0.035), hips, bevel=0.3)

    def knob(self, y, colour, x=0.0, z=0.0, size=1.0):
        """A turned knob on the tip of a roof."""
        self.lathe([(0.02 * size, y - 0.03), (0.034 * size, y), (0.014 * size, y + 0.02 * size), (0.03 * size, y + 0.05 * size), (0.0, y + 0.12 * size)], colour, 6, (x, 0, z), loose=False, cap=False)

    # -- stone

    def masonry(self, half, low, high, tones, course=0.085, sides=4, taper=0.94, start=0.5, bevel=0.012, long=0.15, bulge=0.016, core=0x5F5A54, moss=0.35, loose=True, rect=None):
        """A foot of field stones, square, polygonal or round (more than six sides): no two alike, each with worn edges, on a dark
        core. ``tones`` is a colour or several to pick from, ``rect`` the half width and depth of a foot that is not square."""
        stretch = v(1, 1, 1) if rect is None else v(rect[0] / half, 1, rect[1] / half)
        tones = [tones] if np.isscalar(tones) else list(tones)
        if self.plain:
            course, long = course * 1.9, long * 1.8
        radius = half / math.cos(math.pi / sides) if sides <= 6 else half
        rows = max(1, round((high - low) / course))
        ys = np.linspace(low, high, rows + 1)
        ys[1:-1] += [(high - low) / rows * 0.14 * wobble(self.name, "course", k) for k in range(rows - 1)]
        if rect is None:
            self.lathe([(radius * 0.97, low), (radius * taper * 0.97, high)], core, sides, loose=False, start=start)
        else:
            self.box((0, (low + high) / 2, 0), (rect[0] * 1.94, high - low, rect[1] * 1.94), core, taper=(taper, taper), loose=False)

        def size(y):
            return radius * (1 + (taper - 1) * (y - low) / (high - low))

        def stone(a, b, y0, y1, out, key):
            part, c = self.part(tones[int((wobble(key, "pick") + 1) / 2 * len(tones)) % len(tones)], loose=loose, vary=0.11)
            part.moss = moss
            along = unit(b - a)
            swell = out * bulge * (1 + 0.6 * wobble(key, "bulge"))
            e = bevel * (1 + 0.4 * wobble(key, "bevel"))
            r0, r1 = size(y0), size(y1)
            back = [a * r0 + UP * y0, b * r0 + UP * y0, b * r1 + UP * y1, a * r1 + UP * y1]
            slip = [e * (1 + 0.8 * wobble(key, "slip", k)) for k in range(4)]
            front = [back[0] + (along * slip[0] + UP * e) + swell, back[1] + (-along * slip[1] + UP * e) + swell,
                     back[2] + (-along * slip[2] - UP * e) + swell, back[3] + (along * slip[3] - UP * e) + swell]
            flip = np.cross(front[1] - front[0], front[2] - front[0]) @ out < 0

            def order(f):
                return f[::-1] if flip else f
            soft = [unit(out - along * 0.3 - UP * 0.2), unit(out + along * 0.3 - UP * 0.2), unit(out + along * 0.3 + UP * 0.3), unit(out - along * 0.3 + UP * 0.3)]
            self.put(part, front, soft, c, [order([0, 1, 2, 3])])
            if self.plain:
                return
            dark = linear(core)
            for (i, k), n, light in (((1, 2), along, 0.95), ((2, 3), UP, EDGE), ((3, 0), -along, 0.95)):
                self.put(part, [front[k], front[i], back[i], back[k]], [unit(n + out * 0.5)] * 4, [c * light, c * light, dark, dark], [order([0, 1, 2, 3])])
        for row in range(rows):
            y0, y1 = ys[row], ys[row + 1]
            if sides <= 6:
                for i in range(sides):
                    a0, a1 = (math.tau * (i + start + k) / sides for k in (0, 1))
                    d0, d1 = v(math.cos(a0), 0, math.sin(a0)) * stretch, v(math.cos(a1), 0, math.sin(a1)) * stretch
                    out = unit(d0 + d1)
                    count = max(1, round(np.linalg.norm(d1 - d0) * size(y0) / long))
                    offset = 0.5 if row % 2 else 0.0
                    cuts = [0.0] + sorted((k + offset + 0.26 * wobble(self.name, row, i, k)) / count for k in range(0 if offset else 1, count)) + [1.0]
                    cuts = [x for x in cuts if 0 <= x <= 1]
                    for n, (u0, u1) in enumerate(zip(cuts, cuts[1:])):
                        if u1 - u0 > 0.02:
                            stone(d0 + (d1 - d0) * u0, d0 + (d1 - d0) * u1, y0, y1, out, f"{self.name}{low}{row}/{i}/{n}")
            else:
                count = max(6, round(math.tau * size(y0) / long))
                cuts = [(k + 0.5 * (row % 2) + 0.2 * wobble(self.name, row, k)) / count for k in range(count)]
                for n in range(count):
                    a0, a1 = math.tau * cuts[n], math.tau * (cuts[(n + 1) % count] + (n == count - 1))
                    d0, d1 = v(math.cos(a0), 0, math.sin(a0)), v(math.cos(a1), 0, math.sin(a1))
                    stone(d0, d1, y0, y1, unit(d0 + d1), f"{self.name}{low}{row}//{n}")

    # -- what grows

    def leaf(self, part, centre, facing, size, colour, normal=None, spin=0.0):
        """A pointed leaf as two triangles."""
        n = unit(facing)
        side = unit(np.cross(n, v(0.31, 0.92, 0.17)))
        other = np.cross(n, side)
        a, b = side * math.cos(spin) + other * math.sin(spin), other * math.cos(spin) - side * math.sin(spin)
        points = [centre - a * size, centre - b * size * 0.55, centre + a * size, centre + b * size * 0.55]
        order = [0, 1, 2, 3] if np.cross(points[1] - points[0], points[2] - points[0]) @ n > 0 else [3, 2, 1, 0]
        self.put(part, points, [n if normal is None else normal] * 4, colour, [order])

    def foliage(self, centre, radius, colour, leaves=26, size=0.05, sides=7, rows=5, dent=0.12, heart=None, light=1.35, loose=False):
        """A bush or a part of a crown: an uneven ball with leaves standing out of it, dark below and light on top. ``heart`` is the
        middle of the whole crown, which its light follows."""
        if self.plain:
            leaves, sides, rows = 0, 5, 3
        centre = np.asarray(centre, float)
        r = np.broadcast_to(np.asarray(radius, float), (3,))
        heart = centre if heart is None else np.asarray(heart, float)
        part = self.ball(centre, r, colour, sides, rows, loose=loose, dent=dent)
        tone = linear(colour) * (1 + 0.10 * wobble(part.name, "tone")) * np.array((1 + 0.10 * wobble(part.name, "hue"), 1.0, 1.0))

        def paint(p):
            up = float(np.clip((p[1] - centre[1]) / r[1], -1, 1))
            return tone * (0.62 + (light - 0.62) * ((up + 1) / 2) ** 1.25)

        def soft(p):
            return unit(unit((p - centre) / r) * 0.55 + unit(p - heart + UP * 0.05) * 0.7)
        for i, p in enumerate(part.points):
            part.colours[i], part.normals[i] = paint(p), soft(p)
        for i in range(leaves):
            y = 1 - 2 * (i + 0.5) / leaves
            a = i * math.pi * (3 - math.sqrt(5)) + wobble(part.name, i)
            d = v(math.sqrt(1 - y * y) * math.cos(a), y, math.sqrt(1 - y * y) * math.sin(a))
            p = centre + d * r * (0.98 + 0.12 * wobble(part.name, i, "far"))
            tilt = unit(d + 0.55 * v(wobble(part.name, i, 1), wobble(part.name, i, 2), wobble(part.name, i, 3)))
            self.leaf(part, p, tilt, size * (1 + 0.3 * wobble(part.name, i, "size")), np.minimum(1.0, paint(p) * (1.12 + 0.16 * wobble(part.name, i, "tone"))), soft(p), a)
        return part

    def ivy(self, low, high, facing, colour=0x5E7D38, count=34, size=0.026):
        """Leaves on a wall: ``low`` and ``high`` are two corners of what they cover, denser towards the ground."""
        low, high, facing = np.asarray(low, float), np.asarray(high, float), unit(facing)
        if self.plain:
            count, size = count // 3, size * 1.6
        part, c = self.part(colour, loose=True)
        for i in range(count):
            t = [(wobble(part.name, i, k) + 1) / 2 for k in "xyz"]
            t[1] = t[1] ** 1.5
            p = low + (high - low) * t + facing * 0.012
            tilt = unit(facing + 0.5 * v(wobble(part.name, i, 4), wobble(part.name, i, 5) + 0.4, wobble(part.name, i, 6)))
            self.leaf(part, p, tilt, size * (1 + 0.4 * wobble(part.name, i, "size")), c * (0.9 + 0.35 * t[1] + 0.2 * wobble(part.name, i, "tone")), unit(facing + UP * 0.4), i * 2.4)

    def flowers(self, places, colours, size=0.02, leaves=0x5E7D38):
        """Blossoms on a cushion of leaves."""
        if self.plain:
            return
        for i, p in enumerate(places):
            p = np.asarray(p, float)
            self.ball(p - UP * size * 0.7, (size * 1.5, size, size * 1.5), leaves, 5, 3, loose=True)
            self.ball(p + UP * size * 0.5, size * (0.95 + 0.25 * wobble(self.name, i, "blossom")), colours[i % len(colours)], 5, 3, loose=True)

    def grass(self, places, colour=0x7D9443, high=0.09):
        """Tufts of blades at the foot of a wall."""
        if self.plain:
            return
        for k, (x, z) in enumerate(places):
            part, c = self.part(colour, loose=False)
            for i in range(5):
                a = i * 2.4 + 3 * wobble(self.name, k)
                d = v(math.cos(a), 0, math.sin(a))
                tall = high * (1 + 0.4 * wobble(part.name, i))
                root = v(x, 0, z) + d * 0.012
                side = v(-d[2], 0, d[0]) * 0.012
                tip = root + d * tall * 0.45 + UP * tall
                for flip in (1, -1):
                    self.put(part, [root - side * flip, root + side * flip, tip], [unit(UP * 1.4 - d * flip * 0.4)] * 3, [c * 0.62, c * 0.62, c * 1.25], [[0, 1, 2]])

    def flag(self, root, length, height, colour, second, tail=0.35):
        """Cloth that flies along +X from its pole, waved, with a cut end and a stripe along its middle."""
        part, c = self.part(colour, loose=False)
        columns = 5
        rows = (0.5, 0.15, -0.15, -0.5)
        for band in range(3):
            tone = linear(second) if band == 1 else c
            points, normals, faces = [], [], []
            for i in range(columns):
                t = i / (columns - 1)
                z = 0.15 * length * math.sin(t * 5.2) * t
                slope = math.cos(t * 5.2) * 0.5 * t
                for y in rows[band:band + 2]:
                    x = t * length - (tail * length * (1 - abs(y) * 2) if i == columns - 1 else 0)
                    points.append(np.asarray(root, float) + v(x, y * height * (1 - 0.15 * t), z))
                    normals.append(unit(v(-slope, 0.15, 1)))
            for i in range(columns - 1):
                faces.append([i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2])
            self.put(part, points, normals, tone, faces)
            self.put(part, points, [-n for n in normals], tone * 0.85, [f[::-1] for f in faces])

    # -- damage

    def hurt(self, share=0.28, soot=0.8):
        """The same building after a fight: three burnt wounds in its sides and roof, loose parts gone or hanging round them, and
        soot on the rest."""
        everything = np.array([p for part in self.parts for p in part.points])
        top = everything[:, 1].max()
        wide = min(1.5, np.percentile(np.abs(everything[:, [0, 2]]), 90))
        wounds = [v(math.cos(a) * wide * 0.85, top * y, math.sin(a) * wide * 0.85) for a, y in
                  ((0.9 + 0.35 * wobble(self.name, "front"), 0.78), (-0.35 + 0.3 * wobble(self.name, "side"), 0.5), (2.3 + 0.4 * wobble(self.name, "left"), 0.62))]
        reach = 0.62 * max(wide / 0.45, 1.0) ** 0.6
        kept = []
        for part in self.parts:
            points = np.array(part.points)
            middle = points.mean(axis=0)
            near = max(0.0, 1 - min(np.linalg.norm(middle - w) for w in wounds) / reach)
            chance = (wobble(part.name, "fate") + 1) / 2
            if part.loose and chance < share * (0.2 + 2.6 * near):
                continue
            if part.loose and chance < share * (0.7 + 4.0 * near):
                spin = turn(unit(v(wobble(part.name, 1), 0.3, wobble(part.name, 2))), 24 * wobble(part.name, "spin"))
                points = (points - middle) @ spin.T + middle - UP * 0.03
                points[:, 1] = np.maximum(points[:, 1], -0.02)
                part.points = list(points)
                part.normals = [spin @ n for n in part.normals]
            if part.glow:
                part.glow = 0.0
                part.colours = [linear(0x241C18)] * len(part.colours)
            grime = 0.2 + 0.14 * wobble(part.name, "soot")
            for i, p in enumerate(points):
                burn = max(grime, soot * min(1.0, 1.7 * max(0.0, 1 - min(np.linalg.norm(p - w) for w in wounds) / reach)))
                part.colours[i] = part.colours[i] * (1 - burn) + linear(0x241B17) * burn
            kept.append(part)
        self.parts = kept
        return self

    # -- to Blender

    def object(self, collection, material, ground=True, shade=0.9, rays=40, crook=0.0, fine=0.17, sway=0.0):
        """One mesh with normals, painted vertex colours and the glow in the colours' alpha. ``crook`` bends the whole thing a
        little, as nothing built by hand is straight; ``fine`` is how long an edge may be before the paint gets a point on it. With ``sway`` the alpha says how far
        the wind moves a point, 1 not at all, growing up to that height."""
        points, normals, colours, glow, flat, moss, triangles = [], [], [], [], [], [], []
        for part in self.parts:
            base = len(points)
            part_triangles = split(part, fine)
            points += part.points
            normals += part.normals
            colours += part.colours
            glow += [part.glow] * len(part.points)
            flat += [part.flat] * len(part.points)
            moss += [part.moss] * len(part.points)
            triangles += [tuple(base + i for i in t) for t in part_triangles]
        points, normals, colours = np.array(points), np.array(normals), np.array(colours)
        flat, moss = np.array(flat), np.array(moss)
        if crook:
            lean = np.clip(points[:, 1] * 2.5, 0, 1)[:, None]
            bend = np.stack([noise(points * 2.1 + 7.3), noise(points * 2.1 + 31.7) * 0.6, noise(points * 2.1 + 57.1)], axis=1)
            points = points + bend * crook * lean

        # Leave out what has no size.
        def area(t):
            a, b, c = points[list(t)]
            return np.linalg.norm(np.cross(b - a, c - a))
        triangles = [t for t in triangles if area(t) > 1e-9]
        light = np.where(flat, 0.95, occlusion(points, normals, triangles, ground, rays))
        # Paint: blotches, sun on what is high, earth on the feet, moss where rain stays.
        blotch = 1 + np.where(flat, 0.03, 0.10) * noise(points * 6.5) + np.where(flat, 0.0, 0.05) * noise(points * 17)
        warm = 0.045 * noise(points * 3.1 + 11)
        colours = colours * blotch[:, None] * (1 + np.outer(warm, (1.0, 0.1, -1.0)))
        if ground:
            sun = np.where(flat, 1.0, 0.9 + 0.13 * np.clip(points[:, 1] / 0.9, 0, 1))
            colours = colours * sun[:, None]
            foot = np.where(flat, 0, np.clip(1 - points[:, 1] / 0.13, 0, 1) ** 1.6 * (0.42 + 0.25 * noise(points * 9)))
            colours = colours * (1 - foot)[:, None] + linear(0x6A5638) * foot[:, None]
        wet = np.clip(noise(points * 4.3 + 3) + noise(points * 11 + 5) * 0.5 + moss * 1.1 - 0.62, 0, 1) * np.clip(normals[:, 1] * 1.6, 0, 1) * np.where(moss > 0, 1, 0)
        wet = np.clip(wet * 1.7, 0, 0.8)
        colours = colours * (1 - wet)[:, None] + linear(0x71833B) * wet[:, None]
        shaded = colours * (1 - shade * (1 - light))[:, None]
        # Creases turn warm and deep, not grey.
        shaded = shaded * (1 + (1 - light)[:, None] * np.array((0.16, -0.02, -0.08)))
        lit = np.array(glow)[:, None]
        bright = np.array([c for part in self.parts for c in part.colours])
        shaded = np.clip(shaded * (1 - lit) + bright * lit, 0, 1)
        still = 1 - np.clip(points[:, 1:2] / sway, 0, 1) ** 1.6 if sway else 1 - lit
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([(p[0], -p[2], p[1]) for p in points.tolist()], [], triangles)
        mesh.polygons.foreach_set("use_smooth", [True] * len(triangles))
        mesh.normals_split_custom_set_from_vertices([(n[0], -n[2], n[1]) for n in normals.tolist()])
        layer = mesh.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        layer.data.foreach_set("color", np.concatenate([shaded, still], axis=1).ravel().tolist())
        mesh.materials.append(material)
        obj = bpy.data.objects.new(self.name, mesh)
        collection.objects.link(obj)
        return obj


def split(part, longest):
    """Cuts a part's triangles until no edge is longer than ``longest``, and returns them. Paint and shade need points to lie on."""
    middle, todo, done = {}, list(part.triangles), []
    while todo:
        t = todo.pop()
        p = [np.asarray(part.points[i]) for i in t]
        edges = [np.linalg.norm(p[(k + 1) % 3] - p[k]) for k in range(3)]
        k = int(np.argmax(edges))
        area = np.linalg.norm(np.cross(p[1] - p[0], p[2] - p[0]))
        # Long and narrow things, such as boards, are not worth it.
        if edges[k] <= longest or area / edges[k] < longest * 0.45:
            done.append(t)
            continue
        a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
        key = (min(a, b), max(a, b))
        if key not in middle:
            middle[key] = len(part.points)
            part.points.append((np.asarray(part.points[a]) + part.points[b]) / 2)
            part.normals.append(unit(np.asarray(part.normals[a]) + part.normals[b]))
            part.colours.append((np.asarray(part.colours[a]) + part.colours[b]) / 2)
        m = middle[key]
        todo += [(a, m, c), (m, b, c)]
    return done


def noise(points):
    """Smooth noise from -1 to 1 at every point, the same in every run."""
    base = np.floor(points).astype(np.int64)
    f = points - base
    f = f * f * (3 - 2 * f)

    def corner(dx, dy, dz):
        h = ((base[:, 0] + dx) * 374761393 + (base[:, 1] + dy) * 668265263 + (base[:, 2] + dz) * 2147483647) & 0xFFFFFFFF
        h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((h ^ (h >> 16)) & 0xFFFF) / 0xFFFF * 2 - 1
    total = np.zeros(len(points))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                share = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                total += share * corner(dx, dy, dz)
    return total


def directions(count):
    """Evenly spread directions of the upper half, more of them near the pole."""
    out = []
    for i in range(count):
        r = math.sqrt((i + 0.5) / count)
        a = i * math.pi * (3 - math.sqrt(5))
        out.append((r * math.cos(a), r * math.sin(a), math.sqrt(max(0.0, 1 - r * r))))
    return out


def occlusion(points, normals, triangles, ground, rays, reach=0.55):
    """How much of the sky each point sees, 0.3 to 1, with the ground below it."""
    tree = BVHTree.FromPolygons(points.tolist(), [list(t) for t in triangles])
    middles, counts = np.zeros_like(points), np.zeros(len(points))
    corners_ = np.array(triangles)
    centres = points[corners_].mean(axis=1)
    for k in range(3):
        np.add.at(middles, corners_[:, k], centres)
        np.add.at(counts, corners_[:, k], 1)
    middles = np.where(counts[:, None] > 0, middles / np.maximum(counts, 1)[:, None], points)
    # Points that lie together and look the same way see the same.
    keys = np.concatenate([np.round(points, 3), np.round(normals, 1), np.round(middles, 2)], axis=1)
    _, first, same = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    p, n, m = points[first], normals[first], middles[first]
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    side = np.cross(n, np.where(np.abs(n[:, 1:2]) < 0.9, v(0, 1, 0), v(1, 0, 0)))
    side = side / np.linalg.norm(side, axis=1, keepdims=True)
    other = np.cross(n, side)
    # A corner lies on its neighbours' faces: look from a little inside the face.
    start = p + (m - p) * 0.12 + n * 0.006
    starts, cast = start.tolist(), tree.ray_cast
    open_ = np.zeros(len(p))
    for x, y, z in directions(rays):
        d = side * x + other * y + n * z
        far = np.array([reach if hit is None else hit for hit in (cast(s, t, reach)[3] for s, t in zip(starts, d.tolist()))])
        if ground:
            down = d[:, 1] < -1e-6
            far[down] = np.minimum(far[down], np.maximum(0.0, start[down, 1]) / -d[down, 1])
        open_ += np.minimum(1.0, far / reach) ** 0.7
    return (0.3 + 0.7 * open_ / rays)[same.ravel()]


# ---------------------------------------------------------------- a file of pieces

def material(name, roughness=0.85):
    """The one material of a file: what the vertices are painted with, and nothing else."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    tree = mat.node_tree
    shader = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = 0.0
    colours = tree.nodes.new("ShaderNodeVertexColor")
    colours.layer_name = "Color"
    tree.links.new(colours.outputs["Color"], shader.inputs["Base Color"])
    return mat


def export(output_path, arguments, names, build, recipe):
    """Builds the pieces called ``names`` with ``build(name, collection)``, which returns an object and its numbers for the game, and
    writes them to one GLB. Returns what the build records of them."""
    if not isinstance(arguments, dict) or arguments.get("schemaVersion") != 1 or set(arguments) - {"schemaVersion", "pieces"}:
        raise ValueError(f"{recipe} arguments must be exactly {{schemaVersion: 1}} with an optional pieces list")
    pieces = {}
    for name in arguments.get("pieces") or list(names):
        obj, values = build(name, bpy.context.scene.collection)
        obj.select_set(True)
        points = [(p.co.x, p.co.z, -p.co.y) for p in obj.data.vertices]
        pieces[name] = {
            "triangles": len(obj.data.polygons), **values,
            "bounds": {"min": [round(min(p[i] for p in points), 4) for i in range(3)], "max": [round(max(p[i] for p in points), 4) for i in range(3)]},
        }
    bpy.ops.export_scene.gltf(
        filepath=output_path, export_format="GLB", use_selection=True, export_yup=True, export_texcoords=False, export_normals=True, export_tangents=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False, export_extras=False)
    return {"recipe": recipe, "unit": "meter", "axes": "right-handed-y-up", "facing": "+Z", "pieces": pieces}


class Module:
    """The names of a declared input, as attributes."""

    def __init__(self, names):
        self.__dict__.update(names if isinstance(names, dict) else vars(names))
