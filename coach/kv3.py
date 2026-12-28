"""Liest KeyValues3 (Version 5) aus kompilierten CS2-Dateien. Nur so viel, wie Bombenplätze brauchen."""
import struct

ZERO = {1: None, 13: True, 14: False, 15: 0, 16: 1, 17: 0.0, 18: 1.0, 26: 0, 27: 1}


def blocks(blob: bytes) -> dict[str, bytes]:
    """Zerlegt eine Ressource in ihre benannten Blöcke."""
    start, count = 8 + struct.unpack_from("<I", blob, 8)[0], struct.unpack_from("<I", blob, 12)[0]
    out = {}
    for pos in range(start, start + 12 * count, 12):
        offset, size = struct.unpack_from("<II", blob, pos + 4)
        out[blob[pos:pos + 4].decode("latin1")] = blob[pos + 4 + offset:pos + 4 + offset + size]
    return out


class _Lanes:
    """Werte gleicher Breite liegen hintereinander, je Breite in einer eigenen Spur."""
    def __init__(self, buf, pos, n1, n2, n4, n8):
        self.buf, self.at = buf, {1: pos}
        pos += n1
        for width, n in ((2, n2), (4, n4), (8, n8)):
            if n:
                pos += -pos % width
            self.at[width] = pos
            pos += n * width
        self.end = pos

    def take(self, fmt):
        width = struct.calcsize(fmt)
        value = struct.unpack_from("<" + fmt, self.buf, self.at[width])[0]
        self.at[width] += width
        return value


def _unpack(method: int, part: bytes, size: int, history=b"") -> bytes:
    if method == 0:
        return part[:size]
    if method == 1:
        import lz4.block
        return lz4.block.decompress(part, uncompressed_size=size, dict=history[-65536:])
    if method == 2:
        from compression import zstd
        return zstd.ZstdDecompressor().decompress(part, max_length=size)
    raise ValueError("unbekannte Kompression")


def parse(data: bytes):
    if data[:4] != b"\x053VK":
        raise ValueError("unbekannte KV3-Version")
    method = struct.unpack_from("<I", data, 20)[0]
    h = struct.unpack_from("<23I", data, 28)
    pos, raw = 120, []
    for size, packed in (h[11:13], h[13:15]):
        if max(size, packed) > 1 << 28:
            raise ValueError("Block zu groß")
        n = packed if method else size
        raw.append(_unpack(method, data[pos:pos + n], size))
        pos += n
    first, second = raw
    side = _Lanes(first, 0, h[0], h[9], h[1], h[2])
    strings = []
    for _ in range(side.take("i")):
        end = first.index(b"\0", side.at[1])
        strings.append(first[side.at[1]:end].decode("utf8", "replace"))
        side.at[1] = end + 1
    objects = h[4] & 0xFFFF
    sizes = iter(struct.unpack_from(f"<{objects}I", second, 0))
    main = _Lanes(second, objects * 4, h[15], h[16], h[17], h[18])
    types, tail = main.end, main.end + h[3]
    lengths = struct.unpack_from(f"<{h[7]}I", second, tail)
    if method == 1:  # LZ4: Stücke zu 16 KB, die aufeinander aufbauen
        body = b""
        chunk = iter(struct.unpack_from(f"<{h[10] // 2}H", second, tail + 4 * h[7] + 4))
        for want in lengths:
            goal = len(body) + want
            while len(body) < goal:
                n = next(chunk)
                body += _unpack(1, data[pos:pos + n], min(16384, goal - len(body)), body)
                pos += n
    else:
        body = _unpack(method, data[pos:], h[8]) if h[8] else b""
    blobs, start = [], 0
    for want in lengths:
        blobs.append(body[start:start + want])
        start += want
    blob = iter(blobs)

    def kind():
        nonlocal types
        t = second[types]
        types += 1
        if t & 0x80:
            types += 1  # Zusatzangabe wie „Ressource“, hier ohne Bedeutung
        return t & 0x3F

    def value(t, lane, other):
        if t in ZERO:
            return ZERO[t]
        if t == 6:
            n = lane.take("i")
            return "" if n < 0 else strings[n]
        if t in (2, 23):
            return lane.take("B")
        if t in (3, 4, 5, 11, 12, 19, 20, 21):
            return lane.take({3: "q", 4: "Q", 5: "d", 11: "i", 12: "I", 19: "f", 20: "h", 21: "H"}[t])
        if t == 7:
            return next(blob)
        if t == 8:
            return [value(kind(), lane, other) for _ in range(lane.take("i"))]
        if t in (10, 24, 25):
            n, item = lane.take("i" if t == 10 else "B"), kind()
            return [value(item, *((other, lane) if t == 25 else (lane, other))) for _ in range(n)]
        if t == 9:
            return {strings[lane.take("i")]: value(kind(), lane, other) for _ in range(next(sizes))}
        raise ValueError(f"unbekannter KV3-Typ {t}")

    return value(kind(), main, side)
