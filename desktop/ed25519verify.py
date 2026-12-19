"""Pure-Python RFC 8032 Ed25519 signature verifier (stdlib only).

Works identically on Linux, Flatpak, ARM64, and Windows without OpenSSL CLI,
GPG, minisign, or third-party crypto packages.
"""
from __future__ import annotations
import base64
import hashlib

_Q = 2**255 - 19
_L = 2**252 + 27742317777372353535851937790883648493
_D = (-121665 * pow(121666, _Q - 2, _Q)) % _Q
_I = pow(2, (_Q - 1) // 4, _Q)

_ED25519_SPKI_PREFIX = bytes.fromhex('302a300506032b6570032100')


def _inv(x: int) -> int:
    return pow(x, _Q - 2, _Q)


def _xrecover(y: int) -> int:
    xx = (y * y - 1) * _inv(_D * y * y + 1) % _Q
    x = pow(xx, (_Q + 3) // 8, _Q)
    if (x * x - xx) % _Q != 0:
        x = (x * _I) % _Q
    if (x * x - xx) % _Q != 0:
        raise ValueError('not a valid Ed25519 point')
    if x % 2 != 0:
        x = _Q - x
    return x


_BY = (4 * _inv(5)) % _Q
_BX = _xrecover(_BY)
_B = (_BX % _Q, _BY % _Q, 1, (_BX * _BY) % _Q)


def _point_add(p1, p2):
    x1, y1, z1, t1 = p1
    x2, y2, z2, t2 = p2
    a = ((y1 - x1) * (y2 - x2)) % _Q
    b = ((y1 + x1) * (y2 + x2)) % _Q
    c = (2 * _D * t1 * t2) % _Q
    d = (2 * z1 * z2) % _Q
    e = (b - a) % _Q
    f = (d - c) % _Q
    g = (d + c) % _Q
    h = (b + a) % _Q
    return ((e * f) % _Q, (g * h) % _Q, (f * g) % _Q, (e * h) % _Q)


def _scalarmult(pt, e: int):
    acc = (0, 1, 1, 0)
    addend = pt
    while e > 0:
        if e & 1:
            acc = _point_add(acc, addend)
        addend = _point_add(addend, addend)
        e >>= 1
    return acc


def _encodepoint(pt) -> bytes:
    x, y, z, _ = pt
    zi = _inv(z)
    x = (x * zi) % _Q
    y = (y * zi) % _Q
    bits = y | ((x & 1) << 255)
    return bits.to_bytes(32, 'little')


def _decodepoint(data: bytes):
    if len(data) != 32:
        raise ValueError('invalid point length')
    y = int.from_bytes(data, 'little') & ((1 << 255) - 1)
    if y >= _Q:
        raise ValueError('y out of range')
    sign = data[31] >> 7
    x = _xrecover(y)
    if (x & 1) != sign:
        x = _Q - x
    return (x, y, 1, (x * y) % _Q)


def parse_public_key(pem_or_raw: bytes | str) -> bytes:
    """Extract the 32-byte raw Ed25519 public key from PEM (SPKI) or raw bytes."""
    if isinstance(pem_or_raw, str):
        pem_or_raw = pem_or_raw.encode('ascii')
    text = pem_or_raw.strip()
    if b'BEGIN PUBLIC KEY' in text:
        lines = [ln.strip() for ln in text.splitlines() if ln.strip() and not ln.strip().startswith(b'-----')]
        der = base64.b64decode(b''.join(lines))
        if len(der) == len(_ED25519_SPKI_PREFIX) + 32 and der.startswith(_ED25519_SPKI_PREFIX):
            return der[-32:]
        raise ValueError('not an Ed25519 SubjectPublicKeyInfo public key')
    if len(text) == 32:
        return text
    raise ValueError('unsupported Ed25519 public key format')


def parse_signature(sig_bytes: bytes | str) -> bytes:
    """Decode a 64-byte raw or base64-encoded Ed25519 signature."""
    if isinstance(sig_bytes, str):
        sig_bytes = sig_bytes.encode('ascii')
    raw = sig_bytes.strip()
    if len(raw) == 64:
        return raw
    decoded = base64.b64decode(raw, validate=True)
    if len(decoded) != 64:
        raise ValueError('invalid Ed25519 signature length')
    return decoded


def verify_ed25519(message: bytes, signature: bytes | str, public_key: bytes | str) -> bool:
    """Verify an RFC 8032 Ed25519 signature. Returns True iff valid."""
    try:
        pk = parse_public_key(public_key)
        sig = parse_signature(signature)
        r_bytes = sig[:32]
        s = int.from_bytes(sig[32:], 'little')
        if s >= _L:
            return False
        a_pt = _decodepoint(pk)
        r_pt = _decodepoint(r_bytes)
        k = int.from_bytes(hashlib.sha512(r_bytes + pk + message).digest(), 'little') % _L
        lhs = _scalarmult(_B, s)
        rhs = _point_add(r_pt, _scalarmult(a_pt, k))
        return _encodepoint(lhs) == _encodepoint(rhs)
    except Exception:
        return False
