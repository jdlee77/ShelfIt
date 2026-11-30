# Draws shelfit's home-screen icons: a small stack of books on the app's green, with a red scan line.
# Run from the repo root: python3 icons/make-icons.py
from PIL import Image, ImageDraw

GREEN, RED = (47, 107, 59), (230, 72, 72)
# The books, bottom to top: (width as a share of the stack, colour, spine band colour).
BOOKS = [(1.00, (250, 247, 238), (214, 196, 150)), (0.86, (255, 255, 255), (170, 205, 178)),
         (0.94, (240, 236, 224), (205, 150, 120)), (0.78, (255, 255, 255), (214, 196, 150))]


def draw(size, content_scale, rounded):
    img = Image.new("RGB", (size, size), GREEN)
    if rounded:  # transparent corners for the plain icon; launchers round the maskable one themselves
        img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        ImageDraw.Draw(img).rounded_rectangle([0, 0, size - 1, size - 1], radius=size * 0.22, fill=GREEN)
    d = ImageDraw.Draw(img)
    box = size * content_scale  # the square the stack sits in, centred
    left, top = (size - box) / 2, (size - box) / 2
    book_h = box / len(BOOKS) * 0.86
    gap = box / len(BOOKS) * 0.14
    for i, (share, cover, band) in enumerate(BOOKS):
        w = box * share
        y1 = top + box - (i + 1) * (book_h + gap) + gap
        x0 = left + (box - w) / 2 + (box * 0.03 if i % 2 else -box * 0.02)
        d.rounded_rectangle([x0, y1, x0 + w, y1 + book_h], radius=book_h * 0.18, fill=cover)
        d.rectangle([x0 + w * 0.12, y1 + book_h * 0.3, x0 + w * 0.2, y1 + book_h * 0.7], fill=band)
        d.rectangle([x0 + w * 0.8, y1 + book_h * 0.3, x0 + w * 0.88, y1 + book_h * 0.7], fill=band)
    y = top + box * 0.5
    line = max(2, size * 0.018)
    d.rectangle([left - box * 0.08, y - line, left + box * 1.08, y + line], fill=RED)
    return img


draw(192, 0.6, True).save("icons/icon-192.png")
draw(512, 0.6, True).save("icons/icon-512.png")
draw(512, 0.48, False).save("icons/icon-maskable-512.png")  # content inside the 80% safe zone
draw(180, 0.6, False).save("icons/apple-touch-icon.png")  # iPhone rounds its own corners; no transparency
