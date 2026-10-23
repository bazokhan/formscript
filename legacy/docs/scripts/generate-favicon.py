"""Raster favicon for Docusaurus (browsers request /favicon.ico at site root).

Renders `static/favicon.svg` at 32×32 so the ICO always matches the SVG (including S path).
Requires: pip install cairosvg pillow
"""
from __future__ import annotations

from io import BytesIO
from pathlib import Path

import cairosvg
from PIL import Image

STATIC = Path(__file__).resolve().parent.parent / "static"
SIZE = 32
SVG = STATIC / "favicon.svg"


def main() -> None:
    STATIC.mkdir(parents=True, exist_ok=True)
    if not SVG.exists():
        raise SystemExit(f"Missing {SVG} (sync from public/formscript-icon.svg first).")
    png_bytes = cairosvg.svg2png(
        url=str(SVG.resolve()),
        output_width=SIZE,
        output_height=SIZE,
    )
    img = Image.open(BytesIO(png_bytes)).convert("RGBA")
    ico = STATIC / "favicon.ico"
    img.save(ico, format="ICO", sizes=[(SIZE, SIZE)])
    print(f"Wrote {ico} from {SVG}")


if __name__ == "__main__":
    main()
