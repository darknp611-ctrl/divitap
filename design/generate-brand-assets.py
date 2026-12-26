"""Builds the Play Store graphics from the app icon, so the store always shows the same mark as the app.

Run from the repo root: python design/generate-brand-assets.py   (needs: pip install pillow, and npm install for the font)
The app's own icons in apps/mobile/assets are the source and are never written.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / 'design' / 'store'
FONT = ROOT / 'node_modules/@expo-google-fonts/plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf'

icon = Image.open(ROOT / 'apps/mobile/assets/icon.png').convert('RGB')
icon.save(STORE / 'icon-1024.png')
icon.resize((512, 512), Image.LANCZOS).save(STORE / 'icon-512.png')

banner = Image.new('RGB', (1024, 500), icon.getpixel((3, 3)))
banner.paste(icon.crop((150, 230, 874, 794)).resize((462, 360), Image.LANCZOS), (40, 70))
draw = ImageDraw.Draw(banner)
draw.text((530, 170), 'DiviTap', font=ImageFont.truetype(str(FONT), 112), fill='#06323A')
draw.text((536, 310), 'Split bills as you pay', font=ImageFont.truetype(str(FONT), 36), fill='#06323A')
banner.save(STORE / 'feature-graphic-1024x500.png')
