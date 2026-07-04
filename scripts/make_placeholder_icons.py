"""One-off script to generate placeholder solid-color PNG icons (no Pillow/ImageMagick available).
Run: python3 scripts/make_placeholder_icons.py
Swap public/icons/*.png for real branding when available.
"""
import struct
import zlib
import pathlib

BG = (99, 102, 241)  # indigo-500
FG = (255, 255, 255)
SIZES = [16, 32, 48, 128]
OUT_DIR = pathlib.Path(__file__).resolve().parent.parent / "public" / "icons"


def chunk(tag: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def make_png(size: int) -> bytes:
    # Simple "S" glyph (bag-less lettermark) drawn on a solid background, scaled per size.
    rows = []
    mid = size / 2
    radius = size * 0.32
    for y in range(size):
        row = bytearray()
        for x in range(size):
            dx, dy = x - mid, y - mid
            inside_circle = (dx * dx + dy * dy) ** 0.5 <= radius
            r, g, b = FG if inside_circle else BG
            row += bytes((r, g, b, 255))
        rows.append(bytes([0]) + bytes(row))  # filter byte 0 (None) per scanline

    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", ihdr)
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    return png


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        path = OUT_DIR / f"icon{size}.png"
        path.write_bytes(make_png(size))
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
