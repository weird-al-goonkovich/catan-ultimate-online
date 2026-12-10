#!/usr/bin/env python3
"""
Deterministic Aseprite-style Pixel-Art Asset Generator for Catan Ultimate Edition.
Generates native low-resolution crisp pixel PNGs (nearest-neighbor, 1px dark outlines,
ordered Bayer pixel dithering, cozy saturated indie palette) into client/public/assets/.
"""

import math
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "client" / "public" / "assets"
CARDS_DIR = ASSETS / "cards"
TILES_DIR = ASSETS / "tiles"
PIECES_DIR = ASSETS / "pieces"
TABLE_DIR = ASSETS / "table"

for d in (CARDS_DIR, TILES_DIR, PIECES_DIR, TABLE_DIR):
    d.mkdir(parents=True, exist_ok=True)

# Cozy Indie Aseprite Palette (RGBA)
INK = (22, 16, 27, 255)          # #16101b crisp dark outline
CREAM = (247, 238, 214, 255)     # #f7eed6 card face
CREAM_HI = (255, 252, 242, 255)  # #fffcf2 inner highlight
CREAM_SH = (221, 204, 171, 255)  # #ddccab card inner shadow
TRANSP = (0, 0, 0, 0)

PAL = {
    "wood_d": (46, 94, 48, 255),
    "wood_m": (78, 148, 66, 255),
    "wood_l": (132, 198, 92, 255),
    "bark_d": (92, 54, 34, 255),
    "bark_m": (140, 86, 48, 255),
    "bark_l": (196, 134, 78, 255),
    "brick_d": (146, 46, 36, 255),
    "brick_m": (208, 78, 52, 255),
    "brick_l": (244, 132, 88, 255),
    "wool_d": (74, 148, 64, 255),
    "wool_m": (122, 194, 88, 255),
    "wool_l": (172, 228, 118, 255),
    "white": (250, 248, 240, 255),
    "white_s": (208, 204, 192, 255),
    "grain_d": (184, 118, 24, 255),
    "grain_m": (236, 174, 42, 255),
    "grain_l": (255, 224, 96, 255),
    "ore_d": (64, 74, 96, 255),
    "ore_m": (112, 128, 156, 255),
    "ore_l": (182, 204, 232, 255),
    "sand_d": (194, 142, 72, 255),
    "sand_m": (232, 188, 108, 255),
    "sand_l": (252, 226, 158, 255),
    "sea_d": (24, 78, 112, 255),
    "sea_m": (42, 126, 168, 255),
    "sea_l": (96, 188, 218, 255),
    "foam": (222, 246, 252, 255),
    "gold_d": (188, 128, 16, 255),
    "gold_m": (244, 192, 42, 255),
    "gold_l": (255, 240, 132, 255),
    "oil_d": (28, 26, 36, 255),
    "oil_m": (58, 56, 74, 255),
    "oil_l": (116, 128, 154, 255),
    "red_d": (146, 32, 46, 255),
    "red_m": (214, 54, 68, 255),
    "red_l": (250, 114, 118, 255),
    "blue_d": (32, 66, 138, 255),
    "blue_m": (56, 114, 208, 255),
    "blue_l": (122, 178, 248, 255),
    "purp_d": (84, 42, 128, 255),
    "purp_m": (138, 76, 196, 255),
    "purp_l": (198, 144, 244, 255),
    "fog_d": (106, 146, 162, 255),
    "fog_m": (176, 206, 216, 255),
    "fog_l": (232, 242, 244, 255),
}


def px(img: Image.Image, x: int, y: int, col):
    if 0 <= x < img.width and 0 <= y < img.height:
        img.putpixel((x, y), col)


def fill_rect(img: Image.Image, x0: int, y0: int, w: int, h: int, col):
    for y in range(y0, y0 + h):
        for x in range(x0, x0 + w):
            px(img, x, y, col)


def stroke_rect(img: Image.Image, x0: int, y0: int, w: int, h: int, col):
    for x in range(x0, x0 + w):
        px(img, x, y0, col)
        px(img, x, y0 + h - 1, col)
    for y in range(y0, y0 + h):
        px(img, x0, y, col)
        px(img, x0 + w - 1, y, col)


