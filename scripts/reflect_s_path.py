"""
Bake horizontal mirror (old translate(k,0) scale(-1,1) on parent) into path `d`,
keeping rotate(deg cx cy) on the <path>.

For each control point p in path space: p' = R^{-1}( S( R(p) ) )
where R = rotate(deg about cx,cy), S(x,y) = (kx - x, y) for translate(k)*scale(-1,1).
"""
from __future__ import annotations

import math
import re
from pathlib import Path as PathLibPath

from svg.path import CubicBezier, Line, Move, Path, QuadraticBezier, parse_path


def svg_rotate(z: complex, cx: float, cy: float, deg: float) -> complex:
    """SVG rotate(deg cx cy) — W3C matrix x' = c*dx + s*dy, y' = -s*dx + c*dy."""
    r = math.radians(deg)
    c, s = math.cos(r), math.sin(r)
    x, y = z.real, z.imag
    dx, dy = x - cx, y - cy
    x2 = c * dx + s * dy
    y2 = -s * dx + c * dy
    return complex(x2 + cx, y2 + cy)


def chain(z: complex, cx: float, cy: float, deg: float, k: float) -> complex:
    z1 = svg_rotate(z, cx, cy, deg)
    z2 = complex(k - z1.real, z1.imag)
    return svg_rotate(z2, cx, cy, -deg)


def fmt(z: complex) -> str:
    return f"{z.real:.4g}".rstrip("0").rstrip(".") + "," + f"{z.imag:.4g}".rstrip("0").rstrip(".")


def transform_path(d: str, cx: float, cy: float, deg: float, k: float) -> str:
    p = parse_path(d)
    parts: list[str] = []
    for seg in p:
        if isinstance(seg, Move):
            z = chain(seg.end, cx, cy, deg, k)
            parts.append("M" + fmt(z))
        elif isinstance(seg, Line):
            z = chain(seg.end, cx, cy, deg, k)
            parts.append("L" + fmt(z))
        elif isinstance(seg, CubicBezier):
            c1 = chain(seg.control1, cx, cy, deg, k)
            c2 = chain(seg.control2, cx, cy, deg, k)
            z = chain(seg.end, cx, cy, deg, k)
            parts.append("C" + fmt(c1) + " " + fmt(c2) + " " + fmt(z))
        elif isinstance(seg, QuadraticBezier):
            c = chain(seg.control, cx, cy, deg, k)
            z = chain(seg.end, cx, cy, deg, k)
            parts.append("Q" + fmt(c) + " " + fmt(z))
        else:
            raise TypeError(f"Unsupported segment: {type(seg)}")
    return "".join(parts)


def replace_s_path_d(svg_text: str, new_d: str) -> str:
    """Replace the first <path ... d="..."> (the S stroke) in the file."""
    return re.sub(
        r'(<path\b[^>]*\bd=")([^"]+)(")',
        lambda m: m.group(1) + new_d + m.group(3),
        svg_text,
        count=1,
    )


def main() -> None:
    """Rewrite the S stroke `d` to bake in a former translate(k)scale(-1,1) parent.

    Do not run twice on the same files — that would mirror again. Restore SVGs from git first.
    """
    root = PathLibPath(__file__).resolve().parent.parent
    app_public = root / "legacy" / "app" / "public"

    # Icon: rotate(-6 22 16); old fix was translate(47) scale(-1,1) on parent
    icon_path = app_public / "formscript-icon.svg"
    icon_svg = icon_path.read_text(encoding="utf-8")
    m = re.search(r'<path\s+[^>]*\bd="([^"]+)"', icon_svg)
    if not m:
        raise SystemExit("No path in formscript-icon.svg")
    new_d = transform_path(m.group(1), 22, 16, -6, 47)
    icon_path.write_text(replace_s_path_d(icon_svg, new_d), encoding="utf-8")
    print("Updated", icon_path)

    # Mark: rotate(-5 24 18); old fix was translate(48) scale(-1,1)
    mark_path = app_public / "formscript-mark.svg"
    mark_svg = mark_path.read_text(encoding="utf-8")
    m2 = re.search(r'<path\s+[^>]*\bd="([^"]+)"', mark_svg)
    if not m2:
        raise SystemExit("No path in formscript-mark.svg")
    new_d2 = transform_path(m2.group(1), 24, 18, -5, 48)
    mark_path.write_text(replace_s_path_d(mark_svg, new_d2), encoding="utf-8")
    print("Updated", mark_path)

    docs_static = root / "legacy" / "docs" / "static"
    (docs_static / "favicon.svg").write_text(icon_path.read_text(encoding="utf-8"), encoding="utf-8")
    (docs_static / "img" / "formscript-icon.svg").write_text(icon_path.read_text(encoding="utf-8"), encoding="utf-8")
    (docs_static / "img" / "formscript-mark.svg").write_text(mark_path.read_text(encoding="utf-8"), encoding="utf-8")
    print("Synced docs/static")


if __name__ == "__main__":
    main()
