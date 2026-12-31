"""What grows and lies about in Raid Defense (kits/raid-nature.md): trees that people fell and their stumps, bushes, flowers, ferns
and boulders, in the style of the settlement and painted with the same shapes (``raid_shapes.py``, the Python input ``shapes``).

One run builds one GLB in which every piece is a node of its own at the origin. The pieces share one untextured material. The alpha
of the vertex colour says how far the wind moves a point: 1 not at all, 0 fully.

Frame: metres, glTF right-handed, +Y up, the origin on the ground where the thing stands. A cell of the game is 1 m.
"""
import math

import bpy
import numpy as np

S = None  # raid_shapes.py

BARK, BARK_LIGHT, CUT = 0x6A4B35, 0x8A6848, 0xE3BF88
PINE, PINE_LIGHT = 0x2F5F43, 0x5C8E54
STONES = (0xA49C8E, 0x949089, 0xB3AA98)

PIECES = {}


def piece(name, sway=0.0, crook=0.0, fine=0.3, **values):
    """Registers a builder. ``sway`` is the height up to which the wind has more and more hold on it, ``fine`` how close its paint is."""
    def register(build):
        PIECES[name] = (build, {**values, **({"sways": True} if sway else {})}, sway, crook, fine)
        return build
    return register


# ---------------------------------------------------------------- trees

def trunk(s, points, radii, colour=BARK, sides=7, roots=4):
    """A trunk through ``points``, thicker at its foot, with roots that hold on to the ground."""
    for (a, b), (r0, r1) in zip(zip(points, points[1:]), zip(radii, radii[1:])):
        s.rod(a, b, (r0, r1), colour, sides, loose=False, caps=(False, False))
    foot = np.asarray(points[0], float)
    for i in range(roots):
        a = i * math.tau / 4 + 0.6 * S.wobble(s.name, "root", i)
        d = S.v(math.cos(a), 0, math.sin(a))
        s.rod(foot + d * radii[0] * 0.3 + S.UP * radii[0] * 1.3, foot + d * radii[0] * 2.1 - S.UP * 0.01, (radii[0] * 0.55, radii[0] * 0.16), colour, 5, loose=False, caps=(False, False))


def skirt(s, y, high, radius, tone, light, spikes=9, turn=0.0, lean=(0, 0), droop=0.32, middle=(0, 0, 0)):
    """One storey of a fir: branches as points of a star that hang down at their tips, light at the ends and dark within."""
    part, c = s.part(tone, loose=False)
    tip = S.linear(light) * (1 + 0.12 * S.wobble(part.name, "tip"))
    n = spikes * 2
    top = S.v(lean[0], y + high, lean[1])
    ring, edge = [], []
    for i in range(n):
        a = math.tau * (i + turn) / n
        d = S.v(math.cos(a), 0, math.sin(a))
        far = radius * ((1.0 + 0.13 * S.wobble(part.name, i)) if i % 2 == 0 else 0.7)
        low = y - radius * droop * (0.75 + 0.3 * S.wobble(part.name, i, "low")) if i % 2 == 0 else y + radius * 0.06
        ring.append(S.v(lean[0], 0, lean[1]) + d * radius * 0.5 + S.UP * (y + high * 0.42))
        edge.append(S.v(lean[0], 0, lean[1]) + d * far + S.UP * low)

    def up(p):
        return S.unit(S.unit((p - S.v(*middle)) * (1, 0.55, 1)) + S.UP * 0.55)
    points = [top] + ring + edge
    colours = [c * 0.95] + [c * 0.86] * n + [tip if i % 2 == 0 else c * 0.8 for i in range(n)]
    faces = []
    for i in range(n):
        k = (i + 1) % n
        faces += [[0, 1 + k, 1 + i], [1 + i, 1 + k, 1 + n + k, 1 + n + i]]
    s.put(part, points, [up(p) for p in points], np.array(colours), faces)
    below = [S.v(lean[0], y + high * 0.2, lean[1])] + edge
    s.put(part, below, [-S.UP * 0.6 + up(p) * 0.4 for p in below], c * 0.42, [[0, 1 + i, 1 + (i + 1) % n] for i in range(n)])


