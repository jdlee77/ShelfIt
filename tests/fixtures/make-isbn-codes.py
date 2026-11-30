# Draws EAN-13 barcodes of real ISBNs, as printed on the back of a book, for the app tests.
# Run from the repo root: python3 tests/fixtures/make-isbn-codes.py
# Writes tests/fixtures/books/<ISBN>.png and tests/fixtures/books.json.
import json
from PIL import Image, ImageDraw

BOOKS = [
    {"isbn": "9781416936473", "title": "Hatchet", "author": "Gary Paulsen"},
    {"isbn": "9780140449136", "title": "The Odyssey", "author": "Homer"},
    {"isbn": "9780439023528", "title": "The Hunger Games", "author": "Suzanne Collins"},
    {"isbn": "9780061120084", "title": "To Kill a Mockingbird", "author": "Harper Lee"},
]

L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"]
G = ["".join("1" if b == "0" else "0" for b in code)[::-1] for code in L]
R = ["".join("1" if b == "0" else "0" for b in code) for code in L]
PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"]


def ean13_bits(digits):
    first, left, right = int(digits[0]), digits[1:7], digits[7:]
    bits = "101"
    for d, p in zip(left, PARITY[first]):
        bits += (L if p == "L" else G)[int(d)]
    bits += "01010"
    for d in right:
        bits += R[int(d)]
    return bits + "101"


def draw(digits, module=4, height=180):
    bits = ean13_bits(digits)
    quiet = 12 * module
    img = Image.new("RGB", (len(bits) * module + 2 * quiet, height + 2 * quiet), "white")
    d = ImageDraw.Draw(img)
    for i, bit in enumerate(bits):
        if bit == "1":
            x = quiet + i * module
            d.rectangle([x, quiet, x + module - 1, quiet + height], fill="black")
    return img


for book in BOOKS:
    draw(book["isbn"]).save(f"tests/fixtures/books/{book['isbn']}.png")
json.dump(BOOKS, open("tests/fixtures/books.json", "w"), indent=2)
print(f"Drew {len(BOOKS)} ISBN barcodes")
