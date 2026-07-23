from __future__ import annotations

import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


def main() -> None:
    folder = Path(sys.argv[1])
    pattern = sys.argv[2]
    output = Path(sys.argv[3])
    columns = int(sys.argv[4]) if len(sys.argv) > 4 else 4
    paths = sorted(folder.glob(pattern))
    if not paths:
        raise SystemExit("no images matched")
    thumb_w = 420
    label_h = 34
    thumbs = []
    for path in paths:
        with Image.open(path) as src:
            ratio = thumb_w / src.width
            thumb = src.convert("RGB").resize(
                (thumb_w, max(1, int(src.height * ratio))), Image.Resampling.LANCZOS
            )
        canvas = Image.new("RGB", (thumb_w, thumb.height + label_h), "white")
        canvas.paste(thumb, (0, label_h))
        ImageDraw.Draw(canvas).text((8, 8), path.stem, fill="black", font=ImageFont.load_default())
        thumbs.append(canvas)
    cell_h = max(x.height for x in thumbs)
    rows = math.ceil(len(thumbs) / columns)
    sheet = Image.new("RGB", (columns * thumb_w, rows * cell_h), "#d9d9d9")
    for idx, thumb in enumerate(thumbs):
        x = (idx % columns) * thumb_w
        y = (idx // columns) * cell_h
        sheet.paste(thumb, (x, y))
    output.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output, quality=92)


if __name__ == "__main__":
    main()
