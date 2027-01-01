"""Draws public/img/social-card.png, the picture LinkedIn, X and chats show when the site's link is shared (1200 x 630).

Only text and the site's own colours and fonts (public/fonts, OFL): no sprites or other Pokemon art.
Run from the repo root with Pillow installed: python3 scripts/social-card.py
"""
from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG, DOT, FRAME = (0x11, 0x15, 0x0E), (0x1D, 0x25, 0x18), (0x2C, 0x38, 0x24)
ACCENT, MINT, TEXT, MUTED = (0x8F, 0xD1, 0x5A), (0x4F, 0xE0, 0xA0), (0xE6, 0xED, 0xD8), (0xA3, 0xB0, 0x98)
INTER = "public/fonts/inter/inter-latin-{}-normal.woff2"
MONO = "public/fonts/jetbrains-mono/jetbrains-mono-latin-400-normal.woff2"

im = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(im)
for x in range(24, W, 48):
    for y in range(24, H, 48):
        d.rectangle([x, y, x + 3, y + 3], fill=DOT)
d.rectangle([40, 40, W - 41, H - 41], outline=FRAME, width=3)
d.rectangle([40, 40, 52, H - 41], fill=ACCENT)
d.text((100, 150), "MetaLens VGC", font=ImageFont.truetype(INTER.format(700), 96), fill=TEXT)
d.text((100, 285), "A metagame dashboard for", font=ImageFont.truetype(INTER.format(500), 40), fill=TEXT)
d.text((100, 338), "Pok\u00e9mon Champions VGC", font=ImageFont.truetype(INTER.format(500), 40), fill=ACCENT)
d.text((100, 420), "Usage, teammates, speed tiers, a team scanner.", font=ImageFont.truetype(INTER.format(400), 30), fill=MUTED)
d.text((100, 520), "metalensvgc.pages.dev", font=ImageFont.truetype(MONO, 30), fill=MINT)
im.save("public/img/social-card.png", optimize=True)
