#!/usr/bin/env python3
"""Generate the 128x128 ContextPack extension icon (4x supersampled)."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
ASSETS.mkdir(parents=True, exist_ok=True)
FONTS = Path("/workspace/.fonts")

EXTRA = str(FONTS / "Pretendard-ExtraBold.ttf")
BOLD = str(FONTS / "Pretendard-Bold.ttf")
SEMI = str(FONTS / "Pretendard-SemiBold.ttf")


def font(path, size):
    return ImageFont.truetype(path, size)


def make_icon(size=128, scale=4):
    S = size * scale
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))

    # Rounded square background with vertical gradient
    bg = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S), (15, 23, 42, 255))
    px = grad.load()
    top = (15, 23, 42)
    bottom = (49, 46, 129)
    for y in range(S):
        t = y / max(1, S - 1)
        r = int(top[0] + (bottom[0] - top[0]) * t)
        g = int(top[1] + (bottom[1] - top[1]) * t)
        b = int(top[2] + (bottom[2] - top[2]) * t)
        for x in range(S):
            px[x, y] = (r, g, b, 255)

    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    radius = int(S * 0.22)
    md.rounded_rectangle((0, 0, S - 1, S - 1), radius=radius, fill=255)
    bg.paste(grad, (0, 0), mask)

    # Glows
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((S * 0.52, -S * 0.2, S * 1.3, S * 0.55), fill=(139, 92, 246, 130))
    gd.ellipse((-S * 0.25, S * 0.55, S * 0.5, S * 1.3), fill=(56, 189, 248, 95))
    glow = glow.filter(ImageFilter.GaussianBlur(S * 0.08))
    bg.alpha_composite(Image.composite(glow, Image.new("RGBA", (S, S), (0, 0, 0, 0)), mask))

    draw = ImageDraw.Draw(bg)

    # Stack of 3 "file cards" — the bundle
    card_w, card_h = int(S * 0.46), int(S * 0.54)
    base_x, base_y = int(S * 0.30), int(S * 0.22)
    # back cards (offset)
    for i, alpha in [(2, 90), (1, 150)]:
        ox, oy = int(S * 0.055 * i), int(S * 0.05 * i)
        layer = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        ld.rounded_rectangle(
            (base_x + ox, base_y - oy - int(S * 0.02 * i), base_x + ox + card_w, base_y - oy - int(S * 0.02 * i) + card_h),
            radius=int(S * 0.07),
            fill=(99, 102, 241, alpha),
            outline=(165, 180, 252, 150),
            width=max(2, S // 90),
        )
        bg.alpha_composite(layer)
    draw = ImageDraw.Draw(bg)

    # Front card
    fx, fy = base_x, base_y + int(S * 0.05)
    draw.rounded_rectangle((fx, fy, fx + card_w, fy + card_h), radius=int(S * 0.07), fill=(248, 250, 252, 255), outline=(203, 213, 225, 255), width=max(2, S // 120))
    # Folded corner
    fold = int(S * 0.11)
    draw.polygon([(fx + card_w - fold, fy), (fx + card_w, fy + fold), (fx + card_w - fold, fy + fold)], fill=(203, 213, 225, 255))

    # Code lines on the front card
    line_x = fx + int(S * 0.07)
    widths = [0.24, 0.30, 0.18, 0.27]
    colors = [(139, 92, 246, 255), (56, 189, 248, 255), (71, 85, 105, 255), (71, 85, 105, 255)]
    for i, (wf, col) in enumerate(zip(widths, colors)):
        yy = fy + int(S * 0.19) + i * int(S * 0.086)
        draw.rounded_rectangle((line_x, yy, line_x + int(S * wf), yy + max(4, int(S * 0.032))), radius=3, fill=col)

    # Token chip "≈1.2k"
    chip_text = "~1.2k"
    chip_font = font(EXTRA, int(S * 0.115))
    tw = draw.textlength(chip_text, font=chip_font)
    cw, ch = tw + S * 0.10, S * 0.17
    cx0, cy0 = S - cw - S * 0.07, S - ch - S * 0.07
    draw.rounded_rectangle((cx0, cy0, cx0 + cw, cy0 + ch), radius=ch / 2, fill=(16, 185, 129, 255))
    draw.text((cx0 + S * 0.05, cy0 + S * 0.022), chip_text, font=chip_font, fill=(6, 40, 28, 255))

    out = img  # placeholder to keep reference
    icon = bg.resize((size, size), Image.LANCZOS)
    path = ASSETS / "icon.png"
    icon.save(path, "PNG", optimize=True)
    print("wrote", path, path.stat().st_size, "bytes")
    return icon


if __name__ == "__main__":
    make_icon()