def fir(tall, wide, storeys, spikes, tones=(PINE, PINE_LIGHT)):
    def build(s):
        s.vary = 0.08
        bend = [0.03 * S.wobble(s.name, "lean", k) for k in range(2)]
        trunk(s, [(0, 0, 0), (bend[0] * 0.5, tall * 0.4, bend[1] * 0.5), (bend[0], tall * 0.9, bend[1])], (0.06, 0.045, 0.015), BARK, 7 if spikes > 6 else 4, 4 if spikes > 6 else 0)
        low = tall * 0.17
        for k in range(storeys):
            t = k / storeys
            y = low + (tall - low) * (t ** 0.93) * 0.93
            high = (tall - low) / storeys * (1.75 if k < storeys - 1 else 1.0)
            r = wide * (1 - t) ** 0.82 * (1 + 0.07 * S.wobble(s.name, "wide", k)) + 0.035
            lean = (bend[0] * (0.3 + 0.7 * t) + 0.018 * S.wobble(s.name, k), bend[1] * (0.3 + 0.7 * t) + 0.018 * S.wobble(s.name, k, 1))
            skirt(s, y, min(high, tall - y), r, tones[0], tones[1], max(5, round(spikes * (1 - 0.4 * t))), 0.7 * k, lean, middle=(0, tall * 0.35, 0))
    return build


piece("fir-1", sway=1.5, tall=1.42)(fir(1.42, 0.40, 7, 9))
piece("fir-2", sway=1.3, tall=1.16)(fir(1.16, 0.36, 6, 9, (0x37664A, 0x6E9A56)))
piece("fir-3", sway=1.7, tall=1.68)(fir(1.68, 0.40, 8, 9, (0x2A5542, 0x4F8355)))
# The same from far away.
piece("fir-far", sway=1.5, fine=9.0, tall=1.45)(fir(1.45, 0.41, 4, 5))


def crown(s, blobs, colour, leaves, size, heart, sides=7, rows=5):
    for i, (x, y, z, r) in enumerate(blobs):
        s.foliage((x, y, z), (r, r * 0.86, r), colour if np.isscalar(colour) else colour[i % len(colour)], leaves, size, sides, rows, dent=0.13, heart=heart)


def oak(colours, leaves=26, size=0.048, sides=7, rows=5, few=False):
    def build(s):
        k = S.wobble(s.name, "shape")
        trunk(s, [(0, 0, 0), (0.03 * k, 0.26, 0.02), (0.0, 0.5, 0.0)], (0.075, 0.055, 0.05), BARK, 5 if few else 7, 0 if few else 4)
        blobs = [(0.0, 0.94, 0.0, 0.27), (0.22, 0.74, 0.06, 0.22), (-0.2, 0.76, 0.1, 0.23), (0.03, 0.72, -0.21, 0.22), (0.06, 0.68, 0.22, 0.19)]
        blobs = [(x + 0.03 * S.wobble(s.name, i), y + 0.04 * S.wobble(s.name, i, 1), z + 0.03 * S.wobble(s.name, i, 2), r * (1 + 0.1 * S.wobble(s.name, i, 3))) for i, (x, y, z, r) in enumerate(blobs)]
        if few:
            blobs = [(0, 0.82, 0, 0.36), (0.12, 0.7, 0.12, 0.27)]
        else:
            for x, y, z, r in blobs[1:4]:
                s.rod((0, 0.38, 0), (x * 0.75, y - 0.04, z * 0.75), (0.035, 0.018), BARK, 5, loose=False, caps=(False, False))
        crown(s, blobs, colours, leaves, size, (0, 0.66, 0), sides, rows)
    return build


