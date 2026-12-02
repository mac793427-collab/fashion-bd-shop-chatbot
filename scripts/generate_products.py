#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generate data/products.json from the shop's product list markdown:
  ~/workspace/user/files/fashion-bd-shop-products.md

Usage:
  python3 scripts/generate_products.py

Output: data/products.json — one object per product:
  { id, name, sale, market, category, sizes, colours,
    website (blogspot product page, when known), facebook, keywords }
"""
import json
import re
import sys
from pathlib import Path

SRC = Path.home() / "workspace/user/files/fashion-bd-shop-products.md"
OUT = Path(__file__).resolve().parent.parent / "data" / "products.json"

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")


def to_num(s):
    return int(s.translate(BN_DIGITS).replace(",", "").strip())


# English keywords so customers can also write in English.
EN_MAP = {
    "ঘড়ি": ["watch"],
    "শাড়ি": ["saree", "sari"],
    "থ্রি-পিস": ["three piece", "3 piece", "threepiece"],
    "থ্রি": ["three piece", "3 piece"],
    "পিস": [],
    "বোরকা": ["burqa", "borka"],
    "শাল": ["shawl"],
    "ব্যাগ": ["bag"],
    "জ্যাকেট": ["jacket"],
    "হুডি": ["hoodie"],
    "গাউন": ["gown"],
    "জুতা": ["shoe"],
    "শু": ["shoe"],
    "ক্রিম": ["cream"],
    "ফ্যান": ["fan"],
    "ছাতা": ["umbrella"],
    "ড্রায়ার": ["dryer", "hair dryer"],
    "ফ্লাস্ক": ["flask"],
    "ব্রাশ": ["brush"],
    "জেল": ["gel"],
    "ম্যাসাজার": ["massager"],
    "পারফিউম": ["perfume"],
    "ডেনিম": ["denim"],
    "কাঁথা": ["kantha", "quilt"],
    "গারারা": ["garara"],
    "প্যান্ট": ["pant"],
    "টপস": ["tops"],
    "স্কার্ট": ["skirt"],
    "কামিজ": ["kamiz", "kameez"],
    "সালোয়ার": ["salwar"],
    "ওড়না": ["orna", "dupatta"],
    "জুয়েলারি": ["jewellery", "jewelry"],
    "গহনা": ["jewellery", "jewelry"],
    "নেকলেস": ["necklace"],
    "ব্রেসলেট": ["bracelet"],
    "আংটি": ["ring"],
    "চুড়ি": ["bangle"],
    "বেবি": ["baby"],
    "কিডস": ["kids"],
    "ড্রেস": ["dress"],
    "স্লিপিং": ["sleeping"],
    "পার্টি": ["party"],
    "কটন": ["cotton"],
    "সিল্ক": ["silk"],
    "জর্জেট": ["georgette"],
    "লেদার": ["leather"],
    "পার্স": ["purse"],
    "কুশন": ["cushion"],
    "ফাউন্ডেশন": ["foundation"],
    "লাইটিং": ["light", "lighting"],
    "এলইডি": ["led"],
    "ওয়াচ": ["watch"],
    "কাপল": ["couple"],
    "জ্যাকেট": ["jacket"],
    "ওভারকোট": ["overcoat"],
    "শার্ট": ["shirt"],
    "পাঞ্জাবি": ["panjabi"],
    "হিজাব": ["hijab"],
    "নিকাব": ["niqab"],
    "ব্লাউজ": ["blouse"],
    "ক্রপটপ": ["croptop"],
    "স্মকিং": ["smocking"],
    "এমব্রয়ডারি": ["embroidery"],
    "প্রিন্ট": ["print"],
    "ডিজিটাল": ["digital"],
    "গিফট": ["gift"],
    "বক্স": ["box"],
}

STOPWORDS = {
    "প্রিমিয়াম", "প্রিমিয়াম", "স্টাইলিশ", "এক্সক্লুসিভ", "নতুন", "কালেকশন",
    "স্পেশাল", "লেডিস", "মেয়েদের", "স্টাইল", "ডিজাইন", "সুন্দর", "আকর্ষণীয়",
    "আকর্ষণীয়", "ফ্যাশন", "ট্রেন্ডি", "লাক্সারি", "রয়্যাল", "এলিগেন্ট",
    "নজরকাড়া", "নজরকাড়া", "গর্জিয়াস", "গর্জিয়াস", "অভিজাত", "রুচিশীলতা",
    "অনন্য", "সংমিশ্রণ", "আপনার", "জন্য", "নিয়ে", "আসুন", "স্বপ্নের", "মতো",
    "ছোট্ট", "রাজকন্যার", "কাঙ্ক্ষিত", "ভালোবাসার", "নিখুঁত", "জুটি", "সঙ্গী",
    "প্রতিটি", "মুহূর্তের", "ও", "এর", "এই", "টি", "টা", "সেমি-স্টিচড",
    "সেমি", "স্টিচড", "রেডিমেড", "ফুল", "সেট", "কম্বো", "প্যাক", "ইন",
    "দিয়ে", "করা", "কাজের", "উইথ", "ব্লাউজ", "পিসসহ", "ম্যাচিং",
}


def clean_name(raw):
    # Remove emoji / pictographs and stray punctuation at the ends.
    name = re.sub(r"[\U0001F000-\U0001FAFF\u2300-\u27BF\u2B00-\u2BFF\uFE0F\u200d]+", " ", raw)
    name = name.replace("❣️", " ").replace("💖", " ")
    name = re.sub(r"\s+", " ", name).strip(" –—-?!.।")
    return name.strip()


def tokens(name):
    parts = re.split(r"[\s,।/()\-–—]+", name)
    out = []
    for p in parts:
        p = p.strip("!?.,")
        if len(p) >= 2 and p not in STOPWORDS:
            out.append(p)
    return out


def parse_block(block):
    """One numbered entry (may span 2 lines: name line + URL line)."""
    lines = [ln.strip() for ln in block.strip().splitlines() if ln.strip()]
    if not lines:
        return None
    first = lines[0]
    m = re.match(r"^(\d+)\.\s+(.*)$", first)
    if not m:
        return None
    pid, rest = int(m.group(1)), m.group(2)

    # The name and the price are separated by " — " (em dash).
    if " — " in rest:
        name_raw, details = rest.split(" — ", 1)
    else:
        name_raw, details = rest, ""
    name = clean_name(name_raw)

    sale_m = re.search(r"([০-৯\d,]+)\s*টাকা", details)
    sale = to_num(sale_m.group(1)) if sale_m else None
    market_m = re.search(r"\((?:বাজারমূল্য|নিয়মিত)\s*([০-৯\d,]+)\s*টাকা\)", details)
    market = to_num(market_m.group(1)) if market_m else None

    cat_m = re.search(r"ক্যাটাগরি\s+([^,(]+)", details)
    category = cat_m.group(1).strip() if cat_m else None

    size_m = re.search(r"সাইজ\s+(.+?)(?:, রং|, স্টক|, যোগ করা|$)", details)
    sizes = size_m.group(1).strip() if size_m else None
    if sizes:
        sizes = re.sub(r"\s+", " ", sizes).strip(" ,")

    col_m = re.search(r"রং\s+(.+?)(?:, স্টক|, যোগ করা|$)", details)
    colours = col_m.group(1).strip() if col_m else None
    if colours:
        colours = re.sub(r"\s+", " ", colours).strip(" ,")

    website = None
    facebook = None
    for ln in lines:
        for url in re.findall(r"https?://\S+", ln):
            url = url.rstrip(").,")
            if "blogspot.com" in url:
                website = url
            elif "facebook.com" in url:
                facebook = url

    kws = tokens(name)
    if category:
        kws += tokens(category)
    en = []
    for t in tokens(name) + tokens(category or ""):
        en += EN_MAP.get(t, [])
    keywords = sorted(set(kws + en))

    return {
        "id": pid,
        "name": name,
        "sale": sale,
        "market": market,
        "category": category,
        "sizes": sizes,
        "colours": colours,
        "website": website,
        "facebook": facebook,
        "keywords": keywords,
    }


def main():
    text = SRC.read_text(encoding="utf-8")
    # Split on lines starting with "N. "
    parts = re.split(r"(?m)^(?=\d+\.\s)", text)
    products = []
    for part in parts:
        p = parse_block(part)
        if p:
            products.append(p)
    products.sort(key=lambda x: x["id"])

    missing = [p["id"] for p in products if p["sale"] is None]
    if missing:
        print(f"WARNING: no sale price parsed for ids {missing}", file=sys.stderr)
    dupes = {}
    for p in products:
        dupes.setdefault(p["name"], []).append(p["id"])
    for name, ids in dupes.items():
        if len(ids) > 1:
            print(f"NOTE: duplicate name {name!r} -> ids {ids} (kept separate; bot asks which one)")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(products, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(products)} products to {OUT}")


if __name__ == "__main__":
    main()
