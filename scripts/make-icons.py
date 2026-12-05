"""Draw the Lucid Studio application icon and write every format the builds need.

The mark is plain geometry (rounded square, diagonal gradient, an "L" made of two bars), so it needs
no font or SVG renderer. Run with Pillow installed:  python3 scripts/make-icons.py
Outputs go to shared/icons/: icon.svg, icon-<size>.png, icon.png (512), icon.ico, icon.icns.
"""
from pathlib import Path
import io
import struct
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parents[1] / 'shared/icons'
TOP, BOTTOM = (84, 104, 255), (56, 198, 180)      # indigo to teal


def draw(size):
    scale = 4                                      # supersample for smooth edges
    big = size * scale
    gradient = Image.new('RGB', (big, big))
    pixels = gradient.load()
    for y in range(big):
        for x in range(big):
            t = (x + y) / (2 * big - 2)
            pixels[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(TOP, BOTTOM))
    mask = Image.new('L', (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius=round(big * 0.225), fill=255)
    icon = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    icon.paste(gradient, (0, 0), mask)
    pen = ImageDraw.Draw(icon)
    stem = round(big * 0.135)
    left, top, bottom, right = round(big * 0.32), round(big * 0.24), round(big * 0.76), round(big * 0.70)
    radius = round(stem * 0.28)
    pen.rounded_rectangle((left, top, left + stem, bottom), radius=radius, fill=(255, 255, 255, 255))
    pen.rounded_rectangle((left, bottom - stem, right, bottom), radius=radius, fill=(255, 255, 255, 255))
    return icon.resize((size, size), Image.LANCZOS)


def png_bytes(image):
    data = io.BytesIO()
    image.save(data, 'PNG', optimize=True)
    return data.getvalue()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    images = {size: draw(size) for size in (16, 32, 48, 64, 128, 256, 512, 1024)}
    for size in (32, 128, 256, 512):
        (OUT / f'icon-{size}.png').write_bytes(png_bytes(images[size]))
    (OUT / 'icon.png').write_bytes(png_bytes(images[512]))
    images[256].save(OUT / 'icon.ico', sizes=[(s, s) for s in (16, 32, 48, 64, 128, 256)])
    # ICNS: a header followed by typed PNG entries.
    entries = b''
    for kind, size in ((b'icp4', 16), (b'icp5', 32), (b'icp6', 64), (b'ic07', 128), (b'ic08', 256), (b'ic09', 512), (b'ic10', 1024)):
        body = png_bytes(images[size])
        entries += kind + struct.pack('>I', len(body) + 8) + body
    (OUT / 'icon.icns').write_bytes(b'icns' + struct.pack('>I', len(entries) + 8) + entries)
    (OUT / 'icon.svg').write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#5468ff"/><stop offset="1" stop-color="#38c6b4"/></linearGradient></defs>'
        '<rect width="100" height="100" rx="22.5" fill="url(#g)"/>'
        '<rect x="32" y="24" width="13.5" height="52" rx="3.8" fill="#fff"/><rect x="32" y="62.5" width="38" height="13.5" rx="3.8" fill="#fff"/></svg>\n')
    print('icons written to', OUT)


if __name__ == '__main__':
    main()
