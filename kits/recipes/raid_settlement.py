"""The Raid Defense settlement (kits/raid-settlement.md): a crooked frontier town of timber, field stone and shingle on 1 m cells, its
towers with the parts that aim and fire, its building sites, damage and ruins, the raiders' gates, roads, shots and stock.

One run builds one GLB in which every piece is a node of its own at the origin. The pieces share one untextured material whose
colour is painted into the vertices; ``raid_shapes.py`` (the Python input ``shapes``) lays them. A piece's numbers for
the game (where a turret turns, where stock lies, where a shot starts) are its node's extras.

Frame: metres, glTF right-handed, +Y up, front +Z, the origin in the middle of the cell on the ground. A part that turns has its
origin where it turns. Whatever aims looks along +Z.

Settlers are blue and gold over warm timber, raiders red and black: that is how a player tells them apart from far away.
"""
import math

import bpy
import numpy as np

S = None  # raid_shapes.py

TIMBER, TIMBER_LIGHT, TIMBER_DARK, CUT = 0x8F633E, 0xB98A55, 0x5D4029, 0xE3BF88
BARK = 0x6E4D35
STONE, STONE_LIGHT, STONE_DARK = 0xA59D8E, 0xC1B8A4, 0x7F7A72
STONES = (0xA79F8F, 0x948F87, 0xB9AF9B, 0x9C907D, 0x8A8C8E)
STONES_LIGHT = (0xC4BBA7, 0xB4AC9C, 0xCFC5AF, 0xA9A294)
PLASTER, STRAW, THATCH = 0xEADCBD, 0xD9AF5C, 0xC79F55
BLUE, BLUE_DARK, SHINGLE, SHINGLE_DARK = 0x3A668C, 0x284C6E, 0xA96048, 0x763F32
OCHRE, ROSE, SLATE = 0xB58250, 0x91594B, 0x5F6E7E
IRON, IRON_LIGHT, BRONZE, GOLD = 0x454C53, 0x8A949B, 0xB27A38, 0xE2AC3E
RED, RED_DARK, BLACK, BONE = 0xBB3527, 0x7C211B, 0x2B2527, 0xE8DFC8
ROPE, CLOTH, EARTH, GRAVEL = 0xC9AE80, 0xE9E2CF, 0x7E6143, 0xAD9470
LAMP, FIRE, EMBER = 0xFFD07A, 0xFFB03A, 0xFF9632
LEAF, LEAF_DARK = 0x6B8F3E, 0x4C7038
PETALS = (0xE86A6A, 0xF4C95A, 0xF2EFE6, 0xC98BD0)

PIECES = {}


def piece(name, hurt=None, crook=0.0, **values):
    """Registers a builder. ``hurt`` also makes ``<name>-hurt``, the same thing after a fight; ``crook`` is how bent it stands."""
    def register(build):
        PIECES[name] = (build, values, None, crook)
        if hurt is not None:
            PIECES[f"{name}-hurt"] = (build, values, hurt, crook)
        return build
    return register


