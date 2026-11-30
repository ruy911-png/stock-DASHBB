"""Correct the registered 1-532 photograph inside a browser worker."""
import numpy as np
from PIL import Image, ImageFilter


def straighten(pixels, xs, rules, anchor, round_pixels):
    height, width = pixels.shape[:2]
    output = np.empty(pixels.shape, dtype=np.uint8)
    target = [0, *rules[:, anchor], height - 1]
    rows = np.arange(height)
    for x in range(width):
        measured = [0, *[np.interp(x, xs, rule) for rule in rules], height - 1]
        samples = np.interp(rows, target, measured)
        lower = samples.astype(int)
        fraction = (samples - lower)[:, None]
        values = (1 - fraction) * pixels[lower, x] + fraction * pixels[np.minimum(lower + 1, height - 1), x]
        output[:, x] = values.round() if round_pixels else values
    return Image.fromarray(output)


def flatten(image):
    w, h = image.size
    small = image.resize((249, 368))
    background = small.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(5))
    bg = np.asarray(background.resize(image.size, Image.Resampling.BICUBIC))
    pixels = np.asarray(image)
    balanced = np.empty_like(pixels)
    for y in range(0, h, 96):
        stripe = slice(y, y+96)
        ratio = pixels[stripe].astype(np.float32) / np.maximum(bg[stripe], 25)
        balanced[stripe] = np.clip((ratio * 255 - 235) * 1.45 + 239, 0, 255)
    xs = np.array([104, 190, 300, 410, 510, 575, 630]) * w / 648
    rules = np.array([[83,81,77,73,73,76,84], [201,201,198,196,196,198,201],
                      [553,554,558,565,569,568,563], [647,648,652,662,667,666,660],
                      [751,751,757,769,775,773,765]], float) * h / 960
    page = straighten(balanced, xs, rules, 0, True)
    return page.crop((round(83*w/648), round(40*h/960), round(645*w/648), round(895*h/960)))


def spine_light(small, size):
    # Equivalent to the 85th percentile in a reflected 31 by 3 neighbourhood.
    array = np.asarray(small)
    padded = np.pad(array, ((15, 15), (1, 1)), mode="symmetric")
    windows = np.lib.stride_tricks.sliding_window_view(padded, (31, 3))
    vertical = np.empty(array.shape, dtype=np.float64)
    for y, row in enumerate(windows):
        samples = row.reshape(array.shape[1], 93)
        vertical[y] = np.partition(samples, 79, axis=1)[:, 79]
    for axis, sigma in enumerate((2, 1)):
        radius = 4 * sigma
        offsets = np.arange(-radius, radius + 1)
        weights = np.exp(-0.5 * (offsets / sigma) ** 2)
        weights /= weights.sum()
        pad = [(0, 0), (0, 0)]
        pad[axis] = (radius, radius)
        windows = np.lib.stride_tricks.sliding_window_view(
            np.pad(vertical, pad, mode="symmetric"), len(weights), axis=axis)
        vertical = np.sum(windows * weights, axis=-1)
    return np.asarray(Image.fromarray(vertical.astype(np.float32)).resize(size, Image.Resampling.BILINEAR))


def refine(image):
    w, h = image.size
    pixels = np.asarray(image)
    gray = image.convert("L")
    small = gray.resize((w//4, h//4))
    bg = small.filter(ImageFilter.MaxFilter(11)).filter(ImageFilter.GaussianBlur(2))
    background = np.asarray(bg.resize(image.size, Image.Resampling.BICUBIC), dtype=np.float32).copy()
    local = spine_light(small, image.size)
    edge = int(w * .86) + 1
    background[:, edge:] = np.minimum(background[:, edge:], local[:, edge:] + 2)
    gray = np.asarray(gray)
    clean = np.empty_like(pixels)
    x = np.arange(w)[None, :] / w * 625
    for start in range(0, h, 96):
        end = min(h, start + 96)
        stripe = slice(start, end)
        band = pixels[stripe].astype(np.float32)
        red, green, blue = band.transpose(2, 0, 1)
        y = np.arange(start, end)[:, None] / h * 950
        density = 1 - gray[stripe].astype(np.float32) / np.maximum(background[stripe], 1)
        ink = 255 * (1 - np.clip((density - .082) * 1.75, 0, 1))
        cool = (blue > red + 5) & (band.max(2) - band.min(2) > 10)
        highlight = (blue + 36 < green) & (x < 550) & (y > 235) & (y < 330)
        annotation = (red > green + 28) & (x < 60) & (y > 595) & (y < 800)
        clean[stripe] = np.where((cool | highlight | annotation)[:, :, None], band, ink[:, :, None])
        clean[stripe][(y > 858) & ((x > 172) | (y > 935))] = 255
    xs = np.array([30,100,180,320,460,550,605]) * w / 625
    rules = np.array([[55,54,52,50,48,48,50], [186,184,182,180,179,180,184],
                      [571,571,571,571,568,568,565], [678,677,677,675,676,676,671],
                      [724,724,724,722,725,724,719], [799,798,798,795,800,800,795],
                      [845,845,845,843,853,853,845]]) * h / 950
    return straighten(clean, xs, rules, 2, False)


with Image.open("photo.jpg") as source:
    flat = flatten(source.convert("RGB"))
refine(flat).save("scan.jpg", "JPEG", quality=95, subsampling=0)