def fill_circle(img: Image.Image, cx: int, cy: int, r: int, col):
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            if (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                px(img, x, y, col)


def outline_sprite(img: Image.Image, outline_col=INK):
    """Add a crisp 1px dark Aseprite outline around all opaque pixels."""
    w, h = img.size
    src = img.copy()
    for y in range(h):
        for x in range(w):
            if src.getpixel((x, y))[3] == 0:
                for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h and src.getpixel((nx, ny))[3] > 0:
                        img.putpixel((x, y), outline_col)
                        break


def draw_bitmap(img: Image.Image, ox: int, oy: int, rows: list[str], cmap: dict[str, tuple], scale: int = 1):
    for ry, row in enumerate(rows):
        for rx, ch in enumerate(row):
            if ch in cmap:
                col = cmap[ch]
                for sy in range(scale):
                    for sx in range(scale):
                        px(img, ox + rx * scale + sx, oy + ry * scale + sy, col)


# --- 1. PIXELATED CARD SPRITES (71x95 native) ---
def make_card_base(banner_dark, banner_mid, banner_light, is_back=False):
    W, H = 71, 95
    img = Image.new("RGBA", (W, H), TRANSP)
    # Rounded 2px corner silhouette
    for y in range(H):
        for x in range(W):
            if (x < 2 or x >= W - 2) and (y < 2 or y >= H - 2):
                continue
            if (x == 0 or x == W - 1) and (y < 3 or y >= H - 3):
                continue
            if (y == 0 or y == H - 1) and (x < 3 or x >= W - 3):
                continue
            img.putpixel((x, y), banner_dark if is_back else CREAM)

    # Outer crisp 1px INK border
    tmp = img.copy()
    for y in range(H):
        for x in range(W):
            if tmp.getpixel((x, y))[3] == 0:
                continue
            edge = False
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nx, ny = x + dx, y + dy
                if nx < 0 or nx >= W or ny < 0 or ny >= H or tmp.getpixel((nx, ny))[3] == 0:
                    edge = True
                    break
            if edge:
                img.putpixel((x, y), INK)

    if is_back:
        # Ornate checkerboard pixel frame for card backs
        stroke_rect(img, 4, 4, W - 8, H - 8, banner_light)
        stroke_rect(img, 5, 5, W - 10, H - 10, INK)
        for y in range(7, H - 7):
            for x in range(7, W - 7):
                c = banner_mid if (x + y) % 2 == 0 else banner_dark
                px(img, x, y, c)
        stroke_rect(img, 7, 7, W - 14, H - 14, banner_light)
        # Center medallion
        fill_circle(img, W // 2, H // 2, 18, INK)
        fill_circle(img, W // 2, H // 2, 16, banner_light)
        fill_circle(img, W // 2, H // 2, 14, banner_dark)
    else:
        # Inner cream bevel highlight & shadow
        for x in range(3, W - 3):
            px(img, x, 2, CREAM_HI)
            px(img, x, H - 3, CREAM_SH)
        for y in range(3, H - 3):
            px(img, 2, y, CREAM_HI)
            px(img, W - 3, y, CREAM_SH)
        # Colored header banner
        fill_rect(img, 5, 5, W - 10, 13, banner_mid)
        fill_rect(img, 5, 5, W - 10, 3, banner_light)
        fill_rect(img, 5, 16, W - 10, 2, banner_dark)
        stroke_rect(img, 4, 4, W - 8, 15, INK)
        # Art frame box
        fill_rect(img, 6, 22, W - 12, 54, CREAM_SH)
        for y in range(23, 75):
            for x in range(7, W - 7):
                if (x + y) % 2 == 0:
                    px(img, x, y, CREAM)
        stroke_rect(img, 5, 21, W - 10, 56, INK)
        # Bottom banner stripe
        fill_rect(img, 5, 81, W - 10, 8, banner_mid)
        fill_rect(img, 5, 81, W - 10, 2, banner_light)
        stroke_rect(img, 4, 80, W - 8, 10, INK)
        # Corner pip diamond
        for dx, dy in ((0, -2), (-1, -1), (0, -1), (1, -1), (-2, 0), (-1, 0), (0, 0), (1, 0), (2, 0), (-1, 1), (0, 1), (1, 1), (0, 2)):
            px(img, 11 + dx, 11 + dy, CREAM_HI)
            px(img, W - 12 + dx, 11 + dy, CREAM_HI)
    return img


def paste_centered_icon(card: Image.Image, icon: Image.Image, cy=49):
    outline_sprite(icon, INK)
    ox = (card.width - icon.width) // 2
    oy = cy - icon.height // 2
    card.alpha_composite(icon, (ox, oy))


def make_icon(w: int, h: int, rows: list[str], cmap: dict[str, tuple], scale: int = 2) -> Image.Image:
    im = Image.new("RGBA", (w * scale + 4, h * scale + 4), TRANSP)
    draw_bitmap(im, 2, 2, rows, cmap, scale=scale)
    return im


# Hand-pixeled 16x16 icons (scaled 2x -> 32x32 crisp pixel art)
ICON_SPECS = {
    "wood": ([
        "....bbbbbb......",
        "...bLLLLLLb.....",
        "..bLmmmmmLLb....",
        "..bmmmmmmmmb....",
        ".bbbbbbbbbbbb...",
        "bLLLLbbLLLLLLb..",
        "bLmmLbbLmmmmLb..",
        "bmmmmbbmmmmmmb..",
        "bddddbbddddddbb.",
        ".bbbbbbbbbbLLLb.",
        "..bLLLLbLLmmmmb.",
        "..bLmmLbmmmmmmb.",
        "..bddddbddddddb.",
        "...bbbbbbbbbbb..",
        "................",
        "................",
    ], {"b": PAL["bark_d"], "m": PAL["bark_m"], "L": PAL["bark_l"], "d": PAL["bark_d"]}),
    "brick": ([
        "................",
        "....llllllll....",
        "...lmmmmmmmml...",
        "...lddddddddl...",
        "..llllllllllll..",
        ".lmmmmmlmmmmmml.",
        ".ldddddlddddddl.",
        "llllllllllllllll",
        "lmmmmlmmmmmlmmml",
        "lddddldddddldddl",
        "llllllllllllllll",
        ".lmmmmmlmmmmmml.",
        ".ldddddlddddddl.",
        "..dddddddddddd..",
        "................",
        "................",
    ], {"l": PAL["brick_l"], "m": PAL["brick_m"], "d": PAL["brick_d"]}),
    "wool": ([
        ".....wwwwww.....",
        "...wwwwwwwwww...",
        "..wwwwwwwwwwww..",
        ".wwwwwsssswwwww.",
        ".wwwwsssssswwww.",
        "ddwwwwwwwwwwwww.",
        "dddwwwwwwwwwwww.",
        "ddwwwwwwwwwwwws.",
        ".wwwwwwwwwwwwss.",
        "..wwwwsssswwww..",
        "...dd......dd...",
        "...dd......dd...",
        "...dd......dd...",
        "................",
        "................",
        "................",
    ], {"w": PAL["white"], "s": PAL["white_s"], "d": PAL["oil_m"]}),
    "grain": ([
        ".......ll.......",
        "......lmml......",
        "....ll.mm.ll....",
        "...lmm.mm.mml...",
        "....dd.mm.dd....",
        "...lll.mm.lll...",
        "..lmmm.mm.mmml..",
        "...ddd.mm.ddd...",
        "....ll.mm.ll....",
        ".....bmmmmb.....",
        ".....bbbbbb.....",
        "......mmmm......",
        ".....mmdmmm.....",
        "....mm.dd.mm....",
        "...dd..dd..dd...",
        "................",
    ], {"l": PAL["grain_l"], "m": PAL["grain_m"], "d": PAL["grain_d"], "b": PAL["bark_m"]}),
    "ore": ([
        ".......ll.......",
        "......llll......",
        ".....llmmll.....",
        "...l.llmmmd.l...",
        "..ll.lmmmmddll..",
        ".llmm.mmmmddmll.",
        ".lmmm.mdddddmmd.",
        "dmmmmmmmmddddddd",
        "dmmmmmmdddddddd.",
        ".dmmmmdddddddd..",
        "..ddddddddddd...",
        "...ddddddddd....",
        "................",
        "................",
        "................",
        "................",
    ], {"l": PAL["ore_l"], "m": PAL["ore_m"], "d": PAL["ore_d"]}),
    "cloth": ([
        "................",
        "...rrrrrrrrrr...",
        "..rllllllllllr..",
        "..rrmmmmmmmmrr..",
        ".rrrmmmmmmmmrrr.",
        ".rrrmmmggmmmrrr.",
        ".rrrmmmggmmmrrr.",
        ".rrrmmmmmmmmrrr.",
        ".dddmmmmmmmmddd.",
        "..ddddggggdddd..",
        "...dddddddddd...",
        "................",
        "................",
        "................",
        "................",
        "................",
    ], {"r": PAL["red_m"], "l": PAL["red_l"], "m": PAL["red_m"], "d": PAL["red_d"], "g": PAL["gold_l"]}),
    "coin": ([
        "....gggggggg....",
        "..ggllllllllgg..",
        ".gllmmmmmmmmllg.",
        ".glmmllmmllmmlg.",
        "glmmlllmmlllmmlg",
        "glmmllmmmmllmmlg",
        "glmmllmmmmllmmlg",
        "glmmlllmmlllmmlg",
        ".glmmllmmllmmlg.",
        ".gddmmmmmmmmddg.",
        "..ggddddddddgg..",
        "....gggggggg....",
        "................",
        "................",
        "................",
        "................",
    ], {"g": PAL["gold_d"], "l": PAL["gold_l"], "m": PAL["gold_m"], "d": PAL["grain_d"]}),
    "paper": ([
        "..wwwwwwwwwwww..",
        ".wwccccccccccww.",
        ".wccwwwwwwwwccw.",
        ".wccwwmmmmwwccw.",
        ".wccwwwwwwwwccw.",
        ".wccwwggggwwccw.",
        ".wccwwggggwwccw.",
        ".wccwwwwwwwwccw.",
        ".wccwwmmmmwwccw.",
        ".wccwwwwwwwwccw.",
        ".wwccccccccccww.",
        "..wwwwwwwwwwww..",
        "................",
        "................",
        "................",
        "................",
    ], {"w": PAL["white"], "c": CREAM_SH, "m": PAL["wood_m"], "g": PAL["gold_m"]}),
    "oil": ([
        ".......ll.......",
        "......lool......",
        ".....loooool....",
        "....loooooool...",
        "...loooloooool..",
        "...loooloooool..",
        "..loooooloooool.",
        "..loooooooooool.",
        "..loooooooooool.",
        "...looooooooool.",
        "....looooooool..",
        ".....looooool...",
        "......llllll....",
        "................",
        "................",
        "................",
    ], {"l": PAL["oil_l"], "o": PAL["oil_d"]}),
    "fish": ([
        "................",
        "......bbbb......",
        "....bbllllbb....",
        "..bbllbbbbllbb..",
        ".bllwbbbbbbbbbb.",
        "bllwwbbbbbbbbb.b",
        "bllllllllbbbbbbb",
        ".bllllllllbbbbb.",
        "..bbddddddddbb..",
        "....bbddddbb....",
        "......bbbb......",
        "................",
        "................",
        "................",
        "................",
        "................",
    ], {"b": PAL["sea_m"], "l": PAL["sea_l"], "d": PAL["sea_d"], "w": PAL["white"]}),
    "boot": ([
        ".....bbbbbb.....",
        ".....bmmmmb.....",
        ".....bmmmmb.....",
        ".....bmmmmb.....",
        ".....bmmmmb.....",
        ".....bmmmmb.....",
        ".....bmmmmbbb...",
        "....bmmmmmmmmb..",
        "...bmmmmmmmmmmb.",
        "...bddddddddddb.",
        "...bbbbbbbbbbbb.",
        "................",
        "................",
        "................",
        "................",
        "................",
    ], {"b": PAL["bark_d"], "m": PAL["bark_m"], "d": PAL["oil_d"]}),
    "favor": ([
        "....rrrrrrrr....",
        "..rrllllllllrr..",
        ".rllggggggggllr.",
        ".rlggllllllgglr.",
        "rlggllwwwwllgglr",
        "rlgglwwwwwwlgglr",
        "rlggllwwwwllgglr",
        "rlgglllwwlllgglr",
        ".rlggllllllgglr.",
        ".rllggggggggllr.",
        "..rrddddddddrr..",
        "....rrrrrrrr....",
        "................",
        "................",
        "................",
        "................",
    ], {"r": PAL["red_m"], "l": PAL["red_l"], "d": PAL["red_d"], "g": PAL["gold_m"], "w": PAL["gold_l"]}),
    "knight": ([
        ".....llllll.....",
        "....lmmmmmml....",
        "...lmmllllmml...",
        "...lmmddddmml...",
        "...lmmddddmml...",
        "....lmmmmmml....",
        "..rrlmmmmmmlrr..",
        ".rrrrllllllrrrr.",
        ".rrrrlmmmmrrrrr.",
        "..rrrlmmmmrrrr..",
        ".....lmmmmll....",
        "....dddddddd....",
        "................",
        "................",
        "................",
        "................",
    ], {"l": PAL["ore_l"], "m": PAL["ore_m"], "d": PAL["ore_d"], "r": PAL["red_m"]}),
    "trophy": ([
        "..gggggggggggg..",
        ".gllllllllllllg.",
        "ggllmmmmmmmmllgg",
        "ggllmmmmmmmmllgg",
        ".gglmmmmmmmmllg.",
        "..ggmmmmmmmmgg..",
        "....ggmmmmgg....",
        "......gmmg......",
        "......gmmg......",
        "....gggggggg....",
        "...gddddddddg...",
        "..gggggggggggg..",
        "................",
        "................",
        "................",
        "................",
    ], {"g": PAL["gold_d"], "l": PAL["gold_l"], "m": PAL["gold_m"], "d": PAL["grain_d"]}),
    "crown": ([
        "................",
        ".g.....gg.....g.",
        ".gl...gllg...lg.",
        ".glm.glmmlg.mlg.",
        ".glmmgmmmmgmmlg.",
        ".gmmmmmmmmmmmmg.",
        ".gmrrmmgmmrrmmg.",
        ".gmmmmmmmmmmmmg.",
        ".gddddddddddddg.",
        "..gggggggggggg..",
        "................",
        "................",
        "................",
        "................",
        "................",
        "................",
    ], {"g": PAL["gold_d"], "l": PAL["gold_l"], "m": PAL["gold_m"], "d": PAL["grain_d"], "r": PAL["red_m"]}),
    "gear": ([
        "......gggg......",
        "..gg..gllg..gg..",
        ".gllgggmmgggllg.",
        "..gmmmlmmllmmg..",
        "...gmm....mmg...",
        ".ggmm......mmgg.",
        ".gllm......mllg.",
        ".gllm......mllg.",
        ".ggmm......mmgg.",
        "...gmm....mmg...",
        "..gmmmddddmmmg..",
        ".gddgggddgggddg.",
        "..gg..gddg..gg..",
        "......gggg......",
        "................",
        "................",
    ], {"g": PAL["wood_d"], "l": PAL["wood_l"], "m": PAL["wood_m"], "d": PAL["wood_d"]}),
    "ship": ([
        ".......ww.......",
        "......wwww......",
        ".....wwwwww.....",
        "....wwwwwwww....",
        ".....wwwwww.....",
        ".......bb.......",
        "..bbbbbbbbbbbb..",
        ".bmmmmmmmmmmmmb.",
        "..bddddddddddbb.",
        "...bbbbbbbbbb...",
        "..ssssssssssss..",
        "................",
        "................",
        "................",
        "................",
        "................",
    ], {"w": PAL["white"], "b": PAL["bark_d"], "m": PAL["bark_m"], "d": PAL["bark_d"], "s": PAL["sea_l"]}),
}

CARD_SPECS = [
    # 5 Resource Cards
    ("wood.png", PAL["wood_d"], PAL["wood_m"], PAL["wood_l"], "wood", False),
    ("brick.png", PAL["brick_d"], PAL["brick_m"], PAL["brick_l"], "brick", False),
    ("wool.png", PAL["wool_d"], PAL["wool_m"], PAL["wool_l"], "wool", False),
    ("grain.png", PAL["grain_d"], PAL["grain_m"], PAL["grain_l"], "grain", False),
    ("ore.png", PAL["ore_d"], PAL["ore_m"], PAL["ore_l"], "ore", False),
    # 10 Expansion Resources & Tokens
    ("cloth.png", PAL["red_d"], PAL["red_m"], PAL["red_l"], "cloth", False),
    ("coin.png", PAL["gold_d"], PAL["gold_m"], PAL["gold_l"], "coin", False),
    ("paper.png", PAL["wood_d"], PAL["wood_m"], PAL["wood_l"], "paper", False),
    ("oil.png", PAL["oil_d"], PAL["oil_m"], PAL["oil_l"], "oil", False),
    ("gold.png", PAL["gold_d"], PAL["gold_m"], PAL["gold_l"], "coin", False),
    ("fish_1.png", PAL["sea_d"], PAL["sea_m"], PAL["sea_l"], "fish", False),
    ("fish_2.png", PAL["sea_d"], PAL["sea_m"], PAL["sea_l"], "fish", False),
    ("fish_3.png", PAL["sea_d"], PAL["sea_m"], PAL["sea_l"], "fish", False),
    ("old_boot.png", PAL["bark_d"], PAL["bark_m"], PAL["bark_l"], "boot", False),
    ("favor.png", PAL["red_d"], PAL["red_m"], PAL["gold_l"], "favor", False),
    # 6 Base Dev Cards
    ("dev_knight.png", PAL["purp_d"], PAL["purp_m"], PAL["purp_l"], "knight", False),
    ("dev_road_building.png", PAL["wood_d"], PAL["wood_m"], PAL["wood_l"], "wood", False),
    ("dev_year_of_plenty.png", PAL["gold_d"], PAL["gold_m"], PAL["gold_l"], "grain", False),
    ("dev_monopoly.png", PAL["red_d"], PAL["red_m"], PAL["red_l"], "coin", False),
    ("dev_vp.png", PAL["gold_d"], PAL["gold_m"], PAL["gold_l"], "trophy", False),
    ("card_back_dev.png", PAL["purp_d"], PAL["purp_m"], PAL["gold_l"], "crown", True),
    # C&K Progress Backs & Emblems
    ("prog_trade_back.png", PAL["grain_d"], PAL["gold_m"], PAL["gold_l"], "ship", True),
    ("prog_politics_back.png", PAL["blue_d"], PAL["blue_m"], PAL["blue_l"], "crown", True),
    ("prog_science_back.png", PAL["wood_d"], PAL["wood_m"], PAL["wood_l"], "gear", True),
    ("prog_trade_emblem.png", PAL["grain_d"], PAL["gold_m"], PAL["gold_l"], "ship", False),
    ("prog_politics_emblem.png", PAL["blue_d"], PAL["blue_m"], PAL["blue_l"], "crown", False),
    ("prog_science_emblem.png", PAL["wood_d"], PAL["wood_m"], PAL["wood_l"], "gear", False),
    # Event Deck & Award Trophy Banners
    ("event_card_back.png", PAL["red_d"], PAL["brick_m"], PAL["gold_l"], "crown", True),
    ("award_longest_road.png", PAL["bark_d"], PAL["bark_m"], PAL["gold_l"], "trophy", False),
    ("award_largest_army.png", PAL["red_d"], PAL["red_m"], PAL["gold_l"], "knight", False),
    ("award_harbormaster.png", PAL["sea_d"], PAL["sea_m"], PAL["sea_l"], "ship", False),
    ("award_defender.png", PAL["blue_d"], PAL["blue_m"], PAL["gold_l"], "crown", False),
    ("award_environment.png", PAL["wood_d"], PAL["wood_m"], PAL["wood_l"], "wool", False),
    ("award_pharaoh.png", PAL["gold_d"], PAL["gold_m"], PAL["gold_l"], "crown", False),
    ("award_clean_energy.png", PAL["wood_d"], PAL["wool_m"], PAL["wool_l"], "gear", False),
]

for fname, c_dark, c_mid, c_light, icon_key, is_back in CARD_SPECS:
    card = make_card_base(c_dark, c_mid, c_light, is_back=is_back)
    rows, cmap = ICON_SPECS[icon_key]
    icon = make_icon(16, 16, rows, cmap, scale=2)
    paste_centered_icon(card, icon, cy=48 if not is_back else 47)
    card.save(CARDS_DIR / fname, "PNG")

print(f"Generated {len(CARD_SPECS)} native 71x95 pixel-art card sprites.")


# --- 2. 12 HEX TERRAIN PIXEL SPRITES (64x74 native, pointy-top hex) ---
def inside_pointy_hex(x: float, y: float, cx: float, cy: float, r: float) -> bool:
    dx = abs(x - cx)
    dy = abs(y - cy)
    # Pointy-top hex distance check
    return dx <= r * math.sqrt(3) / 2 and (dy * 0.5 + dx * math.sqrt(3) / 2) <= r * math.sqrt(3) / 2 and dy <= r


def make_hex_tile(base_c, dither_c, hi_c, detail_fn):
    W, H = 64, 74
    cx, cy, r = W / 2.0, H / 2.0, 35.5
    img = Image.new("RGBA", (W, H), TRANSP)
    mask = [[inside_pointy_hex(x + 0.5, y + 0.5, cx, cy, r) for x in range(W)] for y in range(H)]

    for y in range(H):
        for x in range(W):
            if not mask[y][x]:
                continue
            # Ordered 2x2 pixel dithering
            bayer = ((x & 1) * 2 + (y & 1))
            if bayer == 0 and (x + y * 3) % 7 == 0:
                c = hi_c
            elif (x + y) % 2 == 0:
                c = base_c
            else:
                c = dither_c
            img.putpixel((x, y), c)

    detail_fn(img, mask)

    # Crisp 1px INK border & inner pixel highlight
    for y in range(H):
        for x in range(W):
            if not mask[y][x]:
                continue
            is_edge = False
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nx, ny = x + dx, y + dy
                if nx < 0 or nx >= W or ny < 0 or ny >= H or not mask[ny][nx]:
                    is_edge = True
                    break
            if is_edge:
                img.putpixel((x, y), INK)
            elif y < cy and x < cx and (not mask[max(0, y - 2)][x] or not mask[y][max(0, x - 2)]):
                img.putpixel((x, y), hi_c)
    return img


def d_forest(img, mask):
    # Cozy clustered pine trees
    for tx, ty in [(18, 22), (42, 20), (31, 32), (14, 42), (46, 44), (26, 52), (38, 54)]:
        for dy in range(-5, 4):
            hw = max(1, (dy + 6) // 2)
            for dx in range(-hw, hw + 1):
                if 0 <= tx + dx < 64 and 0 <= ty + dy < 74 and mask[ty + dy][tx + dx]:
                    c = PAL["wood_l"] if dx < 0 and dy < 0 else PAL["wood_d"] if dx > 1 else PAL["wood_m"]
                    px(img, tx + dx, ty + dy, c)
        px(img, tx, ty + 4, PAL["bark_d"])
        px(img, tx, ty + 5, PAL["bark_m"])


def d_hills(img, mask):
    # Stepped terracotta clay ridges
    for rx, ry, rw in [(22, 26, 12), (42, 34, 13), (26, 50, 14)]:
        for dy in range(-6, 4):
            w = max(2, rw - abs(dy) * 2)
            for dx in range(-w, w + 1):
                x, y = rx + dx, ry + dy
                if 0 <= x < 64 and 0 <= y < 74 and mask[y][x]:
                    c = PAL["brick_l"] if dy < -2 else PAL["brick_d"] if dy > 1 else PAL["brick_m"]
                    px(img, x, y, c)


def d_pasture(img, mask):
    # Pixel sheep + wildflowers
    for sx, sy in [(20, 26), (44, 30), (26, 50), (42, 52)]:
        fill_rect(img, sx - 3, sy - 2, 6, 4, PAL["white"])
        px(img, sx - 4, sy - 1, INK)
        px(img, sx - 4, sy, INK)
        px(img, sx - 2, sy + 2, INK)
        px(img, sx + 1, sy + 2, INK)
    for fx, fy in [(14, 38), (34, 20), (50, 42), (32, 60)]:
        px(img, fx, fy, PAL["gold_l"])


def d_fields(img, mask):
    # Golden pixel harvest rows
    for y in range(10, 64, 5):
        for x in range(8, 56):
            if mask[y][x]:
                px(img, x, y, PAL["grain_l"] if (x % 4 != 0) else PAL["grain_d"])
            if y + 1 < 74 and mask[y + 1][x]:
                px(img, x, y + 1, PAL["grain_d"])


def d_mountains(img, mask):
    # Jagged alpine peaks with snow caps
    for mx, my, mh in [(22, 36, 14), (42, 38, 15), (32, 54, 16)]:
        for dy in range(mh):
            y = my - mh + dy
            hw = dy
            for dx in range(-hw, hw + 1):
                x = mx + dx
                if 0 <= x < 64 and 0 <= y < 74 and mask[y][x]:
                    if dy < 5:
                        c = PAL["white"] if dx <= 0 else PAL["ore_l"]
                    else:
                        c = PAL["ore_m"] if dx <= 0 else PAL["ore_d"]
                    px(img, x, y, c)


def d_desert(img, mask):
    # Pixel sand dune crests + tiny green cactus
    for y in range(14, 62, 10):
        for x in range(10, 54):
            yy = y + int(math.sin(x * 0.25) * 2)
            if 0 <= yy < 74 and mask[yy][x]:
                px(img, x, yy, PAL["sand_l"])
                if yy + 1 < 74 and mask[yy + 1][x]:
                    px(img, x, yy + 1, PAL["sand_d"])
    # Cactus
    fill_rect(img, 42, 34, 2, 8, PAL["wood_m"])
    fill_rect(img, 40, 36, 2, 2, PAL["wood_m"])
    fill_rect(img, 44, 35, 2, 2, PAL["wood_l"])


def d_gold_field(img, mask):
    # Turquoise sparkling river + golden nuggets
    for x in range(6, 58):
        ry = 37 + int(math.sin(x * 0.16) * 7)
        for dy in range(-5, 6):
            y = ry + dy
            if 0 <= y < 74 and mask[y][x]:
                c = PAL["foam"] if abs(dy) == 5 else PAL["sea_l"] if dy < 0 else PAL["sea_m"]
                px(img, x, y, c)
    for gx, gy in [(22, 26), (40, 24), (26, 48), (44, 48), (34, 37)]:
        fill_rect(img, gx, gy, 3, 3, PAL["gold_m"])
        px(img, gx, gy, PAL["gold_l"])


def d_oil_field(img, mask):
    # Dark glossy crude oil pools + pixel derricks
    for ox, oy, r in [(22, 32, 6), (42, 46, 7), (32, 22, 5)]:
        fill_circle(img, ox, oy, r, PAL["oil_d"])
        px(img, ox - 2, oy - 2, PAL["oil_l"])
    # Derricks
    for dx, dy in [(28, 36), (44, 28)]:
        for h in range(9):
            px(img, dx - h // 4, dy + h, INK)
            px(img, dx + h // 4, dy + h, INK)


def d_fog_tile(img, mask):
    # Swirling pixel mist + golden compass star
    for cx, cy, r in [(20, 26, 8), (44, 30, 9), (24, 50, 9), (42, 48, 8)]:
        fill_circle(img, cx, cy, r, PAL["fog_l"])
    # Compass cross
    for d in range(-12, 13):
        px(img, 32 + d, 37, PAL["gold_m"])
        px(img, 32, 37 + d, PAL["gold_m"])
    fill_circle(img, 32, 37, 3, PAL["gold_l"])


def d_lake_hex(img, mask):
    # Crystal inland lake with wooden pier
    fill_circle(img, 32, 37, 17, PAL["sea_m"])
    fill_circle(img, 30, 35, 13, PAL["sea_l"])
    fill_rect(img, 14, 36, 10, 3, PAL["bark_m"])
    fill_rect(img, 14, 35, 10, 1, PAL["bark_l"])
    px(img, 34, 32, PAL["foam"])
    px(img, 35, 32, PAL["foam"])


def d_pirate_lair(img, mask):
    # Volcanic reef + skull rock
    fill_circle(img, 32, 37, 15, PAL["foam"])
    fill_circle(img, 32, 37, 13, PAL["oil_m"])
    fill_circle(img, 32, 35, 9, PAL["ore_m"])
    fill_rect(img, 27, 33, 3, 3, INK)
    fill_rect(img, 34, 33, 3, 3, INK)
    fill_rect(img, 31, 38, 2, 2, INK)


def d_spice_hex(img, mask):
    # Tropical spice island with crimson/saffron terraces
    fill_circle(img, 32, 37, 18, PAL["sand_m"])
    fill_circle(img, 32, 37, 15, PAL["wood_m"])
    fill_rect(img, 22, 30, 8, 5, PAL["red_m"])
    fill_rect(img, 34, 28, 9, 5, PAL["gold_m"])
    fill_rect(img, 26, 40, 10, 5, PAL["brick_m"])
    fill_rect(img, 36, 42, 7, 4, PAL["grain_l"])


TILE_SPECS = [
    ("forest.png", PAL["wood_m"], PAL["wood_d"], PAL["wood_l"], d_forest),
    ("hills.png", PAL["brick_m"], PAL["brick_d"], PAL["brick_l"], d_hills),
    ("pasture.png", PAL["wool_m"], PAL["wool_d"], PAL["wool_l"], d_pasture),
    ("fields.png", PAL["grain_m"], PAL["grain_d"], PAL["grain_l"], d_fields),
    ("mountains.png", PAL["ore_m"], PAL["ore_d"], PAL["ore_l"], d_mountains),
    ("desert.png", PAL["sand_m"], PAL["sand_d"], PAL["sand_l"], d_desert),
    ("gold_field.png", PAL["wool_m"], PAL["wood_m"], PAL["gold_l"], d_gold_field),
    ("oil_field.png", PAL["sand_d"], PAL["bark_m"], PAL["sand_m"], d_oil_field),
    ("fog_tile.png", PAL["fog_m"], PAL["fog_d"], PAL["fog_l"], d_fog_tile),
    ("lake_hex.png", PAL["wood_m"], PAL["wood_d"], PAL["wool_l"], d_lake_hex),
    ("pirate_lair.png", PAL["sea_d"], PAL["sea_m"], PAL["sea_l"], d_pirate_lair),
    ("spice_hex.png", PAL["sea_m"], PAL["sea_d"], PAL["sea_l"], d_spice_hex),
]

for fname, b, d, h, fn in TILE_SPECS:
    make_hex_tile(b, d, h, fn).save(TILES_DIR / fname, "PNG")

print(f"Generated {len(TILE_SPECS)} native 64x74 pixel-art terrain hex sprites.")


# --- 3. PIXEL DICE SPRITES (24x24 native) ---
PIP_POS = {
    1: [(12, 12)],
    2: [(7, 7), (17, 17)],
    3: [(7, 7), (12, 12), (17, 17)],
    4: [(7, 7), (17, 7), (7, 17), (17, 17)],
    5: [(7, 7), (17, 7), (12, 12), (7, 17), (17, 17)],
    6: [(7, 6), (17, 6), (7, 12), (17, 12), (7, 18), (17, 18)],
}


def make_die_sprite(val: int, face_col, hi_col, sh_col, pip_col) -> Image.Image:
    im = Image.new("RGBA", (24, 24), TRANSP)
    fill_rect(im, 2, 2, 20, 20, face_col)
    fill_rect(im, 2, 2, 20, 2, hi_col)
    fill_rect(im, 2, 2, 2, 20, hi_col)
    fill_rect(im, 2, 20, 20, 2, sh_col)
    fill_rect(im, 20, 2, 2, 20, sh_col)
    stroke_rect(im, 1, 1, 22, 22, INK)
    for x, y in PIP_POS[val]:
        fill_rect(im, x - 1, y - 1, 3, 3, pip_col)
    return im


for v in range(1, 7):
    make_die_sprite(v, CREAM, CREAM_HI, CREAM_SH, INK).save(PIECES_DIR / f"dice_{v}.png", "PNG")
    make_die_sprite(v, PAL["red_m"], PAL["red_l"], PAL["red_d"], CREAM_HI).save(PIECES_DIR / f"dice_red_{v}.png", "PNG")


# --- 4. PIXEL WOOD TABLETOP TILE (64x64 seamless) ---
wood_tile = Image.new("RGBA", (64, 64), PAL["bark_d"])
for y in range(64):
    plank = y // 16
    for x in range(64):
        if y % 16 == 0:
            c = INK
        elif y % 16 == 1:
            c = PAL["bark_m"]
        elif (x + plank * 19) % 32 == 0 and y % 16 > 1:
            c = INK
        else:
            c = PAL["bark_m"] if ((x // 3 + y) % 5 == 0) else PAL["bark_d"]
        wood_tile.putpixel((x, y), c)
wood_tile.save(TABLE_DIR / "wood_table.png", "PNG")
print("Generated pixel dice sprites and seamless pixel wood tabletop tile.")
