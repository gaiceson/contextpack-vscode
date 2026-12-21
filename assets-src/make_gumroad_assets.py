#!/usr/bin/env python3
"""Generate ContextPack Pro Gumroad cover (1280x720), thumbnail (600x600) and quick-start PDF."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "store-assets"
OUT.mkdir(parents=True, exist_ok=True)
FONTS = Path("/workspace/.fonts")

EXTRA = str(FONTS / "Pretendard-ExtraBold.ttf")
BOLD = str(FONTS / "Pretendard-Bold.ttf")
SEMI = str(FONTS / "Pretendard-SemiBold.ttf")
MED = str(FONTS / "Pretendard-Medium.ttf")
REG = str(FONTS / "Pretendard-Regular.ttf")


def font(path, size):
    return ImageFont.truetype(path, size)


def vertical_gradient(w, h, top=(11, 18, 32), bottom=(30, 27, 75)):
    img = Image.new("RGB", (w, h), top)
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        r = int(top[0] + (bottom[0] - top[0]) * t)
        g = int(top[1] + (bottom[1] - top[1]) * t)
        b = int(top[2] + (bottom[2] - top[2]) * t)
        for x in range(w):
            px[x, y] = (r, g, b)
    return img


def glow(base, center, radius, color=(124, 92, 255), alpha=110):
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = center
    d.ellipse((cx - radius, cy - radius, cx + radius, cy + radius), fill=(*color, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(radius // 2))
    base.alpha_composite(layer)


def draw_bundle_glyph(draw, x, y, size):
    """Stack of code cards = the context bundle, with a token chip."""
    card_w, card_h = size * 0.78, size * 0.94
    for i, alpha in [(2, 80), (1, 140)]:
        ox, oy = size * 0.09 * i, size * 0.08 * i
        draw.rounded_rectangle(
            (x + ox, y - oy, x + ox + card_w, y - oy + card_h),
            radius=int(size * 0.11),
            fill=(99, 102, 241, alpha),
            outline=(165, 180, 252, 160),
            width=max(4, int(size * 0.018)),
        )
    fx, fy = x, y + size * 0.10
    draw.rounded_rectangle((fx, fy, fx + card_w, fy + card_h), radius=int(size * 0.11), fill=(248, 250, 252, 255))
    fold = int(size * 0.18)
    draw.polygon(
        [(fx + card_w - fold, fy), (fx + card_w, fy + fold), (fx + card_w - fold, fy + fold)],
        fill=(203, 213, 225, 255),
    )
    line_x = fx + size * 0.11
    widths = [0.40, 0.50, 0.30, 0.44]
    colors = [(139, 92, 246, 255), (56, 189, 248, 255), (71, 85, 105, 255), (71, 85, 105, 255)]
    for i, (wf, col) in enumerate(zip(widths, colors)):
        yy = fy + size * (0.32 + 0.15 * i)
        draw.rounded_rectangle((line_x, yy, line_x + size * wf, yy + max(6, int(size * 0.055))), radius=4, fill=col)
    # token chip
    chip_text = "~1.2k"
    cf = font(EXTRA, int(size * 0.2))
    tw = draw.textlength(chip_text, font=cf)
    cw, ch = tw + size * 0.18, size * 0.3
    cx0, cy0 = x + card_w - cw * 0.82, fy + card_h - ch * 0.55
    draw.rounded_rectangle((cx0, cy0, cx0 + cw, cy0 + ch), radius=ch / 2, fill=(16, 185, 129, 255))
    draw.text((cx0 + size * 0.09, cy0 + size * 0.04), chip_text, font=cf, fill=(6, 40, 28, 255))


def make_cover():
    W, H = 1280, 720
    base = vertical_gradient(W, H).convert("RGBA")
    glow(base, (1100, 80), 360, (139, 92, 246), 110)
    glow(base, (120, 660), 320, (56, 189, 248), 70)
    glow(base, (980, 600), 220, (16, 185, 129), 45)

    dots = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dots)
    for gx in range(40, W, 40):
        for gy in range(40, H, 40):
            dd.ellipse((gx - 1, gy - 1, gx + 1, gy + 1), fill=(148, 163, 184, 35))
    base.alpha_composite(dots)

    draw = ImageDraw.Draw(base)
    draw.rounded_rectangle((76, 112, 402, 606), radius=36, fill=(15, 23, 42, 150), outline=(148, 163, 184, 70), width=2)
    draw_bundle_glyph(draw, 146, 150, 200)

    draw.text((466, 92), "V S   C O D E   /   C U R S O R   /   W I N D S U R F", font=font(SEMI, 22), fill=(147, 197, 253, 255))
    draw.text((466, 136), "ContextPack Pro", font=font(EXTRA, 92), fill=(255, 255, 255, 255))
    draw.text((470, 258), "AI Code Context &", font=font(BOLD, 52), fill=(226, 232, 240, 255))
    draw.text((470, 320), "Token Bundler", font=font(BOLD, 52), fill=(226, 232, 240, 255))

    draw.text((470, 402), "Right-click → copy files as AI-ready context:", font=font(REG, 26), fill=(203, 213, 225, 255))
    draw.text((470, 438), "file tree + code blocks + Claude/GPT token count.", font=font(REG, 26), fill=(203, 213, 225, 255))

    pills = ["Secret masking", "Claude XML / JSON", "Presets", "Prompt wrappers"]
    px = 470
    for text in pills:
        f = font(SEMI, 22)
        tw = draw.textlength(text, font=f)
        w = int(tw + 38)
        draw.rounded_rectangle((px, 502, px + w, 548), radius=23, fill=(99, 102, 241, 75), outline=(165, 180, 252, 160), width=2)
        draw.text((px + 19, 513), text, font=f, fill=(238, 242, 255, 255))
        px += w + 12
        if px > 1200:
            break

    badge = "$19 one-time lifetime license"
    f = font(BOLD, 24)
    tw = draw.textlength(badge, font=f)
    bx = W - tw - 78
    draw.rounded_rectangle((bx - 20, 628, W - 48, 680), radius=26, fill=(16, 185, 129, 220))
    draw.text((bx, 640), badge, font=f, fill=(6, 40, 28, 255))

    out = OUT / "contextpack-pro-cover-1280x720.png"
    base.convert("RGB").save(out, "PNG", optimize=True)
    print("wrote", out)
    return base.convert("RGB")


def make_thumbnail():
    W = H = 600
    img = vertical_gradient(W, H, (11, 18, 32), (49, 46, 129)).convert("RGBA")
    glow(img, (480, 80), 260, (139, 92, 246), 120)
    glow(img, (100, 540), 240, (56, 189, 248), 75)
    draw = ImageDraw.Draw(img)
    draw_bundle_glyph(draw, 190, 86, 248)
    title = "ContextPack Pro"
    f = font(EXTRA, 58)
    tw = draw.textlength(title, font=f)
    draw.text(((W - tw) / 2, 432), title, font=f, fill=(255, 255, 255, 255))
    sub = "AI Code Context & Token Bundler"
    f2 = font(MED, 24)
    tw2 = draw.textlength(sub, font=f2)
    draw.text(((W - tw2) / 2, 512), sub, font=f2, fill=(203, 213, 225, 255))
    out = OUT / "contextpack-pro-thumbnail-600x600.png"
    img.convert("RGB").save(out, "PNG", optimize=True)
    print("wrote", out)


def make_quickstart_pdf():
    out = OUT / "ContextPack-Pro-Quickstart.pdf"
    doc = SimpleDocTemplate(
        str(out),
        pagesize=A4,
        leftMargin=20 * mm,
        rightMargin=20 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title="ContextPack Pro — Quick Start & License Activation",
        author="Ohtoson",
    )
    styles = getSampleStyleSheet()
    title = ParagraphStyle("TitleX", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=24, leading=28, textColor=HexColor("#111827"), spaceAfter=4)
    sub = ParagraphStyle("SubX", parent=styles["Normal"], fontName="Helvetica", fontSize=11, leading=15, textColor=HexColor("#4b5563"), spaceAfter=14)
    h2 = ParagraphStyle("H2X", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=14, leading=18, textColor=HexColor("#4338ca"), spaceBefore=12, spaceAfter=6)
    body = ParagraphStyle("BodyX", parent=styles["Normal"], fontName="Helvetica", fontSize=10.5, leading=15, textColor=HexColor("#111827"), spaceAfter=6)
    small = ParagraphStyle("SmallX", parent=styles["Normal"], fontName="Helvetica", fontSize=9, leading=12.5, textColor=HexColor("#6b7280"))
    mono = ParagraphStyle("MonoX", parent=styles["Code"], fontName="Courier", fontSize=9, leading=12.5, textColor=HexColor("#111827"), leftIndent=8, spaceAfter=4)

    story = []
    story.append(Paragraph("ContextPack Pro", title))
    story.append(Paragraph("AI Code Context &amp; Token Bundler for VS Code, Cursor and Windsurf — Quick Start &amp; License Activation", sub))

    story.append(Paragraph("1. Install the extension", h2))
    story.append(Paragraph(
        "In VS Code (or Cursor / Windsurf) open <b>Extensions</b>, search for <b>ContextPack</b> and click <b>Install</b> — or download "
        "<b>contextpack-1.0.0.vsix</b> from the GitHub releases (github.com/gaiceson/contextpack-vscode/releases) and use "
        "<b>Extensions → … → Install from VSIX…</b> (CLI: <font face='Courier'>code --install-extension contextpack-1.0.0.vsix</font>).", body))

    story.append(Paragraph("2. Copy your first context bundle", h2))
    story.append(Paragraph(
        "In the Explorer right-click a file or folder and choose <b>Copy Context</b>. From the Command Palette "
        "(<font face='Courier'>Ctrl/Cmd + Shift + P</font>) you can also run <b>ContextPack: Copy Active File Context</b>, "
        "<b>ContextPack: Copy Workspace Context</b> and <b>ContextPack: Open Menu</b>.", body))
    story.append(Paragraph(
        "The bundle on your clipboard contains an ASCII file tree, language-tagged fenced code blocks and an estimated token count "
        "for Claude and GPT. Paste it into Claude, ChatGPT, Gemini, Cursor, Windsurf or any coding assistant.", body))

    story.append(Paragraph("3. Activate ContextPack Pro", h2))
    story.append(Paragraph(
        "Your Gumroad receipt includes a unique license key (format <font face='Courier'>XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX</font>). "
        "In VS Code open the Command Palette and run <b>ContextPack: Activate Pro License…</b>, paste the key and press Enter. "
        "The status bar switches to <b>ContextPack Pro</b> and every Pro feature unlocks immediately.", body))
    story.append(Paragraph(
        "ContextPack verifies the key with Gumroad's License API (api.gumroad.com) at most once every 24 hours using "
        "<font face='Courier'>increment_uses_count=false</font>. A verified license is cached for <b>7 days offline</b>: if Gumroad "
        "cannot be reached, Pro stays active during that grace period. Refunded, disputed or charged-back purchases lock immediately.", body))

    story.append(Paragraph("What your Pro license unlocks", h2))
    features = [
        ["Feature", "What it does"],
        ["Unlimited files", "Bundle as many files and workspaces as you want (Free is limited to 15 files per copy)"],
        ["Secret masking", "API keys, OpenAI/Anthropic/GitHub/AWS/Stripe/Slack tokens, private keys, JWTs, URL credentials and every .env value become [REDACTED] before copying"],
        ["Claude XML output", "Emits <context_pack> with <file path=\"...\" language=\"...\"> blocks for Claude & XML-friendly prompts"],
        ["JSON output", "Structured bundle with per-file token counts and stats for scripts and pipelines"],
        ["Preset profiles", "Save format + prompt wrapper + masking + filters under a name and apply it in one click"],
        ["Prompt wrappers", "Prepend Code Review, Bug Hunt or Refactor instructions to the bundle"],
    ]
    table = Table(
        [[Paragraph(f"<b>{a}</b>" if i == 0 else a, body), Paragraph(f"<b>{b}</b>" if i == 0 else b, body)] for i, (a, b) in enumerate(features)],
        colWidths=[42 * mm, 126 * mm],
    )
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), HexColor("#eef2ff")),
        ("TEXTCOLOR", (0, 0), (-1, 0), HexColor("#312e81")),
        ("GRID", (0, 0), (-1, -1), 0.4, HexColor("#d1d5db")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    story.append(table)
    story.append(Spacer(1, 8))

    story.append(Paragraph("Quick command reference", h2))
    for cmd, desc in [
        ("ContextPack: Copy Context", "Bundle the selected file(s) / folder from the Explorer"),
        ("ContextPack: Copy Active File Context", "Bundle the file open in the editor"),
        ("ContextPack: Copy Workspace Context", "Bundle the whole workspace"),
        ("ContextPack: Open Menu", "All commands in one Quick Pick"),
        ("ContextPack: Select Output Format (Pro)", "Markdown / Claude XML / JSON"),
        ("ContextPack: Select Prompt Wrapper (Pro)", "None / Code Review / Bug Hunt / Refactor"),
        ("ContextPack: Save / Apply / Delete Preset (Pro)", "Manage saved preset profiles"),
        ("ContextPack: Activate Pro License… / Verify License Now", "Activate or re-verify your Gumroad key"),
    ]:
        story.append(Paragraph(f"<font face='Helvetica-Bold'>{cmd}</font> — {desc}", body))

    story.append(Paragraph("Troubleshooting", h2))
    story.append(Paragraph(
        "<b>\"That license key was not recognized\"</b> — copy the full key from your Gumroad receipt and check for extra spaces. "
        "Keys look like <font face='Courier'>XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX</font>.", body))
    story.append(Paragraph(
        "<b>Offline for more than 7 days</b> — connect to the internet and run <b>ContextPack: Verify License Now</b> to refresh the cache.", body))
    story.append(Paragraph(
        "<b>Why weren't my secrets masked?</b> — masking is a Pro feature. On the Free tier ContextPack shows a warning when it spots "
        "a potential secret, but it never edits the copied text. On Pro, make sure the <font face='Courier'>contextpack.maskSecrets</font> "
        "setting is on (default: on).", body))
    story.append(Paragraph(
        "<b>Why does a large file not appear?</b> — files over <font face='Courier'>contextpack.maxFileSizeKB</font> (default 256 KB) "
        "are skipped. Raise the setting if you need them.", body))

    story.append(Spacer(1, 10))
    story.append(Paragraph(
        "ContextPack is MIT-licensed open source; Pro is a one-time $19 lifetime license that unlocks the Pro features above. "
        "No telemetry. The only network call is Gumroad license verification. "
        "Product page: gaiceson.gumroad.com/l/contextpack-pro · Repository: github.com/gaiceson/contextpack-vscode", small))

    doc.build(story)
    print("wrote", out)


if __name__ == "__main__":
    make_cover()
    make_thumbnail()
    make_quickstart_pdf()