piece("oak-1", sway=1.4, tall=1.2)(oak((0x5F8B3E, 0x6B9442, 0x557F3C)))
piece("oak-2", sway=1.4, tall=1.2)(oak((0x7C9A3F, 0x8AA646, 0x6F8F3E)))
piece("oak-gold", sway=1.4, tall=1.2)(oak((0xD29A3A, 0xDDAE48, 0xC2842F)))
piece("oak-far", sway=1.4, fine=9.0, tall=1.2)(oak((0x5F8B3E, 0x6B9442), 0, 0.05, 7, 4, few=True))


@piece("birch-1", sway=1.7, tall=1.4)
def birch(s):
    for ox, lean, tall in ((-0.05, -0.05, 1.12), (0.07, 0.1, 0.94)):
        trunk(s, [(ox, 0, 0), (ox + lean * 0.4, tall * 0.5, 0.01), (ox + lean, tall * 0.92, 0.0)], (0.04, 0.032, 0.014), 0xE4DDCB, 7)
        for i in range(6):
            y = 0.1 + i * 0.11
            a = 2.2 * i + ox * 40
            x = ox + lean * 0.4 * y / (tall * 0.5)
            s.box((x + math.cos(a) * 0.033, y, math.sin(a) * 0.033), (0.02, 0.012, 0.028), 0x3C342E, S.turn("y", math.degrees(-a)), loose=False)
    crown(s, [(-0.1, 1.15, 0, 0.19), (-0.18, 0.93, 0.07, 0.17), (0.02, 0.92, -0.1, 0.18), (0.19, 0.98, 0.03, 0.17), (0.17, 0.78, 0.1, 0.15), (-0.06, 0.74, 0.06, 0.14)],
          (0xA3B14B, 0xB4BC55, 0x93A646), 24, 0.04, (0, 0.8, 0))


def stump(radius, high):
    def build(s):
        s.vary = 0.1
        trunk(s, [(0, 0, 0), (0.005, high, 0.0)], (radius * 1.12, radius * 0.92), BARK, 9)
        s.lathe([(radius * 0.92, high), (radius * 0.86, high + 0.006), (0.0, high + 0.008)], CUT, 9, (0.005, 0, 0), loose=False, cap=False)
        for r in (0.62, 0.34):
            s.lathe([(radius * r, high + 0.0085), (radius * (r - 0.1), high + 0.009)], 0xB98F5C, 9, (0.005, 0, 0), loose=False, cap=False)
        # The splinter where the tree broke off.
        s.box((radius * 0.35, high + 0.02, -radius * 0.55), (radius * 0.7, 0.05, radius * 0.18), CUT, S.turn("y", 30), taper=(0.4, 0.4), loose=False)
        for i in range(5):
            a = i * 2.3
            s.ball((math.cos(a) * radius * 1.7, 0.006, math.sin(a) * radius * 1.6), (0.02, 0.008, 0.013), CUT, 5, 3, loose=False)
    return build


piece("stump-1", crook=0.01)(stump(0.085, 0.12))
piece("stump-2", crook=0.01)(stump(0.065, 0.09))


@piece("sapling-1", sway=0.7)
def sapling_fir(s):
    s.rod((0, 0, 0), (0, 0.2, 0), 0.016, BARK_LIGHT, 5, loose=False, caps=(False, False))
    for k in range(4):
        t = k / 4
        skirt(s, 0.07 + t * 0.3, 0.17, 0.15 * (1 - t) ** 0.8 + 0.02, 0x4A7A4C, 0x8DB35C, 6, 0.7 * k, middle=(0, 0.1, 0))


@piece("sapling-2", sway=0.7)
def sapling_oak(s):
    s.rod((0, 0, 0), (0.01, 0.2, 0), (0.014, 0.01), BARK_LIGHT, 5, loose=False, caps=(False, False))
    crown(s, [(0.0, 0.29, 0.0, 0.1), (0.05, 0.22, 0.04, 0.07)], (0x86A948, 0x95B552), 14, 0.03, (0, 0.2, 0), 6, 4)


# ---------------------------------------------------------------- undergrowth

