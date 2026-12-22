"""Build the logo and app icons from assets/the-nomad-republic.png.

Run from the project folder:  python tools/make-assets.py

- icons/logo-full.png     full logo with the wordmark, transparent background
- icons/logo-emblem.png   emblem only (header badge), transparent background
- icons/icon-*.png        app icons: emblem on a sunrise / ridge background that matches the app theme
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'assets', 'the-nomad-republic.png')
OUT = os.path.join(ROOT, 'icons')

logo = Image.open(SRC).convert('RGB')
W, H = logo.size

# Emblem = everything above the wordmark. Rows are measured on the 1024x1536 source; scale if different.
k = W / 1024.0
emblem = logo.crop((int(55 * k), 0, int(970 * k), int(1044 * k)))
# trim the empty top margin
a = np.asarray(emblem).astype(int)
ys = np.where((a.min(axis=2) < 225).any(axis=1))[0]
emblem = emblem.crop((0, max(0, ys.min() - 4), emblem.width, emblem.height))


def to_width(im, w):
    if im.mode != 'RGBA':
        return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
    # resize with premultiplied alpha so no white halo appears around the edges
    arr = np.asarray(im).astype(float)
    pre = arr.copy()
    pre[..., :3] *= arr[..., 3:4] / 255.0
    h = round(im.height * w / im.width)
    chans = [np.asarray(Image.fromarray(pre[..., i].astype('float32'), 'F').resize((w, h), Image.LANCZOS)) for i in range(4)]
    out = np.stack(chans, axis=-1)
    al = np.clip(out[..., 3:4], 0, 255)
    rgb = np.where(al > 0.5, out[..., :3] * 255.0 / np.maximum(al, 1), 0)
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), al]).astype('uint8'), 'RGBA')


def white_to_transparent(rgb_img):
    """Drop the white backdrop (and white letter counters) but keep the silver star opaque."""
    a = np.asarray(rgb_img).astype(float)
    h, w, _ = a.shape
    near = (a.min(axis=2) >= 244)
    mask = Image.fromarray(np.dstack([near * 255] * 3).astype('uint8'), 'RGB')
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if mask.getpixel(seed) == (255, 255, 255):
            ImageDraw.floodfill(mask, seed, (128, 0, 0))
    bg = np.asarray(mask)[..., 0] == 128              # white connected to the outside
    wordmark_y = int(1044 * w / 1024)
    bg[wordmark_y:] |= near[wordmark_y:]              # letter counters inside the wordmark
    band = np.asarray(Image.fromarray((bg * 255).astype('uint8'), 'L').filter(ImageFilter.MaxFilter(7))) > 0
    band &= ~bg                                       # anti-aliased edge pixels next to the backdrop
    alpha = np.full((h, w), 255.0)
    alpha[bg] = 0
    deficit = (255 - a).max(axis=2) / 255.0           # colour-to-alpha against white
    safe = np.where(deficit > 0.02, deficit, 1.0)
    rec = np.clip(255 - (255 - a) / safe[..., None], 0, 255)
    alpha[band] = np.where(deficit[band] > 0.04, deficit[band] * 255, 0)
    out = a.copy()
    out[band] = rec[band]
    return Image.fromarray(np.dstack([out, alpha]).astype('uint8'), 'RGBA')



fa = np.asarray(logo).astype(int)
fy = np.where((fa.min(axis=2) < 225).any(axis=1))[0]
fx = np.where((fa.min(axis=2) < 225).any(axis=0))[0]
logo_rgba = white_to_transparent(logo)
box = (max(0, fx.min() - 10), max(0, fy.min() - 10), min(W, fx.max() + 10), min(H, fy.max() + 10))
to_width(logo_rgba.crop(box), 720).save(os.path.join(OUT, 'logo-full.png'), optimize=True)
ebox = (int(55 * k), 0, int(970 * k), int(1044 * k))
em_rgba = logo_rgba.crop(ebox)
ea = np.asarray(em_rgba)[..., 3]
ety = np.where((ea > 10).any(axis=1))[0]
etx = np.where((ea > 10).any(axis=0))[0]
em_rgba = em_rgba.crop((max(0, etx.min() - 4), max(0, ety.min() - 4), min(em_rgba.width, etx.max() + 5), min(em_rgba.height, ety.max() + 5)))
to_width(em_rgba, 512).save(os.path.join(OUT, 'logo-emblem.png'), optimize=True)


def background(size):
    """Sunrise sky, soft sun glow, two tan ridges - the same look as the app header."""
    top, bottom = np.array([255, 243, 220]), np.array([255, 214, 160])
    t = np.linspace(0, 1, size)[:, None, None]
    sky = (top * (1 - t) + bottom * t) * np.ones((1, size, 1))
    img = Image.fromarray(sky.astype('uint8'), 'RGB')

    glow = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(glow)
    r = size * 0.42
    d.ellipse((size / 2 - r, size * 0.46 - r, size / 2 + r, size * 0.46 + r), fill=150)
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.12))
    img = Image.composite(Image.new('RGB', (size, size), (255, 190, 110)), img, glow)

    ov = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    s = size
    back = [(0, .80), (.16, .66), (.32, .76), (.52, .60), (.74, .75), (1, .64), (1, 1), (0, 1)]
    front = [(0, .92), (.24, .78), (.42, .88), (.66, .74), (1, .90), (1, 1), (0, 1)]
    d.polygon([(x * s, y * s) for x, y in back], fill=(222, 170, 110, 150))
    d.polygon([(x * s, y * s) for x, y in front], fill=(31, 107, 79, 70))
    return Image.alpha_composite(img.convert('RGBA'), ov).convert('RGB')


def make_icon(size, name, fill):
    bg = background(size)
    em = to_width(emblem, round(size * fill))
    x = (size - em.width) // 2
    y = round(size * 0.47 - em.height / 2)
    region = np.asarray(bg.crop((x, y, x + em.width, y + em.height))).astype(float)
    mult = region * np.asarray(em).astype(float) / 255.0     # white background of the logo drops out
    bg.paste(Image.fromarray(mult.astype('uint8'), 'RGB'), (x, y))
    bg.save(os.path.join(OUT, name), optimize=True)


def make_icon_from_art(art_path, size, name, scale=1.0, shift_y=0.0):
    """Build square PWA icon from custom icon artwork with seamless vertical dusk gradient padding."""
    src = Image.open(art_path).convert('RGB')
    arr = np.asarray(src).astype(float)
    top_col = arr[:8, :, :].mean(axis=(0, 1))
    bot_col = arr[-8:, :, :].mean(axis=(0, 1))
    t = np.linspace(0, 1, size)[:, None, None]
    bg = Image.fromarray(((top_col * (1 - t) + bot_col * t) * np.ones((1, size, 1))).clip(0, 255).astype('uint8'), 'RGB')
    w = round(size * scale)
    fg = src.resize((w, w), Image.LANCZOS)
    x = (size - w) // 2
    y = round((size - w) / 2 + size * shift_y)
    # Softly feather outer 4% edges when scaled down so transition into bg gradient is invisible
    if scale < 0.99 or abs(shift_y) > 0.001:
        mask = Image.new('L', (w, w), 255)
        draw = ImageDraw.Draw(mask)
        pad = max(2, round(w * 0.04))
        draw.rectangle((0, 0, w - 1, pad), fill=0)
        draw.rectangle((0, w - 1 - pad, w - 1, w - 1), fill=0)
        draw.rectangle((0, 0, pad, w - 1), fill=0)
        draw.rectangle((w - 1 - pad, 0, w - 1, w - 1), fill=0)
        mask = mask.filter(ImageFilter.GaussianBlur(max(2, round(w * 0.03))))
        bg.paste(fg, (x, y), mask)
    else:
        bg.paste(fg, (x, y))
    bg.save(os.path.join(OUT, name), optimize=True)


APP_ART = os.path.join(ROOT, 'assets', 'app-icon-source.png')
if os.path.exists(APP_ART):
    make_icon_from_art(APP_ART, 192, 'icon-192.png', scale=0.98, shift_y=-0.03)
    make_icon_from_art(APP_ART, 512, 'icon-512.png', scale=0.98, shift_y=-0.03)
    make_icon_from_art(APP_ART, 512, 'icon-maskable-512.png', scale=0.82, shift_y=-0.025)
    make_icon_from_art(APP_ART, 180, 'apple-touch-icon.png', scale=0.98, shift_y=-0.03)
else:
    make_icon(192, 'icon-192.png', 0.80)
    make_icon(512, 'icon-512.png', 0.80)
    make_icon(512, 'icon-maskable-512.png', 0.62)   # keeps the logo inside the maskable safe zone
    make_icon(180, 'apple-touch-icon.png', 0.80)
print('done')
