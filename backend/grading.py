import difflib
import re
import unicodedata

NUMBERS = {
    "zero": "0", "one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6",
    "seven": "7", "eight": "8", "nine": "9", "ten": "10", "eleven": "11", "twelve": "12",
    "thirteen": "13", "twenty": "20", "hundred": "100",
}
LEADING = {"the", "a", "an"}
GENERIC_TAILS = {
    "river", "mountains", "mountain", "prize", "award", "medal", "reaction", "theorem", "journalism",
    "dynasty", "sea", "lake", "open", "wave", "minor", "major", "papers", "gala", "of", "and", "or",
    "press", "post", "rna", "horizon", "war", "peace", "age",
}


def normalize(text: str) -> str:
    s = unicodedata.normalize("NFKD", text or "")
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = s.replace("’", "").replace("'", "").replace("&", " and ")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    words = [NUMBERS.get(w, w) for w in s.split()]
    while len(words) > 1 and words[0] in LEADING:
        words = words[1:]
    return " ".join(words)


def tokens(text: str) -> set[str]:
    return {w for w in normalize(text).split() if len(w) > 2 and w not in LEADING}


def jaccard(a: str, b: str) -> float:
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def _ratio(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, a, b).ratio()


def _typo_ok(r: str, c: str) -> bool:
    if c.isdigit() or r.isdigit():
        return False
    n = len(c.replace(" ", ""))
    if n <= 3:
        return False
    ratio = _ratio(r, c)
    return ratio >= (0.75 if n <= 5 else 0.84)


def local_grade(response: str, answer: str, aliases: list[str]) -> tuple[str, str]:
    """Returns (verdict, method): verdict in correct | close | incorrect."""
    r = normalize(response)
    if not r:
        return "incorrect", "blank"
    cands = [c for c in (normalize(x) for x in [answer, *aliases]) if c]
    for c in cands:
        if r == c or r.replace(" ", "") == c.replace(" ", ""):
            return "correct", "exact"
    for c in cands:
        if _typo_ok(r, c):
            return "correct", "spelling"
    # close-call signals, sent to AI review
    for c in cands:
        parts = c.split()
        if len(parts) >= 2 and parts[-1] not in GENERIC_TAILS and len(parts[-1]) >= 4 and _ratio(r, parts[-1]) >= 0.85:
            return "close", "surname"
        if c.isdigit() or r.isdigit():
            if c.isdigit() and c in r.split() and len(r.split()) <= 4:
                return "close", "partial"
            continue
        if _ratio(r, c) >= 0.6:
            return "close", "near"
        if len(r) >= 4 and (r in c or c in r):
            return "close", "partial"
        if jaccard(r, c) >= 0.5:
            return "close", "overlap"
    return "incorrect", "mismatch"


def fallback_close(method: str) -> bool:
    """Decision for a close call when AI review is unavailable."""
    return method in ("surname", "partial")
