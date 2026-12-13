"""Generates DiviTap brand assets: app icon, Android adaptive layers, splash, favicon, Play Store graphics.

Run from the repo root: python3 design/generate-brand-assets.py
Needs: pip install cairocffi pillow
The mark is a geometric "J" with a separate dot beside the stem. The dot is a captured payment.
"""
import io
import math
import os

import cairocffi as cairo
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ASSETS = os.path.join(ROOT, 'apps', 'mobile', 'assets')
STORE = os.path.join(ROOT, 'design', 'store')

INK = (0x2A / 255, 0x47 / 255, 0xC7 / 255)  # brand fill, light theme
DOT = (0xB0 / 255, 0xC1 / 255, 0xFF / 255)
WHITE = (1, 1, 1)
MINT = (0x9D / 255, 0xB1 / 255, 0xFF / 255)  # brand on dark surfaces


def mark(ctx, size, color, dot_color, scale=1.0):
    """Draw the J and dot centered in a square canvas of `size` px. Geometry is on a 1024 grid."""
    u = size / 1024.0 * scale
    ctx.save()
    ctx.translate(size / 2 - 392 * u, size / 2 - 525 * u)
    ctx.scale(u, u)
    ctx.set_source_rgb(*color)
    ctx.set_line_width(128)
    ctx.set_line_cap(cairo.LINE_CAP_BUTT)
    ctx.move_to(562, 260)
    ctx.line_to(562, 590)
    ctx.arc(392, 590, 170, 0, math.pi)
    ctx.stroke()
    ctx.set_source_rgb(*dot_color)
    ctx.arc(392, 430, 56, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()


def surface(w, h, bg=None):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    c = cairo.Context(s)
    if bg:
        c.set_source_rgb(*bg)
        c.paint()
    return s, c


def to_pil(s):
    buf = io.BytesIO()
    s.write_to_png(buf)
    buf.seek(0)
    return Image.open(buf).convert('RGBA')


def save(img, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)
    print('wrote', os.path.relpath(path, ROOT))


def tile(size, color, dot_color, bg=None, scale=1.0):
    s, c = surface(size, size, bg)
    mark(c, size, color, dot_color, scale)
    return to_pil(s)


def font(px, weight):
    for p in (
        f'/usr/share/fonts/opentype/inter/Inter-{weight}.otf',
        'C:/Windows/Fonts/segoeuib.ttf' if weight != 'Regular' else 'C:/Windows/Fonts/segoeui.ttf',
    ):
        if os.path.exists(p):
            return ImageFont.truetype(p, px)
    return ImageFont.load_default()


def main():
    icon = tile(1024, WHITE, DOT, bg=INK)
    save(icon, os.path.join(ASSETS, 'icon.png'))
    save(icon, os.path.join(STORE, 'icon-1024.png'))
    save(icon.resize((512, 512), Image.LANCZOS), os.path.join(STORE, 'icon-512.png'))

    # Android adaptive layers: the visible area is the central 66%.
    s, c = surface(1024, 1024, INK)
    save(to_pil(s), os.path.join(ASSETS, 'android-icon-background.png'))
    save(tile(1024, WHITE, DOT, scale=0.9), os.path.join(ASSETS, 'android-icon-foreground.png'))
    save(tile(1024, WHITE, WHITE, scale=0.9), os.path.join(ASSETS, 'android-icon-monochrome.png'))

    # Splash: mark only on transparent; the splash plugin supplies the background color.
    save(tile(1024, INK, INK), os.path.join(ASSETS, 'splash-icon.png'))
    save(tile(1024, MINT, MINT), os.path.join(ASSETS, 'splash-icon-dark.png'))
    save(tile(256, WHITE, DOT, bg=INK).resize((48, 48), Image.LANCZOS), os.path.join(ASSETS, 'favicon.png'))

    # Play Store feature graphic, 1024x500.
    w, h = 1024, 500
    base = Image.new('RGBA', (w, h), tuple(round(v * 255) for v in INK) + (255,))
    base.alpha_composite(tile(380, WHITE, DOT, scale=0.9), (48, 60))
    d = ImageDraw.Draw(base)
    d.text((440, 150), 'DiviTap', font=font(112, 'SemiBold'), fill=(255, 255, 255, 255))
    d.text((446, 296), 'Shared expenses, captured as you pay', font=font(28, 'Regular'), fill=tuple(round(v * 255) for v in DOT) + (255,))
    os.makedirs(STORE, exist_ok=True)
    base.convert('RGB').save(os.path.join(STORE, 'feature-graphic-1024x500.png'))
    print('wrote design/store/feature-graphic-1024x500.png')


if __name__ == '__main__':
    main()
