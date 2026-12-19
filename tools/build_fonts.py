#!/usr/bin/env python3
"""Build the small CJK font subsets used by the Master Mahjong client.

The tile faces and the scene signs need about a hundred Chinese characters.
Shipping full CJK fonts (10+ MB) is not an option, so this script takes the
split woff2 files of the Fontsource packages (OFL licensed), keeps only the
characters listed in CHARS and writes one small woff2 per font plus the
@font-face rules (web/css/fonts.css is written by hand from its output).

Usage:
  npm pack @fontsource/ma-shan-zheng @fontsource/noto-serif-sc
  (extract both), then
  python3 -I tools/build_fonts.py <ma-shan-zheng/package/files> <noto-serif-sc/package/files> web/fonts
Requires: pip install fonttools brotli
"""
import glob, os, sys
from fontTools.ttLib import TTFont
from fontTools import subset

CHARS = (
    "一二三四五六七八九萬万東南西北中發发白梅蘭菊竹春夏秋冬"
    "麻將将大師师雀和胡碰吃槓杠聽听自摸"
    "茶館馆酒吧麵面市場场夜福龍龙鳳凤壽寿喜囍金銀银花園园月光城星樓楼宮宫寺門门"
    "平安吉祥如意魚鱼包子點点心粥飯饭店開开放俱樂乐部食堂香港上海東京京都雲云山水"
    "風风火土木天地人日夜竹林松鶴鹤虎龜龟蓮莲牡丹桃李財财寶宝玉錢钱商行藥药鋪铺"
    "老板娘先生小姐美好的了我你他她們们是不在有這这那來来去高低快慢新舊旧红紅黑金"
)

def build(src_dir, weight, out_path):
    want = set(CHARS)
    found = {}
    for f in sorted(glob.glob(os.path.join(src_dir, f"*-{weight}-normal.woff2"))):
        font = TTFont(f)
        cmap = font.getBestCmap()
        hit = [c for c in want if ord(c) in cmap and c not in found]
        for c in hit:
            found[c] = f
    missing = want - set(found)
    if missing:
        print("missing in", src_dir, "".join(sorted(missing)), file=sys.stderr)
    # group by chunk, subset each chunk, then merge into one file
    by_file = {}
    for c, f in found.items():
        by_file.setdefault(f, []).append(c)
    parts = []
    for i, (f, chars) in enumerate(sorted(by_file.items())):
        opts = subset.Options()
        opts.flavor = "woff2"
        opts.layout_features = ["*"]
        opts.name_IDs = ["*"]
        font = TTFont(f)
        sub = subset.Subsetter(opts)
        sub.populate(text="".join(chars))
        sub.subset(font)
        p = f"{out_path}-{i}.woff2"
        font.flavor = "woff2"
        font.save(p)
        rng = ",".join(f"U+{ord(c):04X}" for c in sorted(chars))
        parts.append((os.path.basename(p), rng, os.path.getsize(p)))
    return parts

if __name__ == "__main__":
    brush, serif, out = sys.argv[1:4]
    os.makedirs(out, exist_ok=True)
    for fam, src, w, base in (("MM Brush", brush, 400, "brush"), ("MM Serif", serif, 700, "serif")):
        for name, rng, size in build(src, w, os.path.join(out, base)):
            print(f"@font-face{{font-family:'{fam}';src:url('../fonts/{name}') format('woff2');font-weight:{w};font-display:block;unicode-range:{rng};}} /* {size} bytes */")
