#!/usr/bin/env python3
"""Build the README slideshow GIF for gnome-shell-extension-vscodium-tray.

Frames: PNG captures + a rendered banner frame introducing the extension.
Each frame gets a caption band, a frame counter (1/2, 2/2, ...) and a
progress bar so the reader sees it is an auto-advancing slideshow.
"""
from PIL import Image, ImageDraw, ImageFont
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = [
    (os.path.join(HERE, 'preferences.png'),
     'Preferences', 'Icon size and color, tray menu entry, minimize button action, click action'),
    (os.path.join(HERE, 'tray-menu.png'),
     'Tray menu', 'Window list, VSCodium Tabs submenu, New window, Settings, Minimize/Restore from tray, Close VSCodium'),
]
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'slideshow.gif')

W = 1000           # canvas width
PAD = 28           # outer padding
TOP = 56           # header band (title + counter)
CAP = 58           # caption band
BAR = 6            # progress bar
RADIUS = 18

BG = (24, 26, 32)
CARD = (38, 41, 50)
BORDER = (58, 62, 74)
ACCENT = (98, 160, 234)
TEXT = (236, 238, 243)
SUBTEXT = (160, 166, 178)

FONT = '/usr/share/fonts/google-noto-vf/NotoSans[wght].ttf'
TITLE = 'VSCodium Tray  ·  GNOME Shell extension'


def font(size, weight=None):
    f = ImageFont.truetype(FONT, size)
    try:
        if weight is not None:
            f.set_variation_by_axes([weight])
    except Exception:
        pass
    return f


def rounded_card(img, radius):
    mask = Image.new('L', img.size, 0)
    d = ImageDraw.Draw(mask)
    d.rounded_rectangle((0, 0, img.size[0] - 1, img.size[1] - 1), radius, fill=255)
    out = Image.new('RGBA', img.size, (0, 0, 0, 0))
    out.paste(img.convert('RGBA'), (0, 0), mask)
    return out


def load_frame(path, max_w, max_h):
    im = Image.open(path).convert('RGBA')
    w, h = im.size
    scale = min(max_w / w, max_h / h, 1.0)
    if scale < 1.0:
        im = im.resize((max(1, round(w * scale)), max(1, round(h * scale))), Image.LANCZOS)
    return im


def render_capture(path, title, subtitle, idx, count):
    const_h = 560  # fixed height of the screenshot area
    max_w, max_h = W - 2 * PAD - 8, const_h
    shot = load_frame(path, max_w, max_h)
    sw, sh = shot.size

    card_w = sw + 8
    card_h = sh + 8
    canvas_h = TOP + const_h + CAP + BAR + PAD
    canvas = Image.new('RGBA', (W, canvas_h), BG + (255,))
    d = ImageDraw.Draw(canvas)

    # header: title + counter
    f_title = font(22, 700)
    f_small = font(15, 500)
    d.text((PAD, 16), TITLE, font=f_title, fill=TEXT)
    counter = f'{idx + 1}/{count}'
    tw = d.textlength(counter, font=f_small)
    d.text((W - PAD - tw, 21), counter, font=f_small, fill=SUBTEXT)

    # card centred in the screenshot area
    cx = (W - card_w) // 2
    cy = TOP + (const_h - card_h) // 2
    d.rounded_rectangle((cx - 1, cy - 1, cx + card_w + 1, cy + card_h + 1), RADIUS + 2, fill=BORDER)
    card = rounded_card(shot, RADIUS - 3)
    canvas.alpha_composite(card, (cx + 4, cy + 4))

    # caption band
    by = TOP + const_h
    d.rectangle((0, by, W, by + CAP), fill=CARD)
    d.line((0, by, W, by), fill=BORDER, width=1)
    f_cap = font(21, 700)
    f_sub = font(16, 450)
    d.text((PAD, by + 8), title, font=f_cap, fill=TEXT)
    d.text((PAD, by + 34), subtitle, font=f_sub, fill=SUBTEXT)

    # progress bar
    py = canvas_h - BAR - PAD // 2 - 2
    d.rounded_rectangle((PAD, py, W - PAD, py + BAR), 3, fill=(52, 56, 68))
    seg_gap = 6
    seg_w = (W - 2 * PAD - seg_gap * (count - 1)) / count
    for i in range(count):
        x0 = PAD + i * (seg_w + seg_gap)
        col = ACCENT if i == idx else ((90, 96, 112) if i > idx else (70, 110, 170))
        d.rounded_rectangle((x0, py, x0 + seg_w, py + BAR), 3, fill=col)
    return canvas.convert('RGB')


