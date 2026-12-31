# Scholar Trivia backend API regression tests (categories, next, choices, answer grading, reset, bank)
import hashlib
import uuid

import pytest
import requests

from tests.conftest import api_url

T = 60


def sid(category, q):
    return "s_" + hashlib.sha1(f"{category}|{q}".encode()).hexdigest()[:14]


ORWELL = sid("literature", "Who wrote the novel '1984'?")
ZODIAC = sid("astrology", "How many signs are in the Western zodiac?")
WASHINGTON = sid("history", "Who was the first President of the United States?")
CHURCHILL = sid("history", "Which British prime minister led the country through most of World War II?")


def dev():
    return "TEST_" + uuid.uuid4().hex[:12]


def nxt(device, cats=None, level=None, exclude=None):
    r = requests.post(api_url("/questions/next"), json={"device_id": device, "categories": cats or [],
                                                        "level": level, "exclude": exclude or []}, timeout=T)
    assert r.status_code == 200, r.text
    return r.json()


def ans(qid, response, assisted=False):
    r = requests.post(api_url(f"/questions/{qid}/answer"), json={"response": response, "assisted": assisted}, timeout=T)
    assert r.status_code == 200, r.text
    return r.json()


# --- categories
def test_categories():
    r = requests.get(api_url("/categories"), timeout=T)
    assert r.status_code == 200
    data = r.json()
    assert len(data) == 20
    assert all("key" in c and "label" in c for c in data)


# --- next question
def test_next_no_answer_leak_and_shape():
    device = dev()
    d = nxt(device, ["literature"], 2)
    requests.post(api_url("/progress/reset"), json={"device_id": device}, timeout=T)
    assert d["exhausted"] is False
    q = d["question"]
    assert set(q.keys()) == {"id", "category", "level", "question"}
    assert q["category"] == "literature" and q["level"] == 2


def test_next_multi_category_filter():
    device = dev()
    for _ in range(5):
        d = nxt(device, ["art", "music"], None)
        assert d["question"]["category"] in ("art", "music")
    requests.post(api_url("/progress/reset"), json={"device_id": device}, timeout=T)


def test_next_never_repeats_and_exhausts():
    stats = requests.get(api_url("/bank/stats"), timeout=T).json()
    cells = [(c["key"], int(l), n) for c in stats["categories"] for l, n in c["levels"].items() if n > 0]
    cat, lvl, n = min(cells, key=lambda x: x[2])
    device = dev()
    ids = []
    for _ in range(n + 5):
        d = nxt(device, [cat], lvl)
        if d["exhausted"]:
            break
        ids.append(d["question"]["id"])
    assert len(ids) == len(set(ids)), "repeat question for same device"
    assert len(ids) >= n
    assert nxt(device, [cat], lvl)["exhausted"] is True
    # reset brings them back
    r = requests.post(api_url("/progress/reset"), json={"device_id": device, "categories": [cat], "level": lvl}, timeout=T)
    assert r.status_code == 200 and r.json()["cleared"] == len(ids)
    assert nxt(device, [cat], lvl)["exhausted"] is False
    requests.post(api_url("/progress/reset"), json={"device_id": device}, timeout=T)


def test_next_invalid_device_422():
    r = requests.post(api_url("/questions/next"), json={"device_id": "ab"}, timeout=T)
    assert r.status_code == 422


def test_next_invalid_level_422():
    r = requests.post(api_url("/questions/next"), json={"device_id": dev(), "level": 9}, timeout=T)
    assert r.status_code == 422


# --- choices
def test_choices_four_including_answer():
    r = requests.get(api_url(f"/questions/{ORWELL}/choices"), timeout=T)
    assert r.status_code == 200
    ch = r.json()["choices"]
    assert len(ch) == 4 and "George Orwell" in ch and len(set(ch)) == 4


def test_choices_shuffled():
    orders = {tuple(requests.get(api_url(f"/questions/{ORWELL}/choices"), timeout=T).json()["choices"]) for _ in range(6)}
    assert len(orders) > 1


def test_choices_404():
    assert requests.get(api_url("/questions/nope_x/choices"), timeout=T).status_code == 404


# --- answer grading
def test_answer_exact():
    d = ans(ORWELL, "George Orwell")
    assert d["correct"] and d["method"] == "exact" and d["points"] == 2 and d["possible"] == 2


def test_answer_typo():
    d = ans(ORWELL, "orwel")
    assert d["correct"] is True and d["points"] == 2


def test_answer_alias():
    d = ans(ORWELL, "Eric Arthur Blair")
    assert d["correct"] is True


def test_answer_numeric_word():
    d = ans(ZODIAC, "twelve")
    assert d["correct"] is True and d["points"] == 1


def test_answer_wrong():
    d = ans(ORWELL, "Aldous Huxley")
    assert d["correct"] is False and d["points"] == 0 and d["answer"] == "George Orwell"


def test_answer_assisted_half():
    d = ans(CHURCHILL, "Winston Churchill", assisted=True)
    assert d["correct"] and d["points"] == 1 and d["method"] == "choice"
    d2 = ans(CHURCHILL, "Neville Chamberlain", assisted=True)
    assert d2["correct"] is False and d2["points"] == 0


def test_answer_close_call_surname():
    d = ans(WASHINGTON, "Washington")
    assert d["method"] in ("ai_review", "lenient"), d
    assert d["correct"] is True and d["points"] == 1


def test_answer_blank():
    d = ans(ORWELL, "")
    assert d["correct"] is False and d["method"] == "blank"


def test_answer_404():
    r = requests.post(api_url("/questions/nope_x/answer"), json={"response": "x"}, timeout=T)
    assert r.status_code == 404


# --- bank
def test_bank_stats():
    device = dev()
    nxt(device, ["science"], None)
    r = requests.get(api_url("/bank/stats"), params={"device_id": device}, timeout=T)
    assert r.status_code == 200
    s = r.json()
    assert s["total"] >= 240 and s["target"] == 25000
    assert set(s["level_totals"].keys()) == {"1", "2", "3", "4", "5"}
    assert len(s["categories"]) == 20
    sci = next(c for c in s["categories"] if c["key"] == "science")
    assert sci["seen"] == 1 and s["seen_total"] == 1
    assert "auto_grow" in s["grower"] and "running" in s["grower"]
    requests.post(api_url("/progress/reset"), json={"device_id": device}, timeout=T)


def test_auto_grow_toggle_and_restore():
    try:
        r = requests.post(api_url("/bank/auto-grow"), json={"enabled": False}, timeout=T)
        assert r.status_code == 200 and r.json()["auto_grow"] is False
        assert requests.get(api_url("/bank/stats"), timeout=T).json()["grower"]["auto_grow"] is False
    finally:
        r = requests.post(api_url("/bank/auto-grow"), json={"enabled": True}, timeout=T)
    assert r.json()["auto_grow"] is True
    assert requests.get(api_url("/bank/stats"), timeout=T).json()["grower"]["auto_grow"] is True


def test_replenish():
    r = requests.post(api_url("/bank/replenish"), json={"categories": ["sports"], "level": 3}, timeout=T)
    assert r.status_code == 200 and isinstance(r.json()["queued"], int)
