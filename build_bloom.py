"""Costruisce il bloom filter Hagezi NRD per il Worker Cloudflare.

Viene eseguito da GitHub Actions ogni 6 ore (o a mano) e il risultato viene
caricato nella KV binding NRD_BLOOM con chiave "bloom".

Il filtro contiene solo domini appena registrati con parole chiave adult/cam,
cosi' non blocca tutti i nuovi domini legittimi.
"""

import base64
import re
import urllib.request
from pathlib import Path

BANDS = [
    "nrd7", "nrd14-8", "nrd21-15", "nrd28-22", "nrd35-29",
]
BASE = "https://cdn.jsdelivr.net/gh/hagezi/nrd@latest/domains/{}.txt"

WORDS = [
    "goon", "porn", "porno", "sex", "sexo", "xxx", "adult", "nude",
    "escort", "escorts", "hookup", "milf", "bdsm", "fetish", "webcam",
    "horny", "sexy", "erotic", "lingerie", "swinger", "hentai", "futanari",
]
PATTERN = re.compile(r"(?:^|[^a-z])(" + "|".join(WORDS) + r")(?:$|[^a-z])")

SKIP_TLDS = (".xxx", ".porn", ".sex", ".sexy", ".adult", ".cams", ".cam")
SKIP_SUBSTRINGS = ("gooned.", "scashwl.com", "stsebo.com")

SEEDS = [2166136261, 2654435761, 2246822519]
BIT_SIZE = 1 << 22  # 4.194.304 bit = 512 KiB


def fnv1a(value: str, seed: int) -> int:
    h = seed & 0xFFFFFFFF
    for byte in value.encode("ascii", "ignore"):
        h ^= byte
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def main() -> None:
    domains = set()
    for band in BANDS:
        url = BASE.format(band)
        print(f"Scarico {url}")
        with urllib.request.urlopen(url, timeout=90) as response:
            for raw in response.read().decode("utf-8", errors="ignore").splitlines():
                domain = raw.strip().lower()
                if not domain or domain.startswith("#"):
                    continue
                if any(domain.endswith(tld) for tld in SKIP_TLDS):
                    continue
                if any(s in domain for s in SKIP_SUBSTRINGS):
                    continue
                if PATTERN.search(domain):
                    domains.add(domain)
        print(f"  totale cumulativo: {len(domains)}")

    bloom = bytearray(BIT_SIZE // 8)
    for domain in domains:
        for seed in SEEDS:
            bit = fnv1a(domain, seed) % BIT_SIZE
            bloom[bit >> 3] |= 1 << (bit & 7)

    output = Path("nrd_bloom.b64")
    output.write_text(base64.b64encode(bytes(bloom)).decode("ascii") + "\n")
    print(
        f"Scritti {len(domains)} domini in {output} "
        f"({len(bloom)} byte, base64 {output.stat().st_size} byte)"
    )


if __name__ == "__main__":
    main()