def render_intro(count):
    canvas_h = TOP + 560 + CAP + BAR + PAD
    canvas = Image.new('RGBA', (W, canvas_h), BG + (255,))
    d = ImageDraw.Draw(canvas)
    f_title = font(22, 700)
    f_small = font(15, 500)
    d.text((PAD, 16), TITLE, font=f_title, fill=TEXT)
    counter = f'0/{count}'
    tw = d.textlength(counter, font=f_small)
    d.text((W - PAD - tw, 21), counter, font=f_small, fill=SUBTEXT)

    # content card: tagline + thumbnails
    x0, y0 = PAD, TOP + 10
    x1, y1 = W - PAD, TOP + 550
    d.rounded_rectangle((x0, y0, x1, y1), RADIUS, fill=CARD, outline=BORDER, width=1)

    f_big = font(40, 800)
    f_tag = font(20, 500)
    f_hint = font(16, 450)
    t1 = 'VSCodium Tray'
    t2 = 'Tray icon for VSCodium in the GNOME Shell top bar: window list, editor tabs, minimize to tray.'
    w1 = d.textlength(t1, font=f_big)
    d.text(((W - w1) / 2, y0 + 26), t1, font=f_big, fill=TEXT)
    w2 = d.textlength(t2, font=f_tag)
    d.text(((W - w2) / 2, y0 + 82), t2, font=f_tag, fill=SUBTEXT)

    # captioned thumbnails
    thumbs = []
    box = 300
    for path, title, _ in SRC:
        im = load_frame(path, box, box)
        card = Image.new('RGBA', (box, box), (0, 0, 0, 0))
        card.alpha_composite(im, ((box - im.size[0]) // 2, (box - im.size[1]) // 2))
        thumbs.append((card, title))
    gap = 60
    total = box * len(thumbs) + gap * (len(thumbs) - 1)
    tx = (W - total) // 2
    ty = y0 + 140
    f_thumb = font(17, 600)
    for i, (card, title) in enumerate(thumbs):
        px = tx + i * (box + gap)
        d.rounded_rectangle((px - 2, ty - 2, px + box + 2, ty + box + 2), 14, fill=BORDER)
        d.rounded_rectangle((px, ty, px + box, ty + box), 12, fill=(29, 31, 38))
        canvas.alpha_composite(rounded_card(card, 10), (px, ty))
        tw = d.textlength(title, font=f_thumb)
        d.text((px + (box - tw) / 2, ty + box + 10), title, font=f_thumb, fill=TEXT)

    hint = 'Auto-advancing slideshow — click the image to view the full-size captures'
    wh = d.textlength(hint, font=f_hint)
    d.text(((W - wh) / 2, y1 - 38), hint, font=f_hint, fill=ACCENT)

    by = TOP + 560
    d.rectangle((0, by, W, by + CAP), fill=CARD)
    d.line((0, by, W, by), fill=BORDER, width=1)
    f_cap = font(21, 700)
    f_sub = font(16, 450)
    d.text((PAD, by + 8), 'Overview', font=f_cap, fill=TEXT)
    d.text((PAD, by + 34), 'Two captures: preferences, tray menu', font=f_sub, fill=SUBTEXT)

    py = canvas_h - BAR - PAD // 2 - 2
    d.rounded_rectangle((PAD, py, W - PAD, py + BAR), 3, fill=(52, 56, 68))
    return canvas.convert('RGB')


def main():
    total = len(SRC) + 1
    frames = [render_intro(len(SRC))]
    for i, (path, title, sub) in enumerate(SRC):
        frames.append(render_capture(path, title, sub, i, len(SRC)))

    durations = [2200] + [3200] * len(SRC)
    out = [f.quantize(colors=255, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
           for f in frames]
    out[0].save(OUT, save_all=True, append_images=out[1:], duration=durations, loop=0,
                optimize=False, disposal=2)
    print('wrote', OUT, 'frames', len(out), 'size', Image.open(OUT).size)


if __name__ == '__main__':
    main()