def corners(half):
    return [(x * half, z * half) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


# ---------------------------------------------------------------- shared furniture

def window(s, x, y, z, facing=0, wide=0.13, high=0.15, lit=True, shutters=None, box=False):
    """A small window with a frame, a cross and a sill; it glows at night. ``shutters`` is their colour, ``box`` puts flowers below."""
    r = S.turn("y", facing)
    o = np.array((x, y, z), float)
    s.box(o, (wide + 0.055, high + 0.055, 0.045), TIMBER_DARK, r, loose=False, skip="z", bevel=0.007)
    s.box(o + r @ S.v(0, 0, 0.016), (wide, high, 0.02), LAMP if lit else 0x3B4A55, r, loose=False, glow=1.0 if lit else 0.0, skip="z")
    s.box(o + r @ S.v(0, 0, 0.026), (0.016, high, 0.014), TIMBER_DARK, r, loose=False, skip="z")
    s.box(o + r @ S.v(0, high * 0.08, 0.026), (wide, 0.014, 0.014), TIMBER_DARK, r, loose=False, skip="z")
    s.box(o + r @ S.v(0, -high / 2 - 0.035, 0.028), (wide + 0.1, 0.026, 0.07), TIMBER_LIGHT, r, bevel=0.006, loose=True)
    if shutters is not None:
        for side in (-1, 1):
            swing = r @ S.turn("y", -side * 24)
            s.box(o + r @ S.v(side * (wide * 0.76 + 0.03), 0, 0.034), (wide * 0.5, high + 0.03, 0.018), shutters, swing, bevel=0.005, loose=True)
    if box:
        s.box(o + r @ S.v(0, -high / 2 - 0.05, 0.065), (wide + 0.06, 0.045, 0.055), TIMBER, r, bevel=0.008, loose=True)
        s.flowers([o + r @ S.v((k - 1.5) * (wide + 0.02) / 3.4, -high / 2 - 0.012, 0.07 + 0.008 * (k % 2)) for k in range(4)], PETALS[:3], 0.019)


def door(s, x, z, facing=0, wide=0.2, high=0.34, y=0.0, colour=BLUE_DARK):
    """A door of three boards under an arch, with iron bands and a step."""
    r = S.turn("y", facing)
    o = np.array((x, y, z), float)
    arch = [(-wide / 2 - 0.04, 0), (wide / 2 + 0.04, 0), (wide / 2 + 0.04, high * 0.72), (wide * 0.3 + 0.03, high * 0.98), (0, high + 0.05), (-wide * 0.3 - 0.03, high * 0.98), (-wide / 2 - 0.04, high * 0.72)]
    s.slab(arch, 0.05, TIMBER_DARK, o, r, loose=False)
    for k in range(3):
        a = wide / 3
        top = high * (1.0 if k == 1 else 0.86)
        s.box(o + r @ S.v((k - 1) * a, top / 2, 0.022), (a - 0.006, top - 0.01, 0.03), colour, r, loose=False, skip="z", bevel=0.004)
    for t in (0.22, 0.66):
        s.box(o + r @ S.v(0, high * t, 0.04), (wide * 0.94, 0.018, 0.012), IRON, r, loose=False, skip="z")
    s.ball(o + r @ S.v(wide * 0.3, high * 0.45, 0.05), 0.014, GOLD, 5, 3, loose=False)
    s.box(o + r @ S.v(0, 0.015, 0.08), (wide + 0.12, 0.035, 0.13), STONE_LIGHT, r, bevel=0.01, loose=False)


def banner(s, x, y, z, facing=0, wide=0.17, long=0.34, colour=BLUE, sign=GOLD):
    """Cloth hanging from a bar, bordered, with a sign on it."""
    r = S.turn("y", facing)
    o = np.array((x, y, z), float)
    s.rod(o + r @ S.v(-wide * 0.72, 0, 0.022), o + r @ S.v(wide * 0.72, 0, 0.022), 0.012, TIMBER_DARK, 5, loose=False)
    s.slab([(-wide / 2, 0), (wide / 2, 0), (wide / 2, -long), (0, -long * 0.78), (-wide / 2, -long)], 0.012, sign, o + r @ S.v(0, 0, 0.018), r)
    inner = wide / 2 - 0.018
    s.slab([(-inner, -0.01), (inner, -0.01), (inner, -long * 0.9), (0, -long * 0.71), (-inner, -long * 0.9)], 0.012, colour, o + r @ S.v(0, 0, 0.025), r)
    s.slab([(0, 0.042), (0.034, 0), (0, -0.042), (-0.034, 0)], 0.01, sign, o + r @ S.v(0, -long * 0.38, 0.035), r)


def shield(s, x, y, z, facing=0, size=0.085, colour=BLUE):
    """A round shield hung on a wall."""
    r = S.turn("y", facing) @ S.turn("x", 90)
    s.at((x, y, z), r)
    s.lathe([(size, 0.0), (size, 0.014), (size * 0.8, 0.024)], GOLD, 10, loose=True, cap=False)
    s.lathe([(size * 0.8, 0.024), (size * 0.3, 0.034), (0.0, 0.036)], colour, 10, loose=True, cap=False)
    s.ball((0, 0.036, 0), (size * 0.26, 0.018, size * 0.26), GOLD, 6, 3, loose=True)
    s.at()


def lantern(s, x, y, z, reach=0.07, facing=0):
    """A lamp on an iron arm; it glows at night."""
    r = S.turn("y", facing)
    o = np.array((x, y, z), float)
    s.beam(o, o + r @ S.v(0, 0.01, reach), 0.014, IRON)
    p = o + r @ S.v(0, -0.05, reach)
    s.lamps.append(p)
    s.box(p, (0.036, 0.05, 0.036), LAMP, r, loose=False, glow=1.0)
    s.lathe([(0.034, 0.025), (0.0, 0.05)], IRON, 4, p, loose=False, cap=False, start=0.5)
    s.box(p - S.UP * 0.028, (0.046, 0.012, 0.046), IRON, r, loose=False)


def crate(s, x, y, z, size=0.16, yaw=0.0, colour=TIMBER_LIGHT):
    r = S.turn("y", yaw)
    o = np.array((x, y + size / 2, z), float)
    s.box(o, (size * 0.94, size * 0.94, size * 0.94), colour, r, loose=True)
    for a in (-1, 1):
        for b in (-1, 1):
            s.box(o + r @ S.v(a * size * 0.44, 0, b * size * 0.44), (size * 0.15, size, size * 0.15), TIMBER, r, bevel=size * 0.03, loose=True)
        s.box(o + S.v(0, a * size * 0.43, 0), (size * 1.02, size * 0.14, size * 1.02), TIMBER, r, bevel=size * 0.03, loose=True)


def barrel(s, x, y, z, radius=0.075, high=0.18, colour=TIMBER, water=False):
    s.lathe([(radius * 0.8, y), (radius * 0.98, y + high * 0.3), (radius, y + high * 0.5), (radius * 0.98, y + high * 0.7), (radius * 0.8, y + high)], colour, 10, (x, 0, z), loose=True)
    s.lathe([(radius * 0.7, y + high + 0.002), (0.0, y + high + 0.002)], 0x5C93A8 if water else TIMBER_DARK, 10, (x, 0, z), loose=True, cap=False)
    for k in (0.2, 0.8):
        s.lathe([(radius * 0.95, y + high * k - 0.012), (radius * 0.97, y + high * k + 0.012)], IRON, 10, (x, 0, z), loose=True, cap=False)


def sack(s, x, y, z, size=0.08, colour=0xCDB88C):
    s.ball((x, y + size * 0.72, z), (size, size * 0.8, size * 0.9), colour, 7, 5, loose=True, dent=0.07)
    s.lathe([(size * 0.2, y + size * 1.35), (size * 0.34, y + size * 1.68)], colour, 6, (x, 0, z), loose=True)


def stones(s, places, colour=STONE):
    for x, z, size in places:
        s.ball((x, size * 0.4, z), (size, size * 0.72, size * 0.9), colour, 6, 4, loose=True, dent=0.16).moss = 0.5


def logs_row(s, centre, count, length, radius, along="z", rows=1, colour=BARK):
    """A stack of logs, one row lying in the hollows of the other."""
    x, y, z = centre
    for row in range(rows):
        for i in range(count - row):
            a = (i - (count - row - 1) / 2) * radius * 2.05
            h = y + radius + row * radius * 1.78
            grow = length / 2 + 0.016 * S.wobble(s.name, row, i, "log")
            r = radius * (1 + 0.12 * S.wobble(s.name, row, i, "thick"))
            if along == "z":
                s.rod((x + a, h, z - grow), (x + a, h, z + grow), r, colour, 8, ends=CUT, loose=True)
            else:
                s.rod((x - grow, h, z + a), (x + grow, h, z + a), r, colour, 8, ends=CUT, loose=True)


def posts(s, half_low, half_high, low, high, size, colour=TIMBER, spots=None):
    """Four corner posts that lean in."""
    for x, z in (spots or corners(1)):
        s.beam((x * half_low, low, z * half_low), (x * half_high, high, z * half_high), size, colour)


def brace(s, a, b, size, colour=TIMBER_DARK, loose=True):
    """A board from ``a`` to ``b``."""
    s.beam(a, b, (size, size * 1.4), colour, loose=loose, bevel=0.14)


def crossed(s, half_low, half_high, low, high, size=0.035, sides=(0, 90, 180, 270)):
    """Crossed boards between the corner posts."""
    for facing in sides:
        r = S.turn("y", facing)
        for k in (-1, 1):
            brace(s, r @ S.v(-k * half_low, low, half_low + size * (0.5 + 0.25 * k)), r @ S.v(k * half_high, high, half_high + size * (0.5 + 0.25 * k)), size)


def chimney(s, x, z, low, high, half=0.065):
    s.at((x, 0, z))
    s.masonry(half, low, high, STONES, 0.07, 4, 0.9, long=0.09, bevel=0.009, bulge=0.009)
    s.box((0, high + 0.012, 0), (half * 2.3, 0.035, half * 2.3), STONE_DARK, bevel=0.01, loose=False)
    for k in (-1, 1):
        s.lathe([(0.026, high + 0.02), (0.02, high + 0.075)], 0xA5573B, 7, (k * half * 0.42, 0, 0), loose=True)
    s.at()


def timber_wall(s, wide, deep, low, high, posts_x=(), posts_z=(), size=0.055, colour=TIMBER_DARK, plaster=PLASTER):
    """Four plastered walls in a frame of dark beams that stand a little out. Extra posts at the shares ``posts_x`` of the front
    and the back and ``posts_z`` of the sides, with braces in the corners."""
    s.box((0, (low + high) / 2, 0), (wide, high - low, deep), plaster, loose=False, skip="yY")
    for x in (-1, 1):
        for z in (-1, 1):
            s.beam((x * wide / 2, low - 0.01, z * deep / 2), (x * wide / 2, high + 0.01, z * deep / 2), size * 1.3, colour)
    for z in (-1, 1):
        for y in (low + 0.02, high - 0.02):
            s.beam((-wide / 2, y, z * deep / 2), (wide / 2, y, z * deep / 2), size, colour)
        for t in posts_x:
            s.beam((t * wide / 2, low, z * (deep / 2 + 0.004)), (t * wide / 2, high, z * (deep / 2 + 0.004)), size * 0.85, colour, loose=True)
        for x in (-1, 1):
            t = max([abs(p) for p in posts_x if p * x > 0] or [0.45])
            brace(s, (x * wide / 2 * 0.97, high - (high - low) * 0.42, z * (deep / 2 + 0.006)), (x * wide / 2 * (t + 0.04), high - 0.02, z * (deep / 2 + 0.006)), size * 0.6, colour)
    for x in (-1, 1):
        for y in (low + 0.02, high - 0.02):
            s.beam((x * wide / 2, y, -deep / 2), (x * wide / 2, y, deep / 2), size, colour)
        for t in posts_z:
            s.beam((x * (wide / 2 + 0.004), low, t * deep / 2), (x * (wide / 2 + 0.004), high, t * deep / 2), size * 0.85, colour, loose=True)
        for z in (-1, 1):
            brace(s, (x * (wide / 2 + 0.006), low + 0.03, z * deep / 2 * 0.92), (x * (wide / 2 + 0.006), low + (high - low) * 0.62, z * deep / 2 * 0.5), size * 0.6, colour)


# ---------------------------------------------------------------- the town hall

HALL = {"footprint": [3, 3], "bars": 3.35, "flag": [-0.5, 3.0, -0.22], "smoke": [0.62, 2.28, -0.3], "door": [0, 0, 0.95], "fire": [1.12, 0.04, 1.12],
        "slots": [[-1.24, 0.034, 0.62], [-0.96, 0.034, 1.24], [-1.24, 0.034, 1.24], [-1.24, 0.034, 0.96], [-1.24, 0.184, 1.24], [-1.24, 0.184, 0.96], [-0.96, 0.184, 1.24], [-1.24, 0.184, 0.62]]}


def plaza(s, tones, half=1.44, count=11):
    """Uneven slabs round the hall, low enough to walk over; the outer ones are missing here and there."""
    step = half * 2 / count
    for i in range(count):
        for k in range(count):
            x, z = (i + 0.5) * step - half, (k + 0.5) * step - half
            if abs(x) < 0.72 and abs(z) < 0.62:
                continue
            edge = max(abs(x), abs(z)) > half - step
            chance = (S.wobble("slab", i, k) + 1) / 2
            corner = min(abs(x), abs(z)) > half - step
            if edge and chance < 0.24 or corner:
                continue
            w = S.wobble("slab", i, k, "w")
            part = s.box((x + 0.015 * w, 0.008 + 0.006 * S.wobble("slab", i, k, "y"), z + 0.012 * S.wobble("slab", i, k, "z")), (step * (0.92 + 0.05 * w), 0.05, step * 0.93),
                         tones[int(chance * 97) % len(tones)], S.turn("y", 5 * S.wobble("slab", i, k, "turn")), bevel=0.014, loose=False, skip="y")
            part.moss = 0.35 if edge else 0.1


@piece("town-hall", hurt=0.42, crook=0.012, **HALL)
def town_hall(s):
    plaza(s, (0xB7A486, 0xA89678, 0xC4B293, 0x9F9483))
    # The great house: a stone storey half sunk in its hill, a timbered one that stands out over it.
    s.at((0, 0, -0.08))
    s.masonry(0.60, 0.0, 0.46, STONES, 0.092, 4, 0.985, long=0.19, bevel=0.014, bulge=0.018, rect=(0.84, 0.55))
    for x in np.linspace(-0.8, 0.8, 9):
        s.beam((x, 0.475, -0.58), (x, 0.475, 0.58), 0.05, TIMBER_DARK)
    timber_wall(s, 1.7, 1.12, 0.49, 0.98, (-0.62, -0.28, 0.28, 0.62), (-0.33, 0.33), 0.058)
    for x in (-0.38, 0.38):
        window(s, x * 1.0, 0.75, 0.565, 0, 0.15, 0.2, shutters=BLUE, box=True)
        window(s, x, 0.75, -0.565, 180, 0.15, 0.2, shutters=BLUE)
    for x in (-0.665, 0.665):
        window(s, x, 0.75, 0.565, 0, 0.11, 0.17)
    window(s, 0.855, 0.75, 0.0, 90, 0.16, 0.2, shutters=BLUE, box=True)
    window(s, -0.855, 0.75, 0.0, 270, 0.16, 0.2, shutters=BLUE)
    s.vary = 0.12
    s.roof(1.7, 1.12, 0.97, 1.95, BLUE, 11, 15, 0.03, 0.13, 0x2D5880, gable=PLASTER, sag=0.07, flare=0.45, moss=0.15, board=TIMBER_DARK)
    s.vary = 0.07
    for side in (-1, 1):
        # Timber in the gables, with a round window under the ridge.
        x = side * 0.856
        s.beam((x, 1.0, 0), (x, 1.78, 0), 0.05, TIMBER_DARK)
        s.beam((x, 1.32, -0.33), (x, 1.32, 0.33), 0.05, TIMBER_DARK)
        for z in (-1, 1):
            brace(s, (x, 1.02, z * 0.42), (x, 1.3, z * 0.12), 0.034, TIMBER_DARK)
        window(s, x, 1.14, 0.17, 90 * side, 0.1, 0.13)
        window(s, x, 1.14, -0.17, 90 * side, 0.1, 0.13)
    s.at()
    # The front house over the door, with the sign of the town.
    s.at((0, 0, 0.5))
    timber_wall(s, 0.72, 0.5, 0.49, 1.05, (), (), 0.05)
    window(s, -0.13, 0.8, 0.255, 0, 0.14, 0.2)
    window(s, 0.13, 0.8, 0.255, 0, 0.14, 0.2)
    s.beam((0, 0.5, 0.254), (0, 1.05, 0.254), 0.045, TIMBER_DARK)
    s.at((0, 0, 0.42), S.turn("y", 90))
    s.vary = 0.12
    s.roof(0.66, 0.72, 1.04, 1.68, BLUE, 7, 6, 0.028, 0.1, 0x2D5880, gable=PLASTER, sag=0.03, flare=0.4, moss=0.1, board=GOLD)
    s.vary = 0.07
    s.at()
    s.slab([(math.cos(math.tau * i / 12) * 0.105, math.sin(math.tau * i / 12) * 0.105) for i in range(12)], 0.03, GOLD, (0, 1.27, 0.755), loose=False)
    s.slab([(math.cos(math.tau * i / 12) * 0.082, math.sin(math.tau * i / 12) * 0.082) for i in range(12)], 0.03, BLUE, (0, 1.27, 0.765), loose=False)
    s.slab([(0, 0.06), (0.045, 0), (0, -0.06), (-0.045, 0)], 0.03, GOLD, (0, 1.27, 0.775), loose=False)
    for x in (-0.33, 0.33):
        s.beam((x, 0.0, 0.76), (x, 0.52, 0.76), 0.075, TIMBER)
        s.box((x, 0.045, 0.76), (0.13, 0.11, 0.13), STONE_LIGHT, bevel=0.018, loose=False)
        brace(s, (x, 0.32, 0.755), (x * 0.52, 0.5, 0.755), 0.04, TIMBER)
        lantern(s, x * 1.0, 0.4, 0.79, 0.07)
        banner(s, x * 1.75, 0.5, 0.5, 0, 0.17, 0.36)
    s.beam((-0.4, 0.51, 0.76), (0.4, 0.51, 0.76), 0.07, TIMBER)
    s.box((0, 0.05, 0.66), (0.56, 0.1, 0.34), STONE_LIGHT, bevel=0.016, loose=False)
    s.box((0, 0.028, 0.88), (0.5, 0.06, 0.16), STONE, bevel=0.014, loose=False)
    door(s, 0, 0.505, 0, 0.28, 0.4, 0.09)
    # The tower at the corner, from whose top the flag flies.
    s.at((-0.5, 0, -0.22))
    s.box((0, 1.6, 0), (0.44, 0.9, 0.44), STONE_DARK, loose=False, skip="yY")
    s.masonry(0.225, 1.1, 2.0, STONES_LIGHT, 0.09, 4, 0.96, long=0.13, bevel=0.012, bulge=0.012)
    s.box((0, 2.03, 0), (0.54, 0.06, 0.54), TIMBER_DARK, bevel=0.012, loose=False)
    for x, z in corners(0.2):
        s.beam((x, 2.04, z), (x, 2.36, z), 0.055, TIMBER)
    for facing in (0, 90, 180, 270):
        r = S.turn("y", facing)
        s.box(r @ S.v(0, 2.12, 0.2), (0.4, 0.1, 0.03), TIMBER, r, bevel=0.006, loose=True)
        s.beam(r @ S.v(-0.2, 2.34, 0.2), r @ S.v(0.2, 2.34, 0.2), 0.045, TIMBER_DARK)
        window(s, *(r @ S.v(0, 1.82, 0.222)), facing, 0.09, 0.17)
    # The bell.
    s.lathe([(0.075, 2.1), (0.06, 2.13), (0.045, 2.22), (0.0, 2.25)], GOLD, 9, loose=False, cap=False)
    s.vary = 0.12
    s.cone(0.0, 0.33, 2.86, 2.34, BLUE, 4, 7, 0.1, 0.026, moss=0.1, hips=0x2D5880, flare=0.5)
    s.vary = 0.07
    s.rod((0, 2.8, 0), (0, 3.22, 0), (0.018, 0.012), TIMBER_DARK, 6, loose=False)
    s.ball((0, 3.23, 0), 0.032, GOLD, 7, 4, loose=False)
    s.at()
    chimney(s, 0.62, -0.3, 1.1, 2.16, 0.085)
    # What stands about, outside the way of who comes to the door.
    s.ivy((0.88, 0.02, -0.45), (0.88, 0.9, 0.1), (1, 0, 0), LEAF_DARK, 46, 0.034)
    s.ivy((0.5, 0.02, 0.51), (0.86, 0.62, 0.51), (0, 0, 1), LEAF, 34, 0.032)
    barrel(s, -1.2, 0.03, -1.14, 0.1, 0.24, water=True)
    barrel(s, -0.98, 0.03, -1.22, 0.09, 0.21)
    sack(s, -1.18, 0.03, -0.9, 0.1)
    crate(s, 1.2, 0.03, -1.12, 0.24, 12)
    crate(s, 0.96, 0.03, -1.2, 0.18, -20)
    crate(s, 1.17, 0.27, -1.12, 0.15, 30)
    s.box((-1.24, 0.16, 0.0), (0.15, 0.035, 0.52), TIMBER_LIGHT, bevel=0.01, loose=True)
    for z in (-0.18, 0.18):
        s.box((-1.24, 0.085, z), (0.12, 0.12, 0.045), TIMBER_DARK, loose=True)
    # A bed of flowers on each side of the steps, and a tub with a small tree.
    for x in (-0.62, 0.62):
        s.foliage((x, 0.07, 0.74), (0.13, 0.08, 0.09), LEAF, 16, 0.035, loose=True)
        s.flowers([(x + 0.09 * S.wobble(x, i), 0.13 + 0.02 * S.wobble(x, i, 2), 0.76 + 0.06 * S.wobble(x, i, 3)) for i in range(6)], PETALS, 0.02)
    s.lathe([(0.075, 0.03), (0.1, 0.17)], TIMBER, 9, (1.24, 0, 0.35), loose=True)
    s.rod((1.24, 0.15, 0.35), (1.24, 0.34, 0.35), 0.018, BARK, 5, loose=True)
    s.foliage((1.24, 0.44, 0.35), (0.14, 0.16, 0.14), LEAF, 30, 0.04, loose=True)


@piece("town-hall-ruin", footprint=[3, 3], crook=0.02)
def town_hall_ruin(s):
    plaza(s, (0x8E7E66, 0x7F725E, 0x99896F, 0x6F675B))
    s.box((0, 0.1, -0.08), (1.6, 0.2, 1.1), 0x2E2622, loose=False, skip="y")
    s.at((0, 0, -0.08))
    s.masonry(0.6, 0.0, 0.3, (0x6F6A63, 0x5B5650, 0x7D766B, 0x4A4541), 0.092, 4, 0.97, long=0.19, bevel=0.014, bulge=0.02, rect=(0.84, 0.55))
    s.at((0.45, 0, -0.3))
    s.masonry(0.3, 0.28, 0.52, (0x6F6A63, 0x5B5650, 0x7D766B), 0.092, 4, 0.9, long=0.19, bulge=0.02, rect=(0.38, 0.3))
    s.at()
    s.at((-0.5, 0, -0.22))
    s.masonry(0.225, 0.3, 1.25, (0x857E72, 0x6B665F, 0x57524C), 0.09, 4, 0.92, long=0.13, bulge=0.014)
    s.at()
    for (x, z), high in zip(((0.83, -0.6), (0.83, 0.46), (-0.2, 0.46), (0.25, -0.6)), (0.9, 0.55, 0.4, 0.7)):
        s.beam((x, 0.2, z), (x + 0.12 * S.wobble(x, z), high, z + 0.1 * S.wobble(z, x)), 0.075, 0x33261E, loose=False)
    chimney(s, 0.62, -0.3, 0.2, 1.3, 0.085)
    for i in range(18):
        x, z = 0.75 * S.wobble("beam", i), 0.55 * S.wobble("beam", i, "z")
        r = S.turn("y", 180 * S.wobble("yaw", i)) @ S.turn("z", 26 * S.wobble("lean", i))
        s.box((x, 0.3 + 0.16 * abs(S.wobble("up", i)), z), (0.7, 0.07, 0.07), 0x35281F if i % 3 else TIMBER_DARK, r, bevel=0.01, loose=False)
    for i in range(34):
        r = S.turn("y", 180 * S.wobble("tile", i)) @ S.turn("x", 30 * S.wobble("tilt", i))
        s.box((1.15 * S.wobble("tx", i), 0.36 + 0.1 * S.wobble("ty", i) if i % 2 else 0.05, 1.05 * S.wobble("tz", i)), (0.13, 0.022, 0.14), BLUE_DARK if i % 3 else BLUE, r, loose=False)
    stones(s, [(1.0, 0.5, 0.1), (0.85, 0.9, 0.13), (-1.0, 0.7, 0.12), (-0.5, 1.05, 0.09), (0.2, 1.1, 0.11), (1.1, -0.6, 0.12), (-1.1, -0.5, 0.1)], STONE_DARK)


# ---------------------------------------------------------------- towers

def footing(s, half, level):
    """A tower's feet: stones that become a wall as the tower grows."""
    if level == 1:
        for x, z in corners(half):
            s.at((x, 0, z))
            s.masonry(0.1, 0.0, 0.1, STONES, 0.1, 4, 0.85, long=0.2, bevel=0.02, loose=False)
            s.at()
    else:
        s.masonry(half + 0.07, 0.0, 0.22 if level == 2 else 0.42, STONES, 0.085, 4, 0.95, long=0.17)


def pennant(s, x, z, low, high, colour=BLUE, away=1):
    """A small pointed flag on a pole at a corner."""
    s.rod((x, low, z), (x, high, z), (0.012, 0.009), TIMBER_DARK, 5, loose=False)
    s.ball((x, high, z), 0.018, GOLD, 5, 3, loose=False)
    s.slab([(0, 0), (0.17 * away, -0.045), (0, -0.09)], 0.008, colour, (x + 0.01 * away, high - 0.02, z), S.turn("y", -18 * away), loose=True)


ARROW_HIGH, CANNON_HIGH, PRECISION_HIGH, SIEGE_HIGH = (1.0, 1.16, 1.34), (0.5, 0.62, 0.76), (1.16, 1.32, 1.5), (0.24, 0.32, 0.4)


def arrow_tower(level):
    def build(s):
        high = ARROW_HIGH[level - 1]
        footing(s, 0.33, level)
        foot = (0.08, 0.2, 0.4)[level - 1]
        posts(s, 0.35, 0.27, foot - 0.02, high, 0.085)
        middle = 0.52 if level == 1 else high * 0.58
        half = 0.35 - 0.08 * (middle - foot) / (high - foot)
        if level == 1:
            crossed(s, 0.33, half - 0.02, 0.12, middle - 0.03, 0.036)
        else:
            # The lower storey is boarded up, with a door and slits.
            for facing in (0, 90, 180, 270):
                s.at(rotation=S.turn("y", facing))
                s.boards((-0.32, foot, half - 0.005), (0.32, middle, half + 0.03), 6, TIMBER_LIGHT, bevel=0.006)
                if facing:
                    s.box((0, (foot + middle) / 2 + 0.05, half + 0.032), (0.04, 0.15, 0.012), BLACK, loose=False, skip="z")
                s.at()
            door(s, 0, half + 0.035, 0, 0.17, 0.27, foot - 0.02)
        crossed(s, half - 0.01, 0.26, middle + 0.05, high - 0.1, 0.034)
        for facing in (0, 90, 180, 270):
            r = S.turn("y", facing)
            s.beam(r @ S.v(-half - 0.05, middle, half), r @ S.v(half + 0.05, middle, half), 0.06, TIMBER)
            # Struts carry the deck, which stands far out.
            for x in (-0.22, 0.22):
                s.beam(r @ S.v(x, high - 0.22, 0.27), r @ S.v(x, high - 0.03, 0.43), 0.04, TIMBER)
        if level >= 2:
            # A skirt of blue shingles keeps the rain off the walls.
            s.vary = 0.12
            s.cone(half - 0.02, half + 0.15, middle + 0.12, middle - 0.03, BLUE, 4, 2, 0.1, 0.02, flare=0.2, hips=BLUE_DARK, moss=0.15)
            s.vary = 0.07
        s.boards((-0.46, high - 0.02, -0.46), (0.46, high + 0.035, 0.46), 8, TIMBER_LIGHT, loose=False, bevel=0.006)
        for k in (-0.3, 0.3):
            s.beam((-0.45, high - 0.045, k), (0.45, high - 0.045, k), 0.05, TIMBER_DARK)
        # The breastwork: pointed boards with gaps to shoot through.
        for facing in (0, 90, 180, 270):
            r = S.turn("y", facing)
            for i in range(7):
                x = -0.36 + i * 0.12
                tall = 0.1 if i in (2, 4) else 0.2 + 0.02 * S.wobble(s.name, facing, i)
                s.box(r @ S.v(x, high + 0.03 + tall / 2, 0.435), (0.108, tall, 0.028), TIMBER if i % 2 else TIMBER_LIGHT, r, bevel=0.007, loose=True)
            s.beam(r @ S.v(-0.43, high + 0.1, 0.415), r @ S.v(0.43, high + 0.1, 0.415), 0.028, TIMBER_DARK, loose=True)
        for x, z in corners(0.43):
            s.beam((x, high - 0.05, z), (x, high + 0.3, z), 0.07, TIMBER_DARK)
            s.lathe([(0.05, high + 0.3), (0.0, high + (0.4 if level == 3 else 0.36))], GOLD if level == 3 else TIMBER_LIGHT, 4, (x, 0, z), loose=False, cap=False, start=0.5)
        # A ladder on the shady side.
        for x in (-0.075, 0.075):
            s.beam((x, 0.0, -0.52), (x, high + 0.1, -0.47), 0.024, TIMBER_LIGHT)
        for k in range(6 + level):
            t = (k + 0.7) / (6.4 + level)
            s.rod((-0.08, high * t, -0.52 + 0.05 * t), (0.08, high * t, -0.52 + 0.05 * t), 0.012, TIMBER_LIGHT, 5, loose=True)
        lantern(s, 0.27, high - 0.12, 0.33, 0.06)
        if level >= 2:
            banner(s, 0.0, high - 0.035, 0.455, 0, 0.2, 0.3)
            for facing in (90, 270):
                shield(s, *(S.turn("y", facing) @ S.v(0.0, high + 0.12, 0.455)), facing, 0.08)
        else:
            shield(s, 0.0, high + 0.12, 0.455, 0, 0.08)
        if level >= 3:
            banner(s, 0.455, high - 0.035, 0.0, 90, 0.2, 0.3)
            pennant(s, 0.43, -0.43, high + 0.36, high + 0.74)
            pennant(s, -0.43, -0.43, high + 0.36, high + 0.68, GOLD, -1)
        s.grass([(0.4, 0.3), (-0.42, 0.22), (0.2, 0.46), (-0.3, -0.42)], high=0.08)
    return build


def cannon_tower(level):
    def build(s):
        high = CANNON_HIGH[level - 1]
        tones = STONES if level < 3 else STONES_LIGHT
        # A stout bastion: its foot spreads, its top stands out over it.
        s.masonry(0.47, 0.0, high * 0.42, tones, 0.09, 12, 0.88, long=0.19, bevel=0.015, bulge=0.018, moss=0.5)
        s.masonry(0.41, high * 0.42, high, tones, 0.09, 12, 0.96, long=0.17, bevel=0.013)
        for i in range(12):
            a = math.tau * i / 12
            s.box((math.cos(a) * 0.42, high - 0.02, math.sin(a) * 0.42), (0.07, 0.09, 0.09), STONE_DARK, S.turn("y", math.degrees(-a) + 90), bevel=0.014, taper=(1, 1.4), loose=False)
        s.masonry(0.475, high + 0.015, high + 0.095, STONES_LIGHT, 0.08, 12, 1.0, long=0.2, bevel=0.012, bulge=0.01, moss=0.2)
        s.lathe([(0.46, high + 0.088), (0.0, high + 0.09)], TIMBER, 12, loose=False, cap=False)
        for k in range(-3, 4):
            wide = math.sqrt(max(0, 0.42 ** 2 - (k * 0.12) ** 2))
            s.box((0, high + 0.092, k * 0.12), (wide * 2, 0.012, 0.112), TIMBER_LIGHT, bevel=0.004, loose=False, skip="y")
        for i in range(8):
            a = math.tau * (i + 0.5) / 8
            s.box((math.cos(a) * 0.43, high + 0.16, math.sin(a) * 0.43), (0.2, 0.15, 0.1), tones[i % len(tones)], S.turn("y", math.degrees(-a) + 90), bevel=0.024, loose=True).moss = 0.3
        door(s, 0, 0.452, 0, 0.19, 0.3)
        for x in (-1, 1):
            s.box((x * 0.415, high * 0.62, 0), (0.05, 0.15, 0.045), BLACK, bevel=0.0, loose=False)
        lantern(s, 0.17, 0.33, 0.42, 0.06)
        # Powder and balls beside the door.
        barrel(s, 0.37, 0.0, 0.36, 0.062, 0.15)
        for x, z, y in ((-0.33, 0.4, 0.045), (-0.42, 0.36, 0.045), (-0.36, 0.31, 0.045), (-0.37, 0.36, 0.12)):
            s.ball((x, y, z), 0.046, IRON, 7, 5, loose=True)
        if level >= 2:
            for y in (high * 0.46, high * 0.84):
                s.lathe([(0.426, y), (0.426, y + 0.035)], IRON, 14, loose=False, cap=False)
            banner(s, 0.39, high - 0.03, 0.2, 63, 0.16, 0.3)
            banner(s, -0.39, high - 0.03, 0.2, -63, 0.16, 0.3)
        if level >= 3:
            s.lathe([(0.487, high + 0.035), (0.487, high + 0.07)], GOLD, 16, loose=False, cap=False)
            for i in range(4):
                a = math.tau * (i + 0.5) / 4
                s.box((math.cos(a) * 0.46, 0.24, math.sin(a) * 0.46), (0.15, 0.5, 0.17), STONE_LIGHT, S.turn("y", math.degrees(-a) + 90), bevel=0.022, taper=(0.75, 0.45), loose=False).moss = 0.6
            pennant(s, 0.0, -0.43, high + 0.2, high + 0.66)
        s.ivy((-0.44, 0.0, -0.36), (-0.2, high * 0.7, -0.36), (-0.6, 0, -0.7), LEAF_DARK, 26, 0.028)
        s.grass([(0.45, 0.12), (-0.48, 0.05), (0.1, 0.5), (-0.16, 0.5), (0.3, -0.42)], high=0.08)
    return build


def precision_tower(level):
    def build(s):
        high = PRECISION_HIGH[level - 1]
        stone = high * 0.62
        tones = STONES if level < 3 else STONES_LIGHT
        s.masonry(0.37, 0.0, 0.16, STONES, 0.08, 4, 0.94, long=0.19, bevel=0.015, bulge=0.018, moss=0.5)
        s.masonry(0.32, 0.16, stone, tones, 0.088, 4, 0.86, long=0.15)
        # A timbered top under a skirt of blue shingles.
        s.box((0, (stone + high) / 2, 0), (0.56, high - stone, 0.56), PLASTER, loose=False, skip="yY")
        for x, z in corners(0.28):
            s.beam((x, stone - 0.06, z), (x, high, z), 0.07, TIMBER_DARK)
        for facing in (0, 90, 180, 270):
            r = S.turn("y", facing)
            for y in (stone + 0.02, high - 0.05):
                s.beam(r @ S.v(-0.28, y, 0.285), r @ S.v(0.28, y, 0.285), 0.055, TIMBER_DARK)
            for k in (-1, 1):
                brace(s, r @ S.v(k * 0.25, stone + 0.06, 0.29), r @ S.v(k * 0.08, high - 0.08, 0.29), 0.03, TIMBER_DARK)
                s.beam(r @ S.v(k * 0.18, stone - 0.12, 0.25), r @ S.v(k * 0.18, stone + 0.01, 0.31), 0.045, TIMBER)
            window(s, *(r @ S.v(0, (stone + high) / 2 - 0.01, 0.288)), facing, 0.07, 0.13)
            s.box(r @ S.v(0, stone * 0.66, 0.29), (0.04, 0.17, 0.03), BLACK, r, loose=False, skip="z")
        s.vary = 0.12
        s.cone(0.28, 0.5, high + 0.0, high - 0.13, BLUE, 8, 2, 0.1, 0.02, flare=0.2, moss=0.15)
        s.vary = 0.07
        # A wide round deck: the bow is as wide as the cell.
        s.lathe([(0.4, high - 0.03), (0.45, high), (0.45, high + 0.04)], TIMBER, 8, loose=False, start=0.5)
        for k in range(-3, 4):
            s.box((k * 0.12, high + 0.04, 0), (0.112, 0.012, 2 * math.sqrt(max(0, 0.42 ** 2 - (k * 0.12) ** 2))), TIMBER_LIGHT, bevel=0.004, loose=False, skip="y")
        for i in range(8):
            a = math.tau * i / 8
            r = S.turn("y", math.degrees(-a) + 90)
            s.box((math.cos(a) * 0.425, high + 0.1, math.sin(a) * 0.425), (0.29, 0.1, 0.03), TIMBER if i % 2 else TIMBER_LIGHT, r, bevel=0.008, loose=True)
            b = math.tau * (i + 0.5) / 8
            s.beam((math.cos(b) * 0.45, high, math.sin(b) * 0.45), (math.cos(b) * 0.45, high + 0.18, math.sin(b) * 0.45), 0.045, TIMBER_DARK)
        door(s, 0, 0.335, 0, 0.18, 0.3, 0.02)
        lantern(s, 0.16, 0.36, 0.315, 0.06)
        if level >= 2:
            for facing in (45, 135, 225, 315):
                r = S.turn("y", facing)
                s.box(r @ S.v(0, 0.22, 0.46), (0.13, 0.46, 0.16), STONE_LIGHT, r, bevel=0.02, taper=(0.8, 0.35), loose=False).moss = 0.6
            banner(s, 0.0, stone - 0.02, 0.33, 0, 0.17, 0.32)
        if level >= 3:
            s.lathe([(0.462, high + 0.005), (0.462, high + 0.035)], GOLD, 8, loose=False, cap=False, start=0.5)
            banner(s, 0.33, stone - 0.02, 0.0, 90, 0.17, 0.32)
            banner(s, -0.33, stone - 0.02, 0.0, 270, 0.17, 0.32)
            for b in (0.5, 4.5):
                a = math.tau * b / 8
                pennant(s, math.cos(a) * 0.45, math.sin(a) * 0.45, high + 0.16, high + 0.6, BLUE, 1 if b < 1 else -1)
        s.ivy((0.33, 0.0, -0.3), (0.33, stone * 0.8, 0.1), (1, 0, 0), LEAF_DARK, 30, 0.028)
        s.grass([(0.4, 0.3), (-0.42, 0.2), (0.22, 0.42), (-0.24, -0.42)], high=0.08)
        barrel(s, -0.36, 0.0, 0.37, 0.06, 0.15)
    return build


def siege_tower(level):
    def build(s):
        high = SIEGE_HIGH[level - 1]
        s.masonry(0.475, 0.0, high - 0.03, STONES if level < 3 else STONES_LIGHT, 0.09, 4, 0.96, long=0.17, bevel=0.015, bulge=0.016, moss=0.5)
        s.boards((-0.47, high - 0.03, -0.47), (0.47, high + 0.02, 0.47), 8, TIMBER_LIGHT, "z", loose=False, bevel=0.006)
        for x, z in corners(0.45):
            s.beam((x, 0.0, z), (x, high + 0.24, z), 0.1, TIMBER_DARK)
            for y in (high * 0.5, high + 0.13):
                s.box((x, y, z), (0.115, 0.03, 0.115), IRON, bevel=0.006, loose=False)
            s.lathe([(0.07, high + 0.24), (0.0, high + 0.34)], GOLD if level == 3 else TIMBER_LIGHT, 4, (x, 0, z), loose=False, cap=False, start=0.5)
        # Gabions towards the outside, boulders in the corner, steps at the back.
        for facing in (90, 180, 270) if level >= 2 else (90, 270):
            r = S.turn("y", facing)
            for y in (0.08, 0.17):
                s.beam(r @ S.v(-0.42, high + y, 0.45), r @ S.v(0.42, high + y, 0.45), 0.034, TIMBER, loose=True)
        for x in (-0.32, -0.19, 0.19, 0.32):
            s.lathe([(0.058, high + 0.02), (0.068, high + 0.09), (0.062, high + 0.15)], ROPE, 8, (x, 0, 0.41), loose=True)
            s.lathe([(0.07, high + 0.045), (0.07, high + 0.06)], TIMBER_DARK, 8, (x, 0, 0.41), loose=True, cap=False)
            s.ball((x, high + 0.145, 0.41), (0.056, 0.03, 0.056), EARTH, 6, 3, loose=True)
        s.box((0, high * 0.22, -0.55), (0.3, high * 0.44, 0.11), STONE_LIGHT, bevel=0.014, loose=False)
        s.box((0, high * 0.42, -0.5), (0.28, high * 0.8, 0.06), STONE, bevel=0.012, loose=False)
        for x, z, y in ((0.35, -0.33, 0), (0.23, -0.37, 0), (0.34, -0.2, 0), (0.31, -0.31, 0.09)):
            s.ball((x, high + 0.08 + y, z), 0.066, STONE_LIGHT, 7, 5, loose=True, dent=0.14)
        lantern(s, -0.45, high + 0.18, 0.49, 0.05)
        if level >= 2:
            banner(s, 0.0, high - 0.02, 0.5, 0, 0.2, 0.24)
            banner(s, 0.5, high - 0.02, 0.0, 90, 0.2, 0.24)
        if level >= 3:
            for x in (-1, 1):
                pennant(s, x * 0.45, -0.45, high + 0.3, high + 0.72, BLUE if x > 0 else GOLD, x)
            for facing in (90, 270):
                shield(s, *(S.turn("y", facing) @ S.v(0.24, high + 0.13, 0.475)), facing, 0.075)
        s.grass([(0.5, 0.36), (-0.52, 0.2), (0.24, 0.53), (-0.3, 0.53), (-0.36, -0.52)], high=0.08)
    return build


for tower_level in (1, 2, 3):
    n = tower_level - 1
    piece(f"arrow-{tower_level}", hurt=0.3, crook=0.012, head=[0, ARROW_HIGH[n] + 0.035, 0], bars=round(ARROW_HIGH[n] + 0.68, 3))(arrow_tower(tower_level))
    piece(f"cannon-{tower_level}", hurt=0.34, crook=0.01, head=[0, CANNON_HIGH[n] + 0.095, 0], bars=round(CANNON_HIGH[n] + 0.64, 3))(cannon_tower(tower_level))
    piece(f"precision-{tower_level}", hurt=0.3, crook=0.012, head=[0, PRECISION_HIGH[n] + 0.045, 0], bars=round(PRECISION_HIGH[n] + 0.6, 3))(precision_tower(tower_level))
    piece(f"siege-{tower_level}", hurt=0.32, crook=0.008, head=[0, SIEGE_HIGH[n] + 0.02, 0], bars=round(SIEGE_HIGH[n] + 0.9, 3),
          crew=[[-0.33, SIEGE_HIGH[n] + 0.02, -0.08], [0.33, SIEGE_HIGH[n] + 0.02, -0.02]])(siege_tower(tower_level))


# -- what aims. The origin is where it turns.

@piece("arrow-head", tilt=[0, 0.2, 0])
def arrow_head(s):
    s.lathe([(0.13, 0.0), (0.11, 0.05), (0.05, 0.075), (0.042, 0.17)], TIMBER_DARK, 9, loose=False)
    s.lathe([(0.117, 0.018), (0.112, 0.036)], IRON, 9, loose=False, cap=False)
    for x in (-0.07, 0.07):
        s.box((x, 0.17, 0), (0.03, 0.12, 0.09), IRON, bevel=0.008, loose=False)


@piece("arrow-bow", muzzle=[0, 0.03, 0.36])
def arrow_bow(s):
    # A repeating crossbow: a stock, a box of arrows on it, two short bows and a painted shield.
    s.box((0, 0, 0.02), (0.09, 0.075, 0.66), TIMBER_LIGHT, bevel=0.016, loose=False)
    s.box((0, 0.105, -0.02), (0.11, 0.15, 0.24), BLUE, bevel=0.016, loose=False)
    for z in (-0.13, 0.09):
        s.box((0, 0.105, z), (0.122, 0.162, 0.022), GOLD, bevel=0.005, loose=False)
    s.box((0, 0.19, -0.02), (0.13, 0.025, 0.27), TIMBER_DARK, bevel=0.007, loose=False)
    for y in (0.0, 0.055):
        for side in (-1, 1):
            a, b, c, d = S.v(0, y, 0.28), S.v(side * 0.14, y, 0.25), S.v(side * 0.24, y, 0.18), S.v(side * 0.31, y, 0.09)
            s.rod(a, b, (0.024, 0.02), IRON_LIGHT, 6, loose=False)
            s.rod(b, c, (0.02, 0.016), IRON_LIGHT, 6, loose=False)
            s.rod(c, d, (0.016, 0.009), IRON_LIGHT, 6, loose=False)
            s.rod(d, (0, y, -0.02), 0.005, CLOTH, 3, loose=False, caps=(False, False))
    for x in (-0.024, 0.024):
        s.rod((x, 0.045, 0.02), (x, 0.045, 0.35), 0.01, TIMBER_DARK, 5, loose=False)
        s.rod((x, 0.045, 0.35), (x, 0.045, 0.42), (0.022, 0.0), IRON_LIGHT, 4, loose=False)
    s.box((0, -0.02, -0.33), (0.2, 0.035, 0.035), TIMBER_DARK, bevel=0.008, loose=False)
    for side in (-1, 1):
        s.box((side * 0.17, 0.04, 0.17), (0.17, 0.21, 0.024), TIMBER, S.turn("y", side * 14), bevel=0.008, loose=False)
        s.box((side * 0.17, 0.04, 0.183), (0.13, 0.04, 0.012), BLUE, S.turn("y", side * 14), loose=False)


@piece("cannon-head", tilt=[0, 0.17, 0.02])
def cannon_head(s):
    s.lathe([(0.21, 0.0), (0.19, 0.045)], TIMBER_DARK, 10, loose=False, start=0.5)
    s.lathe([(0.205, 0.012), (0.2, 0.032)], IRON, 10, loose=False, cap=False, start=0.5)
    for x in (-0.13, 0.13):
        s.box((x, 0.13, 0.0), (0.055, 0.17, 0.33), TIMBER, bevel=0.016, taper=(1, 0.55), loose=False)
        for z, r in ((0.13, 0.072), (-0.13, 0.055)):
            s.rod((x * 1.25, r, z), (x * 1.6, r, z), r, TIMBER_LIGHT, 10, loose=False)
            s.rod((x * 1.27, r, z), (x * 1.58, r, z), r * 1.06, IRON, 10, loose=False, caps=(False, False))
            s.rod((x * 1.58, r, z), (x * 1.72, r, z), r * 0.3, IRON, 6, loose=False)


@piece("cannon-barrel", muzzle=[0, 0, 0.5])
def cannon_barrel(s):
    s.at(rotation=S.turn("x", 90))
    s.lathe([(0.0, -0.28), (0.045, -0.26), (0.05, -0.215), (0.085, -0.21), (0.118, -0.18), (0.122, -0.05), (0.104, 0.1), (0.086, 0.38), (0.1, 0.4), (0.122, 0.44), (0.116, 0.49), (0.075, 0.5)], IRON, 14, loose=False, cap=False)
    s.lathe([(0.075, 0.5), (0.065, 0.36), (0.0, 0.36)], BLACK, 14, loose=False, cap=False)
    for y, r in ((-0.17, 0.128), (-0.05, 0.128), (0.1, 0.112), (0.36, 0.095)):
        s.lathe([(r, y), (r + 0.004, y + 0.017), (r, y + 0.035)], BRONZE, 14, loose=False, cap=False)
    s.at()
    s.rod((-0.17, 0, 0.0), (0.17, 0, 0.0), 0.035, BRONZE, 8, loose=False)
    s.lathe([(0.018, 0.11), (0.012, 0.15)], BRONZE, 6, (0, 0, -0.13), loose=False)


@piece("precision-head", tilt=[0, 0.24, 0])
def precision_head(s):
    s.lathe([(0.18, 0.0), (0.16, 0.05), (0.08, 0.08), (0.06, 0.2)], TIMBER_DARK, 9, loose=False)
    s.lathe([(0.176, 0.014), (0.17, 0.036)], IRON, 9, loose=False, cap=False)
    for x in (-0.09, 0.09):
        s.box((x, 0.2, 0), (0.035, 0.14, 0.12), IRON, bevel=0.01, loose=False)


@piece("precision-bow", muzzle=[0, 0.05, 0.62], arm=[0.09, 0.02, 0.36], bolt=[0, 0.052, 0.1], string=0.44)
def precision_bow(s):
    s.box((0, 0, 0.06), (0.12, 0.085, 1.0), TIMBER_LIGHT, bevel=0.02, loose=False)
    s.box((0, 0.045, 0.06), (0.045, 0.02, 0.98), TIMBER_DARK, loose=False)
    s.box((0, 0.02, 0.36), (0.25, 0.18, 0.1), IRON, bevel=0.02, loose=False)
    s.box((0, 0.02, 0.415), (0.19, 0.12, 0.03), GOLD, bevel=0.012, loose=False)
    for z in (-0.12, 0.2, 0.53):
        s.box((0, 0, z), (0.135, 0.098, 0.03), IRON, bevel=0.006, loose=False)
    # The windlass that draws it.
    s.rod((-0.15, -0.0, -0.36), (0.15, 0.0, -0.36), 0.034, TIMBER, 8, loose=False)
    s.rod((-0.06, 0.0, -0.36), (0.06, 0.0, -0.36), 0.044, ROPE, 8, loose=False)
    for side in (-1, 1):
        for a in (0, 60, 120):
            s.box((side * 0.165, 0, -0.36), (0.018, 0.22, 0.024), TIMBER_DARK, S.turn("x", a), loose=False)
    s.box((0, 0.1, -0.2), (0.05, 0.09, 0.05), IRON_LIGHT, bevel=0.01, loose=False)


@piece("precision-arm", tip=[0.38, 0, -0.1])
def precision_arm(s):
    # One arm of the bow, for the right side; the left is its mirror. It bends about its root.
    a, b, c, d = S.v(0, 0, 0), S.v(0.16, 0, -0.01), S.v(0.29, 0, -0.045), S.v(0.38, 0, -0.1)
    s.rod(a, b, (0.044, 0.038), BLUE, 7, loose=False)
    s.rod(b, c, (0.038, 0.028), BLUE, 7, loose=False)
    s.rod(c, d, (0.028, 0.016), BLUE, 7, loose=False)
    for t in (0.05, 0.17):
        s.rod((t, 0, -0.004), (t + 0.035, 0, -0.012), 0.047, GOLD, 7, loose=False)
    s.ball(d, 0.024, GOLD, 6, 4, loose=False)


@piece("string")
def string(s):
    """A bowstring one metre long; the game stretches it between two points."""
    s.rod((0, 0, 0), (0, 0, 1), 0.007, CLOTH, 4, loose=False, caps=(False, False))


@piece("precision-bolt")
def precision_bolt(s):
    bolt(s, 0.0, 0.66, 0.018)


def bolt(s, z, length, radius):
    """An arrow of any size, its point forward."""
    a, b = z - length / 2, z + length / 2
    s.rod((0, 0, a), (0, 0, b - length * 0.12), radius, TIMBER_LIGHT, 6, loose=False)
    s.rod((0, 0, b - length * 0.18), (0, 0, b), (radius * 2.3, 0.0), IRON_LIGHT, 4, loose=False)
    for turned in (0, 60, 120):
        r = S.turn("z", turned)
        s.slab([(-radius * 3.2, 0), (radius * 3.2, 0), (radius * 3.2, length * 0.17), (radius, length * 0.24), (-radius, length * 0.24), (-radius * 3.2, length * 0.17)],
               0.006, CLOTH if turned else BLUE, r @ S.v(0, 0, a), r @ S.turn("x", 90), loose=False)


@piece("siege-head", tilt=[0, 0.24, 0.05], sling=0.5)
def siege_head(s):
    # The frame of a catapult on its turntable.
    s.lathe([(0.26, 0.0), (0.25, 0.035)], IRON, 12, loose=False)
    for x in (-0.15, 0.15):
        s.beam((x, 0.085, -0.39), (x, 0.085, 0.35), 0.072, TIMBER)
        s.beam((x, 0.1, -0.24), (x, 0.43, 0.13), 0.05, TIMBER_DARK)
        s.beam((x, 0.1, 0.32), (x, 0.43, 0.13), 0.05, TIMBER_DARK)
        for z in (-0.27, 0.25):
            s.rod((x * 1.22, 0.08, z), (x * 1.6, 0.08, z), 0.08, TIMBER_LIGHT, 10, loose=False)
            s.rod((x * 1.25, 0.08, z), (x * 1.57, 0.08, z), 0.085, IRON, 10, loose=False, caps=(False, False))
            s.rod((x * 1.55, 0.08, z), (x * 1.72, 0.08, z), 0.03, IRON, 6, loose=False)
        s.box((x, 0.42, 0.13), (0.075, 0.075, 0.075), IRON, bevel=0.012, loose=False)
    for z in (-0.32, 0.3):
        s.beam((-0.16, 0.085, z), (0.16, 0.085, z), 0.06, TIMBER_DARK)
    # The padded bar that stops the arm, and the twisted rope that drives it.
    s.rod((-0.2, 0.42, 0.13), (0.2, 0.42, 0.13), 0.036, TIMBER, 8, loose=False)
    s.rod((-0.09, 0.42, 0.115), (0.09, 0.42, 0.115), 0.056, BLUE, 8, loose=False)
    for k in range(5):
        s.rod((-0.13 + k * 0.052, 0.24, 0.05), (-0.085 + k * 0.052, 0.24, 0.05), 0.056 + 0.006 * (k % 2), ROPE, 8, loose=False)


@piece("siege-arm", cup=[0, 0.05, -0.5])
def siege_arm(s):
    # At rest it lies back, a little raised; the game swings it up against the bar.
    s.beam((0, 0, 0.04), (0, 0, -0.46), 0.054, TIMBER_LIGHT)
    s.lathe([(0.03, -0.03), (0.095, 0.005), (0.115, 0.05), (0.085, 0.035), (0.0, 0.01)], TIMBER_DARK, 9, (0, 0, -0.5), loose=False, cap=False)
    for z in (-0.12, -0.3, -0.37):
        s.rod((0, 0, z), (0, 0, z - 0.035), 0.04, IRON, 7, loose=False)


# ---------------------------------------------------------------- sites and ruins

@piece("site", slots=[[-0.2, 0.05, 0.2], [-0.06, 0.05, 0.2], [0.08, 0.05, 0.2], [-0.13, 0.13, 0.2], [0.01, 0.13, 0.2]])
def site(s):
    # Dug ground, stakes with a rope round it, tools.
    for i in range(9):
        x, z = (i % 3 - 1) * 0.27, (i // 3 - 1) * 0.27
        s.ball((x + 0.04 * S.wobble(i), -0.005, z + 0.04 * S.wobble(i, 1)), (0.2, 0.035, 0.2), EARTH if i % 2 else 0x6B5138, 8, 4, loose=False, dent=0.1)
    s.ball((-0.28, 0.0, -0.26), (0.17, 0.13, 0.14), 0x8C6C49, 8, 5, loose=False, dent=0.12)
    for x, z in corners(0.44):
        s.rod((x, 0, z), (x + 0.012 * S.wobble(x, z), 0.26, z), (0.024, 0.018), TIMBER_LIGHT, 6, ends=CUT, loose=False)
    for a, b in zip(corners(0.44), corners(0.44)[1:] + corners(0.44)[:1]):
        middle = S.v((a[0] + b[0]) / 2, 0.165, (a[1] + b[1]) / 2)
        s.rod((a[0], 0.21, a[1]), middle, 0.007, ROPE, 4, loose=False, caps=(False, False))
        s.rod(middle, (b[0], 0.21, b[1]), 0.007, ROPE, 4, loose=False, caps=(False, False))
    stones(s, [(0.3, -0.3, 0.075), (0.17, -0.33, 0.06), (0.33, -0.16, 0.055), (0.26, -0.24, 0.05)], STONE_LIGHT)
    s.beam((-0.3, 0.1, -0.22), (-0.14, 0.4, -0.3), 0.018, TIMBER_LIGHT)
    s.box((-0.31, 0.08, -0.215), (0.075, 0.1, 0.012), IRON_LIGHT, S.turn("z", -28), bevel=0.004, loose=False)


@piece("scaffold", ground=[0.3, 0.3])
def scaffold(s):
    # Poles and planks round a building that grows: it stands at the cell's edge.
    for x, z in corners(0.47):
        s.rod((x, 0, z), (x + 0.01 * S.wobble(x, z), 1.08 + 0.06 * S.wobble(z, x), z), 0.023, TIMBER_LIGHT, 6, ends=CUT, loose=False)
    for y in (0.42, 0.88):
        for facing in (0, 90, 180, 270):
            r = S.turn("y", facing)
            s.rod(r @ S.v(-0.53, y, 0.47), r @ S.v(0.53, y, 0.47), 0.017, TIMBER, 6, ends=CUT, loose=False)
        for x, z in corners(0.47):
            s.ball((x, y, z), 0.034, ROPE, 6, 3, loose=False)
        for z in (-0.475, 0.475):
            if y < 0.5 or z < 0:
                for k in (-0.03, 0.03):
                    s.box((0.01 * k, y + 0.03, z + k), (0.94, 0.018, 0.055), TIMBER_LIGHT, bevel=0.004, loose=False)
    brace(s, (-0.45, 0.02, 0.49), (0.45, 0.86, 0.49), 0.016, TIMBER)
    for x in (-0.06, 0.06):
        s.beam((0.5, 0.0, x + 0.2), (0.5, 0.98, x + 0.2), 0.02, TIMBER_LIGHT)
    for k in range(5):
        s.rod((0.5, 0.13 + k * 0.17, 0.13), (0.5, 0.13 + k * 0.17, 0.27), 0.01, TIMBER_LIGHT, 5, loose=False)
    s.rod((-0.4, 0.46, -0.475), (-0.4, 0.55, -0.475), 0.045, TIMBER, 8, loose=False)


@piece("frame-timber", crook=0.01)
def frame_timber(s):
    """Half of a wooden building: its posts and first boards."""
    footing(s, 0.32, 1)
    posts(s, 0.33, 0.29, 0.06, 0.74, 0.08)
    for facing in (0, 90, 180, 270):
        r = S.turn("y", facing)
        s.beam(r @ S.v(-0.33, 0.44, 0.31), r @ S.v(0.33, 0.44, 0.31), 0.055, TIMBER)
        brace(s, r @ S.v(-0.29, 0.46, 0.3), r @ S.v(-0.1, 0.7, 0.28), 0.032, TIMBER)
    s.boards((-0.3, 0.1, 0.32), (0.0, 0.42, 0.35), 3, TIMBER_LIGHT, bevel=0.006)
    s.boards((0.32, 0.1, -0.3), (0.35, 0.4, 0.1), 4, TIMBER_LIGHT, "z", bevel=0.006)


@piece("frame-stone", crook=0.008)
def frame_stone(s):
    """Half of a stone building: its first rings and what lies ready for the next."""
    s.masonry(0.44, 0.0, 0.34, STONES, 0.09, 12, 0.93, long=0.18, bevel=0.014)
    s.lathe([(0.4, 0.3), (0.0, 0.3)], EARTH, 12, loose=False, cap=False)
    for k, (x, z) in enumerate(((0.1, 0.12), (-0.14, 0.06), (0.0, -0.16), (0.2, -0.08))):
        s.box((x, 0.345, z), (0.15, 0.1, 0.11), STONES_LIGHT[k], S.turn("y", 40 * k), bevel=0.02, loose=False)


CHARRED = (0x35281F, 0x4A3729, 0x57432F)


@piece("ruin-timber", crook=0.01)
def ruin_timber(s):
    s.ball((0, -0.02, 0), (0.42, 0.06, 0.42), 0x40352B, 10, 4, loose=False, dent=0.1)
    for (x, z), high in zip(corners(0.33), (0.5, 0.18, 0.32, 0.12)):
        s.beam((x, 0, z), (x + 0.06 * S.wobble(x, z), high, z + 0.05 * S.wobble(z, x)), 0.085, CHARRED[0], taper=0.55)
    for i in range(13):
        r = S.turn("y", 180 * S.wobble("plank", i)) @ S.turn("z", 18 * S.wobble("rise", i))
        s.box((0.26 * S.wobble("x", i), 0.05 + 0.03 * (i % 4), 0.26 * S.wobble("z", i)), (0.46, 0.03, 0.08), CHARRED[i % 3], r, bevel=0.007, loose=False)
    for i in range(8):
        s.box((0.4 * S.wobble("sx", i), 0.03, 0.4 * S.wobble("sz", i)), (0.1, 0.02, 0.1), SHINGLE_DARK, S.turn("y", 90 * S.wobble("sy", i)), loose=False)
    stones(s, [(0.34, 0.1, 0.06), (-0.12, 0.38, 0.07), (-0.36, -0.08, 0.055), (0.2, -0.36, 0.05)], STONE_DARK)


@piece("ruin-stone", crook=0.01)
def ruin_stone(s):
    s.masonry(0.45, 0.0, 0.16, (0x7F7A72, 0x6B665F, 0x8E877B), 0.085, 12, 0.96, long=0.18, bevel=0.015, bulge=0.02)
    s.lathe([(0.41, 0.08), (0.24, 0.17), (0.0, 0.2)], 0x514840, 12, loose=False, cap=False)
    for i in range(15):
        a = math.tau * i / 15
        d = 0.3 + 0.14 * S.wobble("ring", i)
        s.box((math.cos(a) * d, 0.17 + 0.07 * S.wobble("high", i), math.sin(a) * d), (0.16, 0.1, 0.12), STONES[i % 5] if i % 2 else STONE_DARK,
              S.turn("y", 90 * S.wobble("yaw", i)) @ S.turn("x", 30 * S.wobble("lean", i)), bevel=0.02, loose=False)
    for i in range(5):
        s.box((0.2 * S.wobble("bx", i), 0.26, 0.2 * S.wobble("bz", i)), (0.52, 0.05, 0.06), CHARRED[i % 3], S.turn("y", 180 * S.wobble("by", i)) @ S.turn("z", 18 * S.wobble("bl", i)), bevel=0.01, loose=False)


# ---------------------------------------------------------------- the economy

@piece("sawmill", hurt=0.32, crook=0.012, blade=[0.02, 0.33, 0.2], bed=[0.02, 0.36, 0.2], travel=0.17, bars=1.3,
       slots=[[-0.36, 0.0, 0.02], [-0.36, 0.0, 0.14], [-0.36, 0.0, 0.26], [-0.36, 0.0, 0.38], [-0.36, 0.09, 0.08], [-0.36, 0.09, 0.2], [-0.36, 0.09, 0.32], [-0.36, 0.17, 0.2]])
def sawmill(s):
    # An open shed at the back, the saw bench in front of it where the camera sees the blade.
    for x in (-0.42, 0.42):
        for z, high in ((-0.42, 0.72), (0.0, 0.72)):
            s.at((x, 0, z))
            s.masonry(0.06, 0.0, 0.07, STONES, 0.07, 4, 0.9, long=0.2, bevel=0.012, loose=False)
            s.at()
            s.beam((x, 0.05, z), (x, high, z), 0.075, TIMBER)
            brace(s, (x, 0.5, z), (x * 0.68, 0.7, z), 0.035, TIMBER_DARK)
    s.boards((-0.42, 0.04, -0.455), (0.42, 0.68, -0.425), 8, TIMBER_LIGHT, bevel=0.006)
    s.boards((-0.455, 0.04, -0.42), (-0.425, 0.44, 0.0), 4, TIMBER_LIGHT, "z", bevel=0.006)
    s.at((0.0, 0, -0.21))
    s.vary = 0.13
    s.roof(0.84, 0.46, 0.7, 1.08, OCHRE, 6, 8, 0.026, 0.1, 0x8A5732, gable=TIMBER_LIGHT, sag=0.05, flare=0.35, moss=0.4)
    s.vary = 0.07
    s.at()
    # The bench: the slot for the blade runs along z.
    for x in (-0.13, 0.17):
        s.box((x, 0.3, 0.2), (0.17, 0.05, 0.5), TIMBER_LIGHT, bevel=0.01, loose=False)
        for z in (0.0, 0.4):
            s.beam((x + 0.05 * np.sign(x), 0, z), (x, 0.28, z), 0.05, TIMBER_DARK)
    s.box((0.36, 0.2, 0.2), (0.12, 0.34, 0.17), IRON, bevel=0.018, loose=False)
    s.rod((0.3, 0.33, 0.2), (0.44, 0.33, 0.2), 0.09, TIMBER, 10, loose=False)
    s.rod((0.05, 0.33, 0.2), (0.36, 0.33, 0.2), 0.018, IRON_LIGHT, 6, loose=False)
    # Sawdust, finished planks against the wall and a big saw on it.
    s.ball((0.02, 0.0, 0.22), (0.2, 0.09, 0.17), CUT, 9, 5, loose=False, dent=0.08)
    s.ball((0.12, 0.0, 0.4), (0.12, 0.045, 0.1), CUT, 8, 4, loose=False, dent=0.08)
    for k in range(4):
        s.beam((0.12 + 0.05 * k, 0.03, -0.24), (0.14 + 0.05 * k, 0.56 + 0.03 * S.wobble("plank", k), -0.39), (0.042, 0.018), CUT, loose=True)
    s.box((-0.14, 0.45, -0.415), (0.34, 0.06, 0.008), IRON_LIGHT, S.turn("z", 12), loose=True)
    lantern(s, 0.42, 0.56, 0.03, 0.06)
    stones(s, [(0.44, 0.42, 0.045), (-0.18, 0.46, 0.035)])
    s.grass([(0.47, -0.2), (-0.48, -0.3), (0.3, 0.48), (0.1, -0.5)], high=0.08)


@piece("saw-blade")
def saw_blade(s):
    # Turns about X.
    teeth = []
    for i in range(28):
        a = math.tau * i / 28
        r = 0.195 if i % 2 else 0.162
        teeth.append((math.cos(a) * r, math.sin(a) * r))
    s.slab(teeth, 0.014, IRON_LIGHT, rotation=S.turn("y", 90), loose=False, edge=0xD8DEE2)
    s.rod((-0.02, 0, 0), (0.02, 0, 0), 0.05, IRON, 8, loose=False)


@piece("saw-log")
def saw_log(s):
    s.rod((0, 0.045, -0.2), (0, 0.045, 0.2), 0.06, BARK, 9, ends=CUT, loose=False)


@piece("storage", hurt=0.32, crook=0.012, bars=1.4,
       slots=[[-0.28, 0.05, 0.27], [0.0, 0.05, 0.27], [0.28, 0.05, 0.27], [-0.28, 0.05, -0.08], [0.0, 0.05, -0.08], [0.28, 0.05, -0.08],
              [-0.28, 0.21, 0.27], [0.0, 0.21, 0.27], [0.28, 0.21, 0.27], [-0.28, 0.21, -0.08], [0.0, 0.21, -0.08], [0.28, 0.21, -0.08],
              [-0.28, 0.37, 0.27], [0.0, 0.37, 0.27], [0.28, 0.37, 0.27]])
def storage(s):
    # A timber yard: the roof covers the back half only, so the camera sees how full the front is.
    s.boards((-0.48, 0.0, -0.48), (0.48, 0.05, 0.48), 8, TIMBER, "z", loose=False, bevel=0.006)
    for x in (-0.44, 0.44):
        s.beam((x, 0, -0.44), (x, 0.92, -0.44), 0.08, TIMBER_DARK)
        s.beam((x, 0, -0.02), (x, 0.72, -0.02), 0.08, TIMBER_DARK)
        s.beam((x, 0, 0.44), (x, 0.4, 0.44), 0.08, TIMBER_DARK)
        s.lathe([(0.05, 0.4), (0.0, 0.46)], TIMBER_LIGHT, 4, (x, 0, 0.44), loose=False, cap=False, start=0.5)
        for y in (0.15, 0.3):
            s.beam((x, y, 0.0), (x, y, 0.44), (0.034, 0.06), TIMBER_LIGHT, loose=True)
        s.boards((x - 0.015, 0.06, -0.41), (x + 0.015, 0.66, -0.05), 4, TIMBER_LIGHT, "z", bevel=0.005)
        brace(s, (x, 0.5, -0.02), (x * 0.66, 0.74, -0.02), 0.036, TIMBER)
    s.beam((-0.48, 0.715, -0.02), (0.48, 0.715, -0.02), 0.07, TIMBER_DARK)
    s.beam((-0.48, 0.915, -0.44), (0.48, 0.915, -0.44), 0.07, TIMBER_DARK)
    s.boards((-0.42, 0.06, -0.465), (0.42, 0.94, -0.435), 8, TIMBER_LIGHT, bevel=0.006)
    for x in (-0.14, 0.14):
        s.rod((x, 0.05, 0.43), (x, 0.42, 0.43), 0.02, TIMBER_DARK, 6, loose=True)
    # One slope, falling to the front, hanging through in its middle.
    s.vary = 0.13

    def at(u, t):
        return S.v((u - 0.5) * 1.1, 1.08 - 0.33 * S.Shape.fall(t, 0.25) - 0.035 * (1 - (2 * u - 1) ** 2), -0.56 + 0.68 * t)
    out = S.unit(S.v(0, 0.68, 0.33))
    for course in range(6):
        t1, t0 = 1 - course / 6, max(0.0, 1 - (course + 1.35) / 6)
        shift = 0.5 if course % 2 else 0.0
        cuts = [0.0] + [(k + shift + 0.15 * S.wobble("shed", course, k)) / 9 for k in range(0 if shift else 1, 9)] + [1.0]
        for u0, u1 in zip(cuts, cuts[1:]):
            s.tile(at(u0 + 0.003, t0), at(u1 - 0.003, t0), at(u1 - 0.003, t1), at(u0 + 0.003, t1), out, 0.026, SHINGLE, moss=0.35)
    s.vary = 0.07
    part, dark = s.part(0x3A2A1F, loose=False)
    grid = [[at(u, t) - S.UP * 0.006 for u in (0.01, 0.25, 0.5, 0.75, 0.99)] for t in (0.01, 0.5, 0.99)]
    for a, b in zip(grid, grid[1:]):
        for k in range(4):
            q = [a[k], b[k], b[k + 1], a[k + 1]]
            s.put(part, q, [out] * 4, dark * 0.6, [[0, 1, 2, 3]])
            s.put(part, q, [-out] * 4, dark, [[3, 2, 1, 0]])
    for x in (0.0, 1.0):
        s.beam(at(x, 0) - S.UP * 0.01, at(x, 1) - S.UP * 0.01, (0.03, 0.055), TIMBER_DARK)
    # The sign over the front says what is in it.
    s.beam((0.44, 0.4, 0.44), (0.44, 0.74, 0.44), 0.05, TIMBER_DARK)
    s.slab([(-0.11, -0.08), (0.11, -0.08), (0.11, 0.08), (0, 0.105), (-0.11, 0.08)], 0.025, CLOTH, (0.42, 0.66, 0.475), loose=True)
    s.rod((0.365, 0.655, 0.494), (0.475, 0.655, 0.494), 0.028, BARK, 7, ends=CUT, loose=True)
    lantern(s, -0.44, 0.62, 0.02, 0.07)
    barrel(s, -0.42, 0.0, 0.55, 0.055, 0.14)
    s.grass([(0.3, 0.52), (0.52, 0.0), (-0.52, -0.2), (0.0, -0.52)], high=0.08)


def cottage(walls, tile, ridge, shutters, thatch=False):
    """A house of one storey under a steep roof, its ridge along x."""
    def build(s):
        s.masonry(0.36, 0.0, 0.13, STONES, 0.07, 4, 0.99, long=0.14, bevel=0.012, bulge=0.012, rect=(0.385, 0.335), moss=0.5)
        s.at((0, 0, 0))
        timber_wall(s, 0.74, 0.64, 0.13, 0.5, (0.1,), (0.1,), 0.045, TIMBER_DARK, walls)
        s.vary = 0.13
        if thatch:
            s.roof(0.74, 0.64, 0.5, 1.06, tile, 5, 13, 0.045, 0.12, ridge, gable=walls, sag=0.05, flare=0.3, moss=0.55, board=TIMBER)
        else:
            s.roof(0.74, 0.64, 0.5, 1.06, tile, 8, 8, 0.024, 0.11, ridge, gable=walls, sag=0.055, flare=0.42, moss=0.35)
        s.vary = 0.07
        door(s, -0.17, 0.328, 0, 0.17, 0.31, 0.05)
        window(s, 0.2, 0.33, 0.325, 0, 0.13, 0.13, shutters=shutters, box=True)
        window(s, 0.378, 0.33, 0.1, 90, 0.12, 0.13, shutters=shutters)
        window(s, 0.376, 0.69, 0.0, 90, 0.09, 0.11)
        window(s, -0.378, 0.33, -0.04, 270, 0.12, 0.13)
        for x in (-1, 1):
            s.beam((x * 0.375, 0.5, 0), (x * 0.375, 0.96, 0), 0.036, TIMBER_DARK)
        chimney(s, 0.24, -0.17, 0.72, 1.22)
        lantern(s, -0.31, 0.38, 0.335, 0.05)
        barrel(s, -0.4, 0.0, 0.42, 0.06, 0.15, water=True)
        # A stack of firewood under the eaves and a small bed.
        for row in range(3):
            for k in range(4 - row % 2):
                s.rod((0.41, 0.03 + row * 0.05, -0.24 + k * 0.052 + 0.026 * (row % 2)), (0.5, 0.03 + row * 0.05, -0.24 + k * 0.052 + 0.026 * (row % 2)), 0.026, BARK, 6, ends=CUT, loose=True)
        s.foliage((0.2, 0.04, 0.44), (0.17, 0.055, 0.055), LEAF, 14, 0.03, 7, 4, loose=True)
        s.flowers([(0.08 + 0.06 * i, 0.09 + 0.01 * (i % 2), 0.45 + 0.02 * S.wobble("bed", i)) for i in range(5)], PETALS, 0.018)
        s.ivy((-0.39, 0.02, -0.3), (-0.39, 0.5, 0.02), (-1, 0, 0), LEAF_DARK, 26, 0.03)
        s.grass([(-0.46, 0.1), (0.46, 0.3), (-0.3, -0.42), (0.14, -0.43)], high=0.08)
    return build


HOUSE = {"smoke": [0.24, 1.3, -0.17], "bars": 1.55, "door": [-0.18, 0, 0.42]}
piece("house", hurt=0.3, crook=0.016, **HOUSE)(cottage(PLASTER, SHINGLE, SHINGLE_DARK, 0x5B8A72))
piece("house-thatch", hurt=0.3, crook=0.016, **HOUSE)(cottage(0xE3CFA6, THATCH, 0xA9824A, 0x4F7FA0, thatch=True))


@piece("house-tall", hurt=0.3, crook=0.016, smoke=[-0.22, 1.56, -0.1], bars=1.75, door=[0.1, 0, 0.42])
def house_tall(s):
    # Narrow, with an upper storey that stands out over the lower one and its gable to the street.
    s.masonry(0.34, 0.0, 0.4, STONES, 0.08, 4, 0.98, long=0.15, bevel=0.013, moss=0.45, rect=(0.33, 0.35))
    for x in (-0.24, 0.0, 0.24):
        s.beam((x, 0.41, -0.4), (x, 0.41, 0.4), 0.045, TIMBER_DARK)
    timber_wall(s, 0.74, 0.76, 0.43, 0.76, (0.0,), (0.0,), 0.045, TIMBER_DARK, 0xE9D7B4)
    s.at(rotation=S.turn("y", 90))
    s.vary = 0.13
    s.roof(0.76, 0.74, 0.76, 1.36, ROSE, 8, 8, 0.024, 0.1, 0x6C3D34, gable=0xE9D7B4, sag=0.05, flare=0.4, moss=0.3)
    s.vary = 0.07
    s.at()
    for x in (-0.19, 0.19):
        window(s, x, 0.6, 0.385, 0, 0.12, 0.15, shutters=0xC08A3E, box=True)
        window(s, x, 0.6, -0.385, 180, 0.12, 0.15)
    window(s, 0.0, 0.98, 0.382, 0, 0.11, 0.13, shutters=0xC08A3E)
    window(s, 0.375, 0.6, 0.0, 90, 0.12, 0.14)
    window(s, -0.2, 0.22, 0.345, 0, 0.1, 0.12)
    door(s, 0.1, 0.35, 0, 0.17, 0.31, 0.02, 0x4B6E57)
    lantern(s, 0.25, 0.36, 0.35, 0.05)
    chimney(s, -0.22, -0.1, 0.95, 1.48)
    s.ivy((0.35, 0.0, -0.3), (0.35, 0.42, 0.2), (1, 0, 0), LEAF, 30, 0.03)
    crate(s, -0.4, 0.0, 0.4, 0.13, 12)
    sack(s, -0.27, 0.0, 0.44, 0.055)
    s.foliage((0.34, 0.05, 0.4), (0.09, 0.07, 0.07), LEAF, 14, 0.03, 7, 4, loose=True)
    s.flowers([(0.34 + 0.05 * S.wobble("bush", i), 0.11, 0.41 + 0.04 * S.wobble("bush", i, 1)) for i in range(4)], PETALS[1:], 0.018)
    s.grass([(-0.44, 0.1), (0.44, 0.24), (-0.3, -0.44), (0.14, -0.44)], high=0.08)


@piece("workshop", hurt=0.32, crook=0.012, smoke=[0.24, 1.5, -0.24], bars=1.7, wheel=[-0.27, 0.19, 0.3], forge=[0.24, 0.23, 0.12],
       slots=[[0.02, 0.0, 0.36], [0.2, 0.0, 0.36], [0.38, 0.0, 0.36], [0.02, 0.13, 0.36], [0.2, 0.13, 0.36], [0.38, 0.13, 0.36]])
def workshop(s):
    # A smithy: stone forge with its great chimney on the right, open front, a grindstone outside.
    for i in range(5):
        for k in range(5):
            if (S.wobble("floor", i, k) + 1) / 2 > 0.12:
                s.box(((i - 2) * 0.185, 0.006, (k - 2) * 0.185 + 0.02), (0.172, 0.04, 0.172), STONES[(i * 3 + k) % 5], S.turn("y", 6 * S.wobble(i, k)), bevel=0.012, loose=False, skip="y")
    s.at((-0.2, 0, -0.44))
    s.masonry(0.2, 0.0, 0.3, STONES, 0.08, 4, 1.0, long=0.15, rect=(0.24, 0.035))
    s.at()
    s.boards((-0.42, 0.28, -0.46), (0.42, 0.74, -0.43), 8, TIMBER_LIGHT, bevel=0.006)
    s.boards((-0.455, 0.02, -0.42), (-0.425, 0.74, 0.08), 5, TIMBER_LIGHT, "z", bevel=0.006)
    for x, z in ((-0.42, -0.42), (0.42, -0.42), (-0.42, 0.12), (0.42, 0.12)):
        s.beam((x, 0.0, z), (x, 0.76, z), 0.08, TIMBER_DARK)
        brace(s, (x, 0.54, z), (x * 0.66, 0.74, z), 0.036, TIMBER)
    s.at((0, 0, -0.15))
    s.vary = 0.12
    s.roof(0.86, 0.56, 0.74, 1.18, SLATE, 7, 8, 0.024, 0.1, 0x47535F, gable=TIMBER_LIGHT, sag=0.045, flare=0.4, moss=0.35)
    s.vary = 0.07
    s.at((0.24, 0, 0.0))
    s.masonry(0.16, 0.0, 0.24, STONES, 0.08, 4, 0.98, long=0.13)
    s.at()
    s.box((0.24, 0.245, 0.02), (0.24, 0.025, 0.22), EMBER, loose=False, glow=1.0)
    for x, z in ((0.17, 0.02), (0.29, 0.07), (0.24, -0.03), (0.21, 0.09), (0.31, -0.02)):
        s.ball((x, 0.262, z), 0.034, BLACK, 6, 4, loose=False, dent=0.15)
    s.at((0.24, 0, -0.24))
    s.masonry(0.115, 0.2, 1.4, STONES, 0.085, 4, 0.78, long=0.12, bevel=0.011, moss=0.2)
    s.box((0, 1.41, 0), (0.24, 0.045, 0.24), STONE_DARK, bevel=0.012, loose=False)
    s.lathe([(0.05, 1.42), (0.04, 1.5)], IRON, 8, loose=False)
    s.at()
    # The anvil on its block, tongs and hammers on the wall, a tub to cool the iron.
    s.rod((-0.08, 0.0, 0.1), (-0.08, 0.14, 0.1), 0.075, BARK, 9, ends=CUT, loose=False)
    s.box((-0.08, 0.175, 0.1), (0.07, 0.06, 0.07), IRON, bevel=0.01, loose=False)
    s.box((-0.08, 0.22, 0.1), (0.2, 0.05, 0.085), IRON_LIGHT, bevel=0.014, loose=False)
    s.rod((-0.18, 0.225, 0.1), (-0.27, 0.235, 0.1), (0.028, 0.004), IRON_LIGHT, 6, loose=False)
    for k in range(4):
        s.beam((-0.3 + k * 0.1, 0.42, -0.415), (-0.3 + k * 0.1, 0.62, -0.415), 0.014, TIMBER, loose=True)
        s.box((-0.3 + k * 0.1, 0.42, -0.41), (0.055, 0.035, 0.03), IRON, loose=True)
    barrel(s, 0.44, 0.0, 0.24, 0.062, 0.14, water=True)
    for x in (-0.35, -0.19):
        s.beam((x, 0.0, 0.3), (x, 0.22, 0.3), 0.04, TIMBER_DARK)
    s.box((-0.27, 0.05, 0.3), (0.2, 0.07, 0.2), TIMBER, bevel=0.012, loose=False)
    lantern(s, -0.42, 0.56, 0.16, 0.06)
    s.grass([(0.5, -0.1), (-0.5, 0.2), (0.2, -0.52), (-0.3, -0.52)], high=0.08)


@piece("grindstone")
def grindstone(s):
    s.rod((-0.032, 0, 0), (0.032, 0, 0), 0.12, STONE_LIGHT, 14, loose=False)
    s.rod((-0.036, 0, 0), (0.036, 0, 0), 0.045, IRON, 8, loose=False)
    s.rod((-0.09, 0, 0), (0.09, 0, 0), 0.016, IRON, 6, loose=False)
    s.box((0.09, 0.04, 0), (0.014, 0.1, 0.022), IRON, loose=False)


@piece("bundle")
def bundle(s):
    """A stack of sawn planks as storage holds it: 27 cm wide, 33 deep, 15 high."""
    for k in range(3):
        for i in range(3):
            s.box(((i - 1) * 0.082, 0.028 + k * 0.048, 0.006 * S.wobble("plank", k, i)), (0.078, 0.042, 0.32), (CUT, 0xD2A86C, 0xC4955A)[(k + i) % 3], S.turn("y", 1.6 * S.wobble("b", k, i)), bevel=0.006, loose=False)
    for z in (-0.09, 0.09):
        s.box((0, 0.076, z), (0.258, 0.152, 0.02), ROPE, bevel=0.005, loose=False)


@piece("log")
def log(s):
    """One felled log lying along x, 24 cm long: what a sawmill's stock and a building site show."""
    s.rod((-0.12, 0.05, 0), (0.12, 0.05, 0), 0.055, BARK, 9, ends=CUT, loose=False)
    s.rod((0.05, 0.08, 0.02), (0.07, 0.115, 0.035), (0.014, 0.01), BARK, 5, ends=CUT, loose=False)


@piece("load")
def load(s):
    """What a person carries on the arms: three logs with a rope, 45 cm wide at a person's own size."""
    for k, (y, z) in enumerate(((0.06, -0.065), (0.06, 0.065), (0.17, 0.0))):
        s.rod((-0.27 - 0.02 * k, y, z), (0.27, y, z), 0.062, BARK, 9, ends=CUT, loose=False)
    for x in (-0.13, 0.13):
        s.box((x, 0.115, 0), (0.028, 0.245, 0.27), ROPE, bevel=0.008, loose=False)


@piece("ammunition")
def ammunition(s):
    """A crate of bolts."""
    s.box((0, 0.05, 0), (0.15, 0.1, 0.15), TIMBER_LIGHT, bevel=0.01, loose=False)
    s.box((0, 0.05, 0), (0.158, 0.03, 0.158), BLUE, bevel=0.004, loose=False)
    for x, z in ((-0.035, -0.03), (0.0, 0.02), (0.035, -0.025), (0.03, 0.04), (-0.035, 0.035)):
        s.rod((x, 0.09, z), (x * 1.25, 0.17, z * 1.25), 0.01, TIMBER_DARK, 5, loose=False)
        s.rod((x * 1.25, 0.165, z * 1.25), (x * 1.35, 0.2, z * 1.35), (0.018, 0.0), IRON_LIGHT, 4, loose=False)


@piece("ammunition-load")
def ammunition_load(s):
    """The same crate for a person's arms."""
    s.box((0, 0.1, 0), (0.42, 0.2, 0.26), TIMBER_LIGHT, bevel=0.018, loose=False)
    s.box((0, 0.1, 0), (0.44, 0.06, 0.28), BLUE, bevel=0.01, loose=False)
    for i in range(7):
        x = -0.15 + 0.05 * i
        z = 0.05 * (1 if i % 2 else -1)
        s.rod((x, 0.19, z), (x, 0.33, z), 0.018, TIMBER_DARK, 5, loose=False)
        s.rod((x, 0.32, z), (x, 0.4, z), (0.036, 0.0), IRON_LIGHT, 4, loose=False)


@piece("loot")
def loot(s):
    """Stolen wood on the ground, with a rope and a red rag so that it is seen."""
    logs_row(s, (0, 0, 0), 3, 0.56, 0.085, "x", 2)
    for x in (-0.14, 0.14):
        s.box((x, 0.16, 0), (0.035, 0.34, 0.42), ROPE, taper=(1, 0.55), bevel=0.01, loose=False)
    s.flag((0.14, 0.42, 0.0), 0.2, 0.13, RED, RED_DARK)
    s.rod((0.14, 0.3, 0.0), (0.14, 0.5, 0.0), 0.012, TIMBER_DARK, 5, loose=False)


# ---------------------------------------------------------------- gates, outposts, roads

def stake(s, x, z, high, radius=0.055, colour=BARK, low=0.0, tip=0.1, loose=True, lean=0.0):
    """A pointed log set in the ground."""
    top = (x + lean * high, high, z)
    s.rod((x, low, z), top, (radius * 1.04, radius * 0.94), colour, 8, loose=loose, caps=(False, False))
    s.rod(top, (x + lean * (high + tip), high + tip, z), (radius * 0.94, 0.0), CUT, 8, loose=loose, caps=(False, False))


@piece("gate", hurt=0.32, bars=1.75, hinges=[[-0.3, 0.0, 0.0], [0.3, 0.0, 0.0]], lamp=[0, 1.02, 0])
def gate(s):
    # The way leads along z; the two leaves turn on their posts. A walk with a small roof goes over them.
    for x in (-0.39, 0.39):
        s.at((x, 0, 0))
        s.masonry(0.12, 0.0, 0.24, STONES, 0.08, 4, 0.92, long=0.14, bevel=0.013, rect=(0.105, 0.19), moss=0.5, loose=False)
        s.at()
        for z in (-0.1, 0.1):
            s.rod((x, 0.2, z), (x, 1.02, z), (0.072, 0.064), TIMBER, 8, ends=CUT, loose=False)
        for y in (0.4, 0.74):
            s.box((x, y, 0), (0.165, 0.045, 0.35), IRON, bevel=0.012, loose=False)
        stake(s, x + 0.075 * np.sign(x), 0.0, 0.62, 0.045)
    s.boards((-0.48, 0.92, -0.2), (0.48, 0.97, 0.2), 6, TIMBER_LIGHT, "z", loose=False, bevel=0.006)
    for z in (-0.185, 0.185):
        s.beam((-0.48, 0.9, z), (0.48, 0.9, z), 0.07, TIMBER_DARK)
        for i in range(8):
            s.box((-0.42 + i * 0.12, 1.045 + 0.006 * S.wobble("rail", i, z), z), (0.108, 0.15, 0.026), TIMBER if i % 2 else TIMBER_LIGHT, bevel=0.006, loose=True)
        s.at((0, 1.0, z * 1.16), S.turn("y", 0 if z > 0 else 180))
        crest = [(-0.095, 0.075), (0.095, 0.075), (0.095, -0.02), (0, -0.12), (-0.095, -0.02)]
        s.slab([(x * 1.18, y * 1.15) for x, y in crest], 0.024, GOLD, loose=False)
        s.slab(crest, 0.034, BLUE, loose=False)
        s.slab([(0, 0.035), (0.035, 0), (0, -0.05), (-0.035, 0)], 0.042, GOLD, loose=False)
        s.at()
    for x in (-0.42, 0.42):
        for z in (-0.15, 0.15):
            s.beam((x, 0.96, z), (x, 1.24, z), 0.045, TIMBER_DARK)
    s.vary = 0.12
    s.roof(0.9, 0.34, 1.22, 1.46, BLUE, 4, 10, 0.022, 0.08, BLUE_DARK, sag=0.03, flare=0.35, moss=0.2, board=TIMBER_DARK)
    s.vary = 0.07
    for x in (-0.33, 0.33):
        lantern(s, x, 0.84, 0.19, 0.07)
    s.grass([(-0.52, 0.2), (0.52, -0.16), (0.46, 0.24)], high=0.08)


@piece("gate-leaf")
def gate_leaf(s):
    # One leaf, its hinge at the origin, reaching along +X. The other one is turned half round.
    for i in range(4):
        tall = 0.74 + 0.05 * math.sin(math.pi * (i + 0.5) / 4)
        s.box((0.052 + i * 0.069, 0.03 + tall / 2, 0), (0.064, tall, 0.05), TIMBER_LIGHT if i % 2 else TIMBER, bevel=0.01, loose=False)
    for y in (0.2, 0.62):
        s.box((0.15, y, 0), (0.29, 0.05, 0.07), IRON, bevel=0.008, loose=False)
        for x in (0.05, 0.12, 0.19, 0.26):
            for z in (-0.036, 0.036):
                s.ball((x, y, z), 0.011, IRON_LIGHT, 5, 3, loose=False)
    s.beam((0.04, 0.25, 0.0), (0.27, 0.57, 0.0), 0.062, TIMBER_DARK)


@piece("outpost", hurt=0.32, crook=0.01, bars=2.25, flag=[0.0, 1.96, 0.0], slots=[[0.26, 0.0, 0.12], [0.26, 0.0, 0.25], [0.26, 0.09, 0.185], [-0.26, 0.0, 0.12], [-0.26, 0.0, 0.25], [-0.26, 0.09, 0.185]], fire=[0.3, 0.0, 0.42])
def outpost(s):
    palisade(s)
    posts(s, 0.23, 0.18, 0.0, 1.46, 0.07)
    crossed(s, 0.22, 0.19, 0.42, 1.0, 0.03)
    for facing in (0, 90, 180, 270):
        r = S.turn("y", facing)
        s.beam(r @ S.v(-0.23, 0.42, 0.21), r @ S.v(0.23, 0.42, 0.21), 0.045, TIMBER)
        for x in (-0.16, 0.16):
            s.beam(r @ S.v(x, 0.94, 0.19), r @ S.v(x, 1.1, 0.3), 0.034, TIMBER)
    s.boards((-0.32, 1.1, -0.32), (0.32, 1.145, 0.32), 6, TIMBER_LIGHT, loose=False, bevel=0.005)
    for facing in (0, 90, 180, 270):
        r = S.turn("y", facing)
        for i in range(5):
            s.box(r @ S.v(-0.24 + i * 0.12, 1.23 + 0.008 * S.wobble(facing, i), 0.3), (0.108, 0.17, 0.024), TIMBER if i % 2 else TIMBER_LIGHT, r, bevel=0.006, loose=True)
    s.vary = 0.13
    s.cone(0.0, 0.33, 1.86, 1.48, OCHRE, 4, 5, 0.09, 0.024, hips=0x8A5732, flare=0.45, moss=0.35)
    s.vary = 0.07
    s.rod((0, 1.8, 0), (0, 2.44, 0), (0.018, 0.012), TIMBER_DARK, 6, loose=False)
    s.ball((0, 2.45, 0), 0.028, GOLD, 6, 4, loose=False)
    shield(s, 0.0, 1.23, 0.318, 0, 0.08)
    lantern(s, 0.2, 1.08, 0.3, 0.06)
    for x in (-0.06, 0.06):
        s.beam((x, 0, -0.33), (x, 1.12, -0.27), 0.02, TIMBER_LIGHT)
    for k in range(7):
        s.rod((-0.065, 0.12 + k * 0.145, -0.325 + k * 0.008), (0.065, 0.12 + k * 0.145, -0.325 + k * 0.008), 0.01, TIMBER_LIGHT, 5, loose=True)


def palisade(s):
    # Pointed logs round the cell, open to the front.
    n = 8
    for facing in (0, 90, 180, 270):
        r = S.turn("y", facing)
        for i in range(n):
            x = -0.44 + 0.88 * i / (n - 1) if facing == 0 else -0.44 + 0.88 * (i + 0.5) / n
            if facing == 0 and 2 <= i <= 5:
                continue
            a = r @ S.v(x, 0, 0.44)
            stake(s, a[0], a[2], 0.42 + 0.055 * S.wobble("pale", facing, i), 0.054 + 0.005 * S.wobble("round", facing, i), BARK if i % 2 else TIMBER, lean=0.03 * S.wobble("lean", facing, i))
        if facing:
            s.beam(r @ S.v(-0.43, 0.27, 0.385), r @ S.v(0.43, 0.27, 0.385), 0.036, TIMBER_DARK, loose=True)
    s.grass([(-0.4, 0.53), (0.52, 0.2), (-0.53, -0.1), (0.1, -0.53)], high=0.09)


piece("outpost-walls")(palisade)


@piece("raid-gate", crook=0.015, fires=[[-0.44, 1.06, 0.0], [0.44, 1.06, 0.0]])
def raid_gate(s):
    # Where raiders come out of the wood: burnt trunks lashed together, tusks, hides and a horned skull. The way leads along z.
    for x in (-0.44, 0.44):
        side = np.sign(x)
        s.rod((x, 0, 0), (x - 0.03 * side, 0.5, 0.01), (0.085, 0.07), BLACK, 8, loose=False)
        s.rod((x - 0.03 * side, 0.5, 0.01), (x, 0.96, 0), (0.07, 0.055), 0x3A2E2C, 8, loose=False)
        for k, (dx, dz, high) in enumerate(((0.09, 0.13, 0.56), (0.1, -0.13, 0.66), (-0.05, 0.17, 0.36), (0.02, -0.2, 0.42))):
            sx = x + dx * side
            s.rod((sx, 0, dz), (sx + 0.05 * side, high * 0.55, dz * 1.35), (0.05, 0.036), 0x4A3A33 if k % 2 else BLACK, 6, loose=False, caps=(False, False))
            s.rod((sx + 0.05 * side, high * 0.55, dz * 1.35), (sx + 0.13 * side, high, dz * 1.9), (0.036, 0.0), 0x6B564A, 6, loose=False, caps=(False, False))
        # Tusks curve in over the way.
        a, b, c, d = S.v(x - 0.03 * side, 0.18, 0.09), S.v(x - 0.13 * side, 0.3, 0.17), S.v(x - 0.16 * side, 0.46, 0.17), S.v(x - 0.12 * side, 0.6, 0.12)
        for p, q, r0, r1 in ((a, b, 0.036, 0.03), (b, c, 0.03, 0.02), (c, d, 0.02, 0.0)):
            s.rod(p, q, (r0, r1), BONE, 7, loose=False, caps=(False, False))
        for y in (0.28, 0.62):
            for k in range(3):
                s.lathe([(0.088, y + k * 0.022), (0.092, y + k * 0.022 + 0.011), (0.088, y + k * 0.022 + 0.022)], ROPE, 8, (x - 0.024 * side, 0, 0.008), loose=False, cap=False)
        s.lathe([(0.06, 0.94), (0.11, 1.03), (0.115, 1.06), (0.09, 1.045), (0.0, 1.03)], IRON, 9, (x, 0, 0), loose=False, cap=False)
        s.slab([(-0.085, 0), (0.085, 0), (0.07, -0.2), (0.085, -0.42), (0.03, -0.36), (0.0, -0.46), (-0.05, -0.37), (-0.075, -0.2)], 0.014, RED, (x - 0.01 * side, 0.82, 0.1), S.turn("x", -4))
        s.slab([(0, 0.05), (0.04, 0), (0, -0.05), (-0.04, 0)], 0.012, BLACK, (x - 0.01 * side, 0.66, 0.116), S.turn("x", -4))
        s.ball((x + 0.1 * side, 0.05, 0.12), 0.055, BONE, 7, 5, loose=False)
    s.rod((-0.56, 0.84, 0), (0.0, 0.89, 0), (0.05, 0.055), BLACK, 8, loose=False)
    s.rod((0.0, 0.89, 0), (0.56, 0.85, 0), (0.055, 0.045), 0x3A2E2C, 8, loose=False)
    for i, x in enumerate((-0.27, -0.17, 0.18, 0.29)):
        s.rod((x, 0.84, 0.05), (x + 0.01, 0.68 - 0.04 * (i % 2), 0.055), 0.006, ROPE, 4, loose=False, caps=(False, False))
        s.rod((x + 0.01, 0.69 - 0.04 * (i % 2), 0.055), (x + 0.015, 0.6 - 0.04 * (i % 2), 0.055), (0.016, 0.0), BONE, 5, loose=False, caps=(False, False))
    # The skull with its horns.
    s.ball((0, 0.93, 0.05), (0.1, 0.115, 0.085), BONE, 9, 6, loose=False)
    s.box((0, 0.82, 0.1), (0.085, 0.1, 0.085), BONE, bevel=0.02, taper=(1.3, 1.1), loose=False)
    for x in (-0.04, 0.04):
        s.ball((x, 0.925, 0.13), (0.026, 0.03, 0.014), BLACK, 6, 4, loose=False)
    s.slab([(0, 0.03), (0.014, 0), (-0.014, 0)], 0.01, BLACK, (0, 0.845, 0.146), loose=False)
    for side in (-1, 1):
        a, b, c, d = S.v(side * 0.07, 0.99, 0.04), S.v(side * 0.2, 1.03, 0.04), S.v(side * 0.29, 1.12, 0.05), S.v(side * 0.29, 1.25, 0.07)
        for p, q, r0, r1 in ((a, b, 0.036, 0.03), (b, c, 0.03, 0.02), (c, d, 0.02, 0.0)):
            s.rod(p, q, (r0, r1), 0xC9B892, 7, loose=False, caps=(False, False))


ROADS = {"road-single": "", "road-end": "n", "road-straight": "ns", "road-bend": "ne", "road-tee": "nes", "road-cross": "nesw"}


def road(open_sides):
    """The stones of a trodden road; the path itself is painted into the ground. Letters name the sides it goes on: n is -z, e +x,
    s +z, w -x."""
    def build(s):
        s.vary = 0.1
        sides = {"n": (0, -1), "e": (1, 0), "s": (0, 1), "w": (-1, 0)}
        for i in range(6):
            for k in range(6):
                x, z = (i - 2.5) / 6 + 0.03 * S.wobble(open_sides, i, k), (k - 2.5) / 6 + 0.03 * S.wobble(open_sides, i, k, "z")
                # Inside the path, which narrows where it goes nowhere.
                reach = 0.3
                inside = abs(x) < reach and abs(z) < reach or any(letter in open_sides and (x * a + z * b) > 0 and abs(x * b + z * a) < reach for letter, (a, b) in sides.items())
                chance = (S.wobble("slab", open_sides, i, k) + 1) / 2
                if not inside or chance < 0.34:
                    continue
                n = 5 + int(chance * 31) % 3
                r = 0.05 + 0.028 * chance
                outline = [(math.cos(math.tau * j / n + chance * 9) * r * (1 + 0.2 * S.wobble(i, k, j)), math.sin(math.tau * j / n + chance * 9) * r * 0.86 * (1 + 0.2 * S.wobble(i, k, j, 1))) for j in range(n)]
                part = s.slab(outline, 0.03, (0xB9AC94, 0xA69A86, 0xC6B99E, 0x958C7E)[int(chance * 53) % 4], (x, 0.004 + 0.004 * S.wobble(i, k, "y"), z), S.turn("y", 0) @ S.turn("x", -90), loose=False)
                part.moss = 0.1
        for letter, (x, z) in sides.items():
            if letter not in open_sides:
                for i in range(3):
                    p = S.v(x, 0, z) * (0.38 + 0.03 * S.wobble(letter, i, open_sides)) + S.v(z, 0, x) * ((i - 1) * 0.26 + 0.05 * S.wobble(letter, i))
                    s.ball((p[0], 0.012, p[2]), (0.05 + 0.012 * S.wobble(letter, i, 2), 0.034, 0.044), STONES[i % 5], 6, 4, loose=False, dent=0.14).moss = 0.5
    return build


for road_name, road_sides in ROADS.items():
    piece(road_name, opens=road_sides)(road(road_sides))


# ---------------------------------------------------------------- shots, fire, cloth

@piece("shot-arrow")
def shot_arrow(s):
    bolt(s, 0.0, 0.34, 0.012)


@piece("shot-bolt")
def shot_bolt(s):
    bolt(s, 0.0, 0.72, 0.02)


@piece("shot-ball")
def shot_ball(s):
    s.ball((0, 0, 0), 0.085, IRON, 9, 6, loose=False)


@piece("shot-boulder")
def shot_boulder(s):
    s.ball((0, 0, 0), 0.13, STONE_LIGHT, 8, 6, loose=False, dent=0.14)


@piece("flag")
def flag(s):
    s.flag((0.015, -0.1, 0), 0.46, 0.26, BLUE, GOLD)


@piece("raid-flag")
def raid_flag(s):
    s.flag((0.015, -0.1, 0), 0.4, 0.26, RED, BLACK)


@piece("flame")
def flame(s):
    """A fire a hand high, tongues of three colours; the game makes it flicker."""
    s.lathe([(0.0, 0.0), (0.075, 0.045), (0.07, 0.1), (0.035, 0.18), (0.0, 0.27)], 0xF2801E, 7, loose=False, glow=1.0, cap=False)
    s.lathe([(0.0, 0.0), (0.045, 0.04), (0.035, 0.1), (0.0, 0.2)], EMBER, 6, (0.045, 0.0, 0.02), loose=False, glow=1.0, cap=False)
    s.lathe([(0.0, 0.0), (0.04, 0.03), (0.03, 0.08), (0.0, 0.17)], EMBER, 6, (-0.04, 0.0, 0.03), loose=False, glow=1.0, cap=False)
    s.lathe([(0.0, 0.01), (0.045, 0.05), (0.03, 0.1), (0.0, 0.17)], 0xFFE08A, 6, (0.012, 0.0, 0.05), loose=False, glow=1.0, cap=False, start=0.5)


@piece("smoke")
def smoke(s):
    s.ball((0, 0, 0), 0.1, 0xE2DED6, 9, 6, loose=False, dent=0.1)
    s.ball((0.055, 0.03, 0.02), 0.07, 0xE2DED6, 8, 5, loose=False, dent=0.1)
    s.ball((-0.05, 0.035, -0.03), 0.065, 0xE2DED6, 8, 5, loose=False, dent=0.1)


@piece("campfire")
def campfire(s):
    for i in range(9):
        a = math.tau * i / 9
        s.ball((math.cos(a) * 0.15, 0.028, math.sin(a) * 0.15), (0.045, 0.04, 0.045), STONES[i % 5], 6, 4, loose=False, dent=0.16)
    s.ball((0, 0.0, 0), (0.12, 0.02, 0.12), 0x35291F, 8, 3, loose=False)
    for i in range(4):
        r = S.turn("y", 48 * i)
        s.rod(r @ S.v(-0.12, 0.03, 0), r @ S.v(0.02, 0.13, 0), 0.024, TIMBER_DARK, 7, ends=CUT, loose=False)


GROUNDLESS = {"arrow-head", "arrow-bow", "cannon-head", "cannon-barrel", "precision-head", "precision-bow", "precision-arm", "precision-bolt", "siege-head", "siege-arm",
              "saw-blade", "saw-log", "grindstone", "string", "shot-arrow", "shot-bolt", "shot-ball", "shot-boulder", "flag", "raid-flag", "flame", "smoke", "load", "ammunition-load",
              "bundle", "log", "ammunition"}


def build(name, collection, mat, rays=40):
    # Every building has a plain copy for far away and for weak devices.
    far = name.endswith("-far")
    make, values, hurt, crook = PIECES[name.removesuffix("-far")]
    s = S.Shape(name)
    s.plain = far
    # What is left of a part after a fight depends on its name, and that must not depend on the variant's.
    s.name = name.removesuffix("-far").removesuffix("-hurt")
    s.loose = True
    make(s)
    if hurt is not None:
        s.hurt(hurt)
    s.name = name
    obj = s.object(collection, mat, ground=name not in GROUNDLESS, rays=rays, crook=crook, fine=0.4 if far else 0.17)
    if far:
        return obj, {}
    return obj, {**values, **({"lamps": [[round(float(c), 3) for c in p] for p in s.lamps]} if s.lamps else {})}


def generate(output_path, arguments, inputs):
    global S
    shapes = inputs.load_source("shapes")
    S = shapes["Module"](shapes) if isinstance(shapes, dict) else shapes
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mat = S.material("raid-settlement")
    names = [*PIECES, *(f"{name}-far" for name in PIECES if f"{name}-hurt" in PIECES)]
    return S.export(output_path, arguments, names, lambda name, collection: build(name, collection, mat), "raid-settlement-v2")
