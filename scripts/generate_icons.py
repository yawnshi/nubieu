"""Generate crisp supersampled PNG icons for Nubieu Chrome Extension.

Uses pure geometric Pillow drawing (no system font dependencies) at 4x scale
and downsamples with LANCZOS for clean anti-aliased edges at 16/32/48/128px.
"""

from pathlib import Path
from PIL import Image, ImageDraw

SIZES = (16, 32, 48, 128)
SUPERSAMPLE = 4

ROOT_DIR = Path(__file__).resolve().parent.parent
ICONS_DIR = ROOT_DIR / "icons"


def lerp_channel(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def create_gradient_bg(px: int) -> Image.Image:
    """Create a diagonal deep indigo-to-violet RGBA gradient image."""
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    pixels = img.load()
    # #1e1b4b -> #4338ca -> #4f46e5
    c0 = (30, 27, 75)
    c1 = (79, 70, 229)
    denom = max(1, (px - 1) * 2)
    for y in range(px):
        for x in range(px):
            t = (x + y) / denom
            r = lerp_channel(c0[0], c1[0], t)
            g = lerp_channel(c0[1], c1[1], t)
            b = lerp_channel(c0[2], c1[2], t)
            pixels[x, y] = (r, g, b, 255)
    return img


def draw_rounded_line(
    draw: ImageDraw.ImageDraw,
    p1: tuple[float, float],
    p2: tuple[float, float],
    width: int,
    color: tuple[int, int, int, int],
) -> None:
    """Draw a thick line segment with circular endcaps."""
    draw.line([p1, p2], fill=color, width=width)
    r = width / 2.0
    for cx, cy in (p1, p2):
        draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=color)


def render_icon(size: int) -> Image.Image:
    px = size * SUPERSAMPLE
    margin = max(1, int(round(px * 0.04)))
    radius = int(round(px * 0.24))

    # Base rounded squircle mask
    mask = Image.new("L", (px, px), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.rounded_rectangle(
        [margin, margin, px - margin - 1, px - margin - 1],
        radius=radius,
        fill=255,
    )

    bg = create_gradient_bg(px)
    canvas = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    canvas.paste(bg, (0, 0), mask)

    draw = ImageDraw.Draw(canvas)

    # Subtle inner border highlight
    border_width = max(2, int(round(px * 0.025)))
    draw.rounded_rectangle(
        [
            margin + border_width // 2,
            margin + border_width // 2,
            px - margin - 1 - border_width // 2,
            px - margin - 1 - border_width // 2,
        ],
        radius=max(1, radius - border_width // 2),
        outline=(199, 210, 254, 70),
        width=border_width,
    )

    # Stroke width scales cleanly so 16px stays crisp and bold
    stroke = max(4, int(round(px * (0.105 if size <= 16 else 0.085))))

    white = (248, 250, 252, 255)
    cyan = (56, 189, 248, 255)

    # Opposing bidirectional switch arrows forming a stylized "N" flow:
    # Top arrow: left -> right (white)
    y_top = px * 0.35
    x_left = px * 0.24
    x_right = px * 0.76
    head = px * 0.14

    draw_rounded_line(draw, (x_left, y_top), (x_right, y_top), stroke, white)
    draw_rounded_line(draw, (x_right - head, y_top - head), (x_right, y_top), stroke, white)
    draw_rounded_line(draw, (x_right - head, y_top + head), (x_right, y_top), stroke, white)

    # Bottom arrow: right -> left (electric cyan)
    y_bot = px * 0.65
    draw_rounded_line(draw, (x_right, y_bot), (x_left, y_bot), stroke, cyan)
    draw_rounded_line(draw, (x_left + head, y_bot - head), (x_left, y_bot), stroke, cyan)
    draw_rounded_line(draw, (x_left + head, y_bot + head), (x_left, y_bot), stroke, cyan)

    # Subtle diagonal connector echoing the letter "N"
    if size >= 32:
        diag_stroke = max(2, int(round(stroke * 0.55)))
        draw_rounded_line(
            draw,
            (px * 0.36, y_top + px * 0.03),
            (px * 0.64, y_bot - px * 0.03),
            diag_stroke,
            (165, 243, 252, 130),
        )

    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        out_path = ICONS_DIR / f"icon-{size}.png"
        img = render_icon(size)
        img.save(out_path, format="PNG", optimize=True)
        print(f"Generated {out_path.name} ({img.width}x{img.height})")


if __name__ == "__main__":
    main()
