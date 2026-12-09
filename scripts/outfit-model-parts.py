"""Where each part of the outfit builder's model drawing is, for clicking on it.

Writes components/outfitModelParts.ts: an SVG path per part (shirt, hoodie,
jacket, pants, shoes, hat, chain, bag) in the drawing's own 330x885 space,
which components/OutfitModel.tsx lays over the drawing so that a click or a
tap on a part picks it.

The drawing's layers (public/outfit-model/*.png) are only lines, and each is
cut where another covers it, so no layer has a closed outline to fill. The
whole drawing does, though: stacked, its lines split the figure into closed
areas (a cap's panel, a sleeve, a trouser leg...). Each part is the areas
found from a point inside each of them (SEEDS below), the lines between
areas go to the nearest one, and so does a margin just outside the figure, so
a click on an outline or a little off it still counts. The chain's own line
is the chain, wherever it crosses. The head counts as the hat and the neck as
the chain, so both have something to click; the hands count as the jacket.

Run it after changing the drawing (needs numpy, scipy and opencv-python):

    python3 scripts/outfit-model-parts.py
"""

from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = Path(__file__).resolve().parent.parent
LAYERS = ["face", "hands", "shirt", "hoodie", "chain", "jacket", "pants", "shoes", "hat", "bag"]
PARTS = ["shirt", "hoodie", "jacket", "pants", "shoes", "hat", "chain", "bag"]

# A point (x, y) inside each closed area of the stacked drawing, by the part
# it belongs to.
SEEDS = {
    "hat": [(147, 45), (186, 53), (140, 81), (150, 115)],  # crown, side, brim; the head
    "chain": [(179, 147)],  # the neck
    "shirt": [(173, 175), (180, 198)],  # collar, and the chest inside the hoodie
    "hoodie": [(214, 131), (134, 152), (238, 155), (190, 408), (161, 394), (175, 405), (154, 432), (189, 433)],
    "jacket": [(229, 251), (78, 229), (120, 402), (116, 271), (56, 310), (23, 281), (254, 418), (253, 447)],
    "pants": [(215, 654)],
    "shoes": [(161, 828), (136, 845), (193, 847)],
    "bag": [(112, 161), (104, 177), (121, 181), (54, 446), (65, 356), (50, 389)],
}

# The right shoe's top runs into the trouser leg above it (the hem line has a
# gap), so below the hem there it's the shoe.
RIGHT_SHOE = {"x_from": 164, "y_from": 816}

# How far outside the figure (in drawing pixels) still counts as the part.
MARGIN = 8


def main() -> None:
    alpha = {
        name: np.asarray(Image.open(ROOT / "public/outfit-model" / f"{name}.png").convert("RGBA"))[:, :, 3]
        for name in LAYERS
    }
    lines = np.zeros(alpha["face"].shape, bool)
    for name in LAYERS:
        lines |= alpha[name] > 40
    height, width = lines.shape

    # The closed areas between the lines (closing hairline gaps first).
    areas, _ = ndi.label(~ndi.binary_dilation(lines, iterations=1))

    part_of = np.zeros((height, width), np.uint8)  # 0: nothing, else 1 + PARTS index
    for part, points in SEEDS.items():
        for x, y in points:
            area = areas[y, x]
            if area == 0:
                raise SystemExit(f"{part}'s seed ({x}, {y}) is on a line")
            part_of[areas == area] = 1 + PARTS.index(part)

    pants, shoes = 1 + PARTS.index("pants"), 1 + PARTS.index("shoes")
    below = np.zeros_like(lines)
    below[RIGHT_SHOE["y_from"] :, RIGHT_SHOE["x_from"] :] = True
    part_of[below & (part_of == pants)] = shoes

    # Lines, and a margin round the figure, go to the nearest part.
    figure = part_of > 0
    near = ndi.binary_dilation(figure | lines, iterations=MARGIN)
    _, (iy, ix) = ndi.distance_transform_edt(~figure, return_indices=True)
    fill = near & ~figure
    part_of[fill] = part_of[iy[fill], ix[fill]]

    chain = ndi.binary_dilation(alpha["chain"] > 40, iterations=3)
    part_of[chain] = 1 + PARTS.index("chain")

    paths = {}
    for i, part in enumerate(PARTS):
        mask = (part_of == i + 1).astype(np.uint8)
        contours, _ = cv2.findContours(mask, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
        pieces = []
        for contour in contours:
            if cv2.contourArea(contour) < 6:
                continue
            points = cv2.approxPolyDP(contour, 1.0, True)[:, 0, :]
            pieces.append("M" + "L".join(f"{x} {y}" for x, y in points) + "Z")
        paths[part] = "".join(pieces)

    out = ROOT / "components/outfitModelParts.ts"
    body = "\n".join(f'  {part}: "{paths[part]}",' for part in PARTS)
    out.write_text(
        "// Made by scripts/outfit-model-parts.py from public/outfit-model/. Don't edit;\n"
        "// change the drawing and run the script again.\n"
        "//\n"
        "// Where each part of the outfit builder's model is, for clicking on it: an SVG\n"
        "// path per part in the drawing's 330x885 space, holes and all (fill-rule\n"
        "// evenodd). Together they cover the figure and a margin round it without\n"
        "// overlapping.\n"
        'import type { ModelPart } from "./OutfitModel"\n'
        "\n"
        f"export const MODEL_PARTS_SIZE = {{ width: {width}, height: {height} }}\n"
        "\n"
        "export const MODEL_PART_PATHS: Record<ModelPart, string> = {\n"
        f"{body}\n"
        "}\n"
    )
    print(f"Wrote {out.relative_to(ROOT)}: " + ", ".join(f"{p} {len(paths[p])} chars" for p in PARTS))


if __name__ == "__main__":
    main()