@piece("bush-1", sway=0.9)
def bush_round(s):
    crown(s, [(0.0, 0.12, 0.0, 0.15), (0.13, 0.09, 0.05, 0.11), (-0.1, 0.08, 0.08, 0.1)], (0x567F3C, 0x638B40), 18, 0.036, (0, 0.05, 0), 7, 4)


@piece("bush-2", sway=0.9)
def bush_berries(s):
    crown(s, [(0.0, 0.1, 0.0, 0.13), (-0.11, 0.08, 0.02, 0.1)], (0x6E8D3D, 0x7D9A46), 16, 0.034, (0, 0.04, 0), 7, 4)
    for i in range(9):
        a = i * 2.4
        s.ball((math.cos(a) * 0.1 - 0.03, 0.12 + 0.05 * S.wobble("berry", i), math.sin(a) * 0.1 + 0.01), 0.013, 0xD8573F, 5, 3, loose=False)


@piece("fern", sway=0.6)
def fern(s):
    for i in range(8):
        a = i * math.tau / 8 + 0.3 * S.wobble("fern", i)
        d = S.v(math.cos(a), 0, math.sin(a))
        side = S.v(-d[2], 0, d[0])
        part, c = s.part(0x5E8C42, loose=False)
        long = 0.17 + 0.03 * S.wobble("fern", i, "long")
        spine = [d * long * t + S.UP * (0.13 * math.sin(math.pi * min(1, t * 0.8 + 0.08)) * (1.1 - 0.3 * t)) for t in (0.05, 0.35, 0.7, 1.0)]
        wide = (0.01, 0.032, 0.024, 0.0)
        for k in range(3):
            q = [spine[k] - side * wide[k], spine[k] + side * wide[k], spine[k + 1] + side * wide[k + 1], spine[k + 1] - side * wide[k + 1]]
            shade = [c * (0.6 + 0.25 * k)] * 2 + [c * (0.85 + 0.25 * k)] * 2
            n = S.unit(S.UP + d * 0.3)
            s.put(part, q, [n] * 4, shade, [[0, 1, 2, 3]])
            s.put(part, q, [n] * 4, [x * 0.7 for x in shade], [[3, 2, 1, 0]])


def meadow(petals, heart, high=0.13, count=7, size=0.021):
    """A patch of flowers on their stalks."""
    def build(s):
        for i in range(count):
            a, r = i * 2.4, 0.02 + 0.115 * math.sqrt(i / count)
            x, z = math.cos(a) * r, math.sin(a) * r
            tall = high * (1 + 0.3 * S.wobble(s.name, i))
            top = S.v(x * 1.25, tall, z * 1.25)
            s.rod((x, 0, z), top, (0.005, 0.004), 0x6C8E42, 3, loose=False, caps=(False, False))
            colour = petals[i % len(petals)]
            part, c = s.part(colour, loose=False)
            for k in range(5):
                b = math.tau * k / 5 + i
                d = S.v(math.cos(b), 0.35, math.sin(b))
                s.leaf(part, top + S.unit(d) * size * 0.75, S.unit(S.UP + S.v(math.cos(b), 0, math.sin(b)) * 0.4), size * 0.95, c, S.UP, b)
            s.ball(top + S.UP * 0.006, size * 0.38, heart, 5, 3, loose=False)
        for i in range(6):
            a = i * 1.9
            part, c = s.part(0x6B8E40, loose=False)
            s.leaf(part, S.v(math.cos(a) * 0.07, 0.025, math.sin(a) * 0.07), S.unit(S.UP + S.v(math.cos(a), 0, math.sin(a)) * 0.6), 0.04, c, S.UP, a)
    return build


piece("flowers-1", sway=0.45)(meadow((0xF7F3E8, 0xFFFFFF), 0xF0B93A))
piece("flowers-2", sway=0.45)(meadow((0xF3CF52, 0xF7DB73), 0xC9812B, 0.1, 8, 0.018))
piece("flowers-3", sway=0.45)(meadow((0x9A7FD1, 0xB59AE0, 0x7F86D8), 0xF5E3A0, 0.15))


