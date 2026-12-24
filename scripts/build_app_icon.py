"""Make the Windows icon from the picture of `--example icon` in crates/dorka-stage3d. Needs Pillow.

    python3 scripts/build_app_icon.py bust.png apps/cowork-desktop/assets/app-icon.ico
"""
import sys

from PIL import Image, ImageDraw

SIZE = 1024
TOP, BOTTOM = (92, 141, 255), (40, 58, 168)


def icon(bust):
    ground = Image.new('RGB', (1, SIZE))
    for y in range(SIZE):
        ground.putpixel((0, y), tuple(round(a + (b - a) * y / SIZE) for a, b in zip(TOP, BOTTOM)))
    picture = ground.resize((SIZE, SIZE)).convert('RGBA')
    # Cropped to what is drawn, a little larger than the tile, so that it fills small icons too.
    figure = bust.crop(bust.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())
    scale = SIZE * .92 / max(figure.size)
    figure = figure.resize([round(n * scale) for n in figure.size], Image.Resampling.LANCZOS)
    picture.alpha_composite(figure, ((SIZE - figure.width) // 2, SIZE - figure.height))
    corners = Image.new('L', (SIZE, SIZE))
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, SIZE - 1, SIZE - 1), SIZE * .22, 255)
    picture.putalpha(corners)
    return picture


if __name__ == '__main__':
    source, target = sys.argv[1:]
    icon(Image.open(source).convert('RGBA')).save(
        target, sizes=[(n, n) for n in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
