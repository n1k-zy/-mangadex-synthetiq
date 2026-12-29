# Icône d'un module : la silhouette de référence, seul le texte change (police Anton et Pillow requises).
# Lancer : python3 tools/icon.py light-novel-fr "LIGHT FR"
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

module, text = sys.argv[1:]
root = Path(__file__).parent.parent
icon = Image.open(root / "src/silhouette.png").convert("RGB")
size = icon.width
draw = ImageDraw.Draw(icon)
anton = subprocess.check_output(["fc-match", "-f", "%{file}", "Anton"], text=True)
points = 225
while draw.textlength(text, ImageFont.truetype(anton, points)) > 680:  # au-delà, le texte sort des épaules
    points -= 5
draw.text((size / 2, size - 35), text, font=ImageFont.truetype(anton, points), fill="white", anchor="mb")
icon.resize((256, 256), Image.LANCZOS).save(root / f"modules/{module}/icon.png", optimize=True)