@piece("grass", sway=0.42)
def grass(s):
    """A tuft of seven blades with one side each; the game colours it like the ground it stands on."""
    part, _ = s.part(0xFFFFFF, loose=False, vary=0.0)
    for i in range(7):
        a = i * 2.4 + 0.5 * S.wobble("blade", i)
        d, out = S.v(math.cos(a), 0, math.sin(a)), 0.012 + 0.045 * math.sqrt(i / 7)
        tall = 0.115 * (1 + 0.35 * S.wobble("blade", i, "tall"))
        side = S.v(-math.sin(a * 1.7), 0, math.cos(a * 1.7)) * 0.0095
        root, tip = d * out, d * (out + tall * 0.38) + S.UP * tall
        middle = d * (out + tall * 0.1) + S.UP * tall * 0.55
        q = [root - side, root + side, middle + side * 0.8, middle - side * 0.8, tip]
        s.put(part, q, [S.UP] * 5, [S.v(0.5, 0.5, 0.5)] * 2 + [S.v(0.8, 0.8, 0.8)] * 2 + [S.v(1, 1, 1)], [[0, 1, 2, 3], [3, 2, 4]])


@piece("reeds", sway=0.8)
def reeds(s):
    for i in range(9):
        a, r = i * 2.4, 0.03 + 0.12 * math.sqrt(i / 9)
        x, z = math.cos(a) * r, math.sin(a) * r
        tall = 0.42 * (1 + 0.28 * S.wobble("reed", i))
        s.rod((x, -0.05, z), (x * 1.3, tall, z * 1.3), (0.008, 0.004), 0x87994A, 4, loose=False, caps=(False, False))
        if i % 3 == 0:
            s.rod((x * 1.28, tall * 0.8, z * 1.28), (x * 1.3, tall * 1.02, z * 1.3), 0.014, 0x7A4E2E, 6, loose=False)


@piece("mushrooms")
def mushrooms(s):
    for x, z, r in ((0, 0, 0.032), (0.055, 0.03, 0.022), (-0.035, 0.045, 0.018)):
        s.rod((x, 0, z), (x, r * 1.5, z), (r * 0.4, r * 0.3), 0xEFE6D2, 6, loose=False, caps=(False, False))
        s.lathe([(r, r * 1.3), (r * 0.9, r * 1.75), (r * 0.5, r * 2.1), (0.0, r * 2.2)], 0xC8503A, 8, (x, 0, z), loose=False, cap=False)


@piece("fallen-log")
def fallen_log(s):
    s.rod((-0.24, 0.05, 0.02), (0.22, 0.045, -0.02), (0.056, 0.045), BARK, 9, ends=CUT, loose=False)
    s.parts[-1].moss = 0.8
    s.rod((0.05, 0.07, 0.0), (0.12, 0.15, 0.05), (0.018, 0.012), BARK, 5, ends=CUT, loose=False)


# ---------------------------------------------------------------- stone

