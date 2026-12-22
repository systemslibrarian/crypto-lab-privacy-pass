"""The elliptic curve steps that the token game needs, using only the Python standard library.

You do not need to read this file to do the exercises. It adds and multiplies points of the
curve P-384, writes a point as 49 bytes, and turns bytes into a point in the way of RFC 9380
(suite P384_XMD:SHA-384_SSWU_RO_, section 8.3). It is for this classroom game only. It is slow
and it does not protect its secret numbers, so real programs should use a maintained, reviewed
library.
"""

import hashlib

# The curve y*y = x*x*x - 3*x + B modulo P. It has N points, and G is the usual start point.
P = 2**384 - 2**128 - 2**96 + 2**32 - 1
B = 0xB3312FA7E23EE7E4988E056BE3F82D19181D9C6EFE8141120314088F5013875AC656398D8A2ED19D2A85C8EDD3EC2AEF
N = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFC7634D81F4372DDF581A0DB248B0A77AECEC196ACCC52973
G = (
    0xAA87CA22BE8B05378EB1C71EF320AD746E1D3B628BA79B9859F741E082542A385502F25DBF55296C3A545E3872760AB7,
    0x3617DE4A96262C6F5D9E98BF9292DC29F8F41DBD289A147CE9DA3113B5F0B8C00A60B1CE1D7E819D7A431D7C90EA0E5F,
)
POINT_BYTES = 49
HASH_BLOCK = 128  # SHA-384 reads its input in blocks of 128 bytes.


def _double(point):
    """Twice a point in Jacobian coordinates: (x, y, z) stands for (x / z**2, y / z**3)."""
    x, y, z = point
    delta, gamma = z * z % P, y * y % P
    beta = x * gamma % P
    alpha = 3 * (x - delta) * (x + delta) % P
    x3 = (alpha * alpha - 8 * beta) % P
    return x3, (alpha * (4 * beta - x3) - 8 * gamma * gamma) % P, 2 * y * z % P


def _add(point, other):
    """The sum of a Jacobian point and an ordinary point (x, y)."""
    x1, y1, z1 = point
    x2, y2 = other
    if z1 == 0:
        return x2, y2, 1
    square = z1 * z1 % P
    h = (x2 * square - x1) % P
    r = (y2 * z1 * square - y1) % P
    if h == 0:
        return _double(point) if r == 0 else (1, 1, 0)
    h2 = h * h % P
    h3, v = h * h2 % P, x1 * h2 % P
    x3 = (r * r - h3 - 2 * v) % P
    return x3, (r * (v - x3) - y1 * h3) % P, z1 * h % P


def _plain(point):
    """Turn a Jacobian point back into (x, y)."""
    x, y, z = point
    if z == 0:
        raise ValueError("the result is the neutral point, which has no coordinates")
    inverse = pow(z, -1, P)
    square = inverse * inverse % P
    return x * square % P, y * square * inverse % P


def add(point, other):
    return _plain(_add((*point, 1), other))


def multiply(number, point):
    """Add a point to itself `number` times."""
    result = (1, 1, 0)
    for bit in bin(number % N)[2:]:
        result = _double(result)
        if bit == "1":
            result = _add(result, point)
    return _plain(result)


def encode(point):
    """A point as 49 bytes: 2 or 3 for an even or odd y, then x."""
    x, y = point
    return bytes([2 + y % 2]) + x.to_bytes(48, "big")


def _expand(message, tag, size):
    """RFC 9380 section 5.3.1: `size` evenly spread bytes from a message and a purpose tag."""
    tag += bytes([len(tag)])
    first = hashlib.sha384(bytes(HASH_BLOCK) + message + size.to_bytes(2, "big") + b"\x00" + tag).digest()
    block = hashlib.sha384(first + b"\x01" + tag).digest()
    output, number = block, 1
    while len(output) < size:
        number += 1
        mixed = bytes(a ^ b for a, b in zip(first, block))
        block = hashlib.sha384(mixed + bytes([number]) + tag).digest()
        output += block
    return output[:size]


def _curve_equation(x):
    return (x * x * x - 3 * x + B) % P


def _map_to_curve(u):
    """RFC 9380 section 6.6.2 (simplified SWU) with A = -3 and Z = -12."""
    z_u2 = -12 * u * u % P
    bottom = (z_u2 * z_u2 + z_u2) % P
    if bottom:
        x = B * pow(3, -1, P) * (1 + pow(bottom, -1, P)) % P
    else:
        x = B * pow(-12 * -3, -1, P) % P
    if pow(_curve_equation(x), (P - 1) // 2, P) == P - 1:  # not a square: take the second candidate
        x = z_u2 * x % P
    y = pow(_curve_equation(x), (P + 1) // 4, P)
    return x, y if y % 2 == u % 2 else P - y


def hash_to_curve(message, tag):
    """RFC 9380: a point that looks random and has no known relation to other points."""
    data = _expand(message, tag, 144)
    u0, u1 = (int.from_bytes(data[start:start + 72], "big") % P for start in (0, 72))
    return add(_map_to_curve(u0), _map_to_curve(u1))
