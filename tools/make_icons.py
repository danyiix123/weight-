"""Build the app icons (web + Android) from img/src/app-icon.png.

The source is a flat two-colour image (black artwork on a yellow ground). It is upscaled, thresholded to a crisp
mask, recoloured and downsampled, so the larger icons stay sharp.
  python tools/make_icons.py
"""
import os
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = Image.open(os.path.join(ROOT, "img", "src", "app-icon.png")).convert("RGB")
BG = src.getpixel((3, 3))          # ground colour from the corner
FG = (0, 0, 0)

# crisp artwork mask at 2048 px
BIG = 2048
g = src.convert("L").resize((BIG, BIG), Image.BICUBIC).filter(ImageFilter.GaussianBlur(3))
mask = g.point(lambda v: 255 if v < 110 else 0)


def render(size, scale=1.0):
    """icon of `size` px; scale < 1 shrinks the artwork toward the centre (maskable safe zone)."""
    canvas = Image.new("RGB", (BIG, BIG), BG)
    m = mask
    if scale != 1.0:
        s = int(BIG * scale)
        m = Image.new("L", (BIG, BIG), 0)
        m.paste(mask.resize((s, s), Image.LANCZOS), ((BIG - s) // 2, (BIG - s) // 2))
    canvas.paste(Image.new("RGB", (BIG, BIG), FG), (0, 0), m)
    return canvas.resize((size, size), Image.LANCZOS)


pages = os.path.join(ROOT, "pages")
for name, size, scale in [("icon-180.png", 180, 1.0), ("icon-192.png", 192, 1.0), ("icon-512.png", 512, 1.0), ("icon-maskable-512.png", 512, 0.78)]:
    render(size, scale).save(os.path.join(pages, name), optimize=True)
for d, size in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
    render(size).save(os.path.join(ROOT, "android", "res", "mipmap-" + d, "ic_launcher.png"), optimize=True)
print("icons written; ground colour", BG)