def boulder(s, centre, radius, key, colour, cuts=13, sides=11, rows=8, moss=0.7):
    """A boulder as a hammer would leave it: a ball cut flat from many sides, each cut with its own light."""
    centre, r = np.asarray(centre, float), np.broadcast_to(np.asarray(radius, float), (3,))
    planes = []
    for i in range(cuts):
        y = 1 - 2 * (i + 0.5) / cuts
        a = i * 2.39996 + S.wobble(key, i) * 0.6
        planes.append((S.unit(S.v(math.sqrt(1 - y * y) * math.cos(a), y + 0.2 * S.wobble(key, i, "y"), math.sqrt(1 - y * y) * math.sin(a))), 0.72 + 0.13 * S.wobble(key, i, "deep")))

    def cut(d):
        d = S.unit(d)
        far = min([k / (d @ n) for n, k in planes if d @ n > 1e-3] + [1.0])
        return d * far
    grid = [[cut(S.v(math.sin(math.pi * k / rows) * math.cos(math.tau * (i + 0.5 * (k % 2)) / sides), math.cos(math.pi * k / rows), math.sin(math.pi * k / rows) * math.sin(math.tau * (i + 0.5 * (k % 2)) / sides)))
             for i in range(sides)] for k in range(rows + 1)]
    part, c = s.part(colour, loose=False)
    part.moss = moss
    for k in range(rows):
        for i in range(sides):
            j = (i + 1) % sides
            a, b, e, f = grid[k][i], grid[k][j], grid[k + 1][j], grid[k + 1][i]
            triangles = ((a, b, f), (b, e, f)) if k % 2 == 0 else ((a, b, e), (a, e, f))
            for t in triangles:
                n = np.cross((t[1] - t[0]) * r, (t[2] - t[0]) * r)
                if np.linalg.norm(n) < 1e-9:
                    continue
                n = S.unit(n)
                middle = sum(t) / 3
                order = [0, 1, 2]
                if n @ (middle * r) < 0:
                    n, order = -n, [2, 1, 0]
                soft = [S.unit(n * 0.8 + S.unit(p / r) * 0.35) for p in t]
                light = 0.86 + 0.26 * max(0.0, n[1]) + 0.05 * S.wobble(key, k, i)
                s.put(part, [centre + p * r for p in t], soft, c * light, [order])
    return part


def rocks(places, small):
    def build(s):
        for i, (x, y, z, rx, ry, rz) in enumerate(places):
            boulder(s, (x, y, z), (rx, ry, rz), f"{s.name}{i}", STONES[i % 3])
        for i, (x, z, r) in enumerate(small):
            boulder(s, (x, r * 0.4, z), (r, r * 0.75, r * 0.9), f"{s.name}-{i}", STONES[(i + 1) % 3], 9, 7, 5)
        s.grass([(0.42, 0.2), (-0.4, 0.28), (0.12, 0.46), (-0.3, -0.38)], 0x8AA04A, 0.1)
    return build


piece("rock-1", crook=0.01)(rocks([(0.0, 0.24, -0.04, 0.46, 0.5, 0.4), (0.24, 0.1, 0.22, 0.24, 0.24, 0.22)], [(-0.36, 0.28, 0.1), (0.42, -0.22, 0.08), (-0.1, 0.42, 0.07)]))
piece("rock-2", crook=0.01)(rocks([(-0.12, 0.3, 0.02, 0.36, 0.62, 0.36), (0.24, 0.16, -0.1, 0.27, 0.36, 0.3)], [(0.22, 0.32, 0.11), (-0.4, 0.3, 0.07), (0.4, 0.2, 0.06)]))
piece("rock-3", crook=0.01)(rocks([(0.08, 0.14, 0.0, 0.46, 0.34, 0.42), (-0.24, 0.16, 0.12, 0.25, 0.34, 0.26)], [(0.32, 0.36, 0.09), (-0.36, -0.28, 0.1), (0.0, 0.44, 0.06)]))


@piece("pebbles")
def pebbles(s):
    for i, (x, z, r) in enumerate(((0, 0, 0.05), (0.09, 0.03, 0.032), (-0.06, 0.07, 0.028), (0.03, -0.08, 0.024))):
        boulder(s, (x, r * 0.35, z), (r, r * 0.7, r * 0.85), f"pebble{i}", STONES[i % 3], 8, 6, 4)


# ---------------------------------------------------------------- the file

def build(name, collection, mat, rays=32):
    make, values, sway, crook, fine = PIECES[name]
    s = S.Shape(name)
    make(s)
    return s.object(collection, mat, rays=rays, crook=crook, sway=sway, fine=fine, shade=0.7 if sway else 0.9), values


def generate(output_path, arguments, inputs):
    global S
    shapes = inputs.load_source("shapes")
    S = shapes["Module"](shapes) if isinstance(shapes, dict) else shapes
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = S.material("raid-nature", 0.9)
    return S.export(output_path, arguments, PIECES, lambda name, collection: build(name, collection, mat), "raid-nature-v1")
