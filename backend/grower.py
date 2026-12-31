"""AI question writer: generate -> fact-check & recalibrate -> dedupe -> store."""
import asyncio
import hashlib
import json
import logging
import os
import random
import uuid
from datetime import datetime, timezone

from emergentintegrations.llm.chat import LlmChat, UserMessage

from grading import jaccard, normalize
from seed_data import CATEGORIES

log = logging.getLogger("grower")

TARGET_TOTAL = 25000
LEVEL_WEIGHTS = {1: 0.10, 2: 0.25, 3: 0.30, 4: 0.25, 5: 0.10}
BATCH_SIZE = 8
CAT_INFO = {k: (label, desc) for k, label, desc in CATEGORIES}

LEVEL_RUBRIC = """Difficulty scale (calibrated to Jeopardy! breadth, ceiling = a well-read university graduate):
1 Primer - known to most educated adults; still a real fact, never filler or a giveaway. (~Jeopardy $200)
2 Foundation - a curious high-school graduate usually knows it. (~$400)
3 Collegiate - an educated undergraduate likely knows it. (~$600-$800)
4 Honors - a strong liberal-arts graduate or avid enthusiast knows it. (~$1000 / Double Jeopardy)
5 Scholar - hard Double Jeopardy / Final Jeopardy; famous to experts but still reachable for broadly educated people. Never specialist minutiae, obscure dates, or trick wording."""


def _model() -> tuple[str, str]:
    return ("anthropic", "claude-sonnet-5-5")


async def ask_llm(system: str, prompt: str, timeout: float = 150) -> str:
    chat = LlmChat(api_key=os.environ["EMERGENT_LLM_KEY"], session_id=str(uuid.uuid4()), system_message=system)
    chat = chat.with_model(*_model())
    return await asyncio.wait_for(chat.send_message(UserMessage(text=prompt)), timeout=timeout)


def parse_json(text: str, opener: str = "[", closer: str = "]"):
    start = text.find(opener)
    if start < 0:
        raise ValueError("no JSON found in model reply")
    value, _ = json.JSONDecoder().raw_decode(text[start:])
    return value


def make_doc(category: str, level: int, q: str, a: str, aliases: list, distractors: list,
             explanation: str, fact_key: str, source: str, qid: str | None = None) -> dict:
    qnorm = normalize(q)
    return {
        "id": qid or ("q_" + uuid.uuid4().hex[:16]),
        "category": category,
        "level": int(level),
        "question": q.strip(),
        "answer": a.strip(),
        "aliases": [x.strip() for x in aliases if x and x.strip()][:8],
        "distractors": [x.strip() for x in distractors if x and x.strip()][:3],
        "explanation": (explanation or "").strip(),
        "fact_key": fact_key,
        "qnorm": qnorm,
        "anorm": normalize(a),
        "source": source,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }


def seed_doc(category: str, item: tuple) -> dict:
    level, q, a, aliases, distractors = item
    qid = "s_" + hashlib.sha1(f"{category}|{q}".encode()).hexdigest()[:14]
    fact_key = f"{category}|{normalize(a)}|{hashlib.sha1(normalize(q).encode()).hexdigest()[:8]}"
    return make_doc(category, level, q, a, aliases, distractors, "", fact_key, "seed", qid)


class Grower:
    def __init__(self, db):
        self.db = db
        self.queue: list[tuple[str, int]] = []
        self.state = {
            "running": False, "current": None, "accepted": 0, "rejected": 0,
            "duplicates": 0, "batches": 0, "last_error": None, "last_batch_at": None,
        }
        self.wake = asyncio.Event()

    async def auto_grow(self) -> bool:
        doc = await self.db.settings.find_one({"key": "auto_grow"}, {"_id": 0})
        return True if doc is None else bool(doc["value"])

    def request(self, category: str, level: int) -> None:
        if (category, level) not in self.queue and len(self.queue) < 40:
            self.queue.append((category, level))
            self.wake.set()

    async def cell_counts(self) -> dict:
        rows = await self.db.questions.aggregate(
            [{"$group": {"_id": {"c": "$category", "l": "$level"}, "n": {"$sum": 1}}}]
        ).to_list(500)
        return {(r["_id"]["c"], r["_id"]["l"]): r["n"] for r in rows}

    async def pick_cell(self) -> tuple[str, int] | None:
        counts = await self.cell_counts()
        total = sum(counts.values())
        if total >= TARGET_TOTAL:
            return None
        per_cat = TARGET_TOTAL / len(CATEGORIES)
        best, best_gap = None, -1.0
        for key, _, _ in CATEGORIES:
            for lvl, w in LEVEL_WEIGHTS.items():
                target = per_cat * w
                gap = (target - counts.get((key, lvl), 0)) * (1 + random.random() * 0.05)
                if gap > best_gap:
                    best, best_gap = (key, lvl), gap
        return best

    async def run(self) -> None:
        failures = 0
        while True:
            try:
                job = self.queue.pop(0) if self.queue else None
                if job is None and await self.auto_grow():
                    job = await self.pick_cell()
                if job is None:
                    self.wake.clear()
                    try:
                        await asyncio.wait_for(self.wake.wait(), timeout=60)
                    except asyncio.TimeoutError:
                        pass
                    continue
                await self.batch(*job)
                failures = 0
                await asyncio.sleep(4)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # keep the worker alive, back off on repeated failures
                failures += 1
                msg = str(exc)
                self.state["last_error"] = msg[:300]
                log.warning("grower error (%s in a row): %s", failures, msg[:200])
                budget = any(k in msg.lower() for k in ("budget", "spend limit", "402"))
                await asyncio.sleep(1800 if budget else min(30 * 2 ** (failures - 1), 1800))
            finally:
                self.state["running"] = False
                self.state["current"] = None

    async def anchors(self, category: str) -> str:
        lines = []
        for lvl in range(1, 6):
            docs = await self.db.questions.aggregate([
                {"$match": {"category": category, "level": lvl, "source": "seed"}},
                {"$sample": {"size": 1}}, {"$project": {"_id": 0, "question": 1, "answer": 1}},
            ]).to_list(1)
            for d in docs:
                lines.append(f"Level {lvl} anchor: {d['question']} -> {d['answer']}")
        return "\n".join(lines)

    async def batch(self, category: str, level: int) -> None:
        label, desc = CAT_INFO[category]
        self.state.update(running=True, current=f"{label} · level {level}")
        recent = await self.db.questions.find(
            {"category": category}, {"_id": 0, "answer": 1}
        ).sort("created_at", -1).limit(120).to_list(120)
        avoid = sorted({d["answer"] for d in recent})
        anchors = await self.anchors(category)

        system = ("You write original, accurate trivia for an academic quiz app. You are precise, "
                  "globally minded and you output strict JSON only.")
        prompt = f"""Write {BATCH_SIZE} NEW trivia questions.
Category: {label} - {desc}.
Target level: {level}.
{LEVEL_RUBRIC}
{anchors}

Rules:
- Each question tests ONE stable, verifiable fact with exactly one correct answer (2-6 words ideal).
- Emphasize works, ideas and creators; vary regions, eras and sub-topics across the batch (worldwide, not only Anglo-American).
- The answer must not appear in the question. No "which of these", no true/false, no time-sensitive "current" facts.
- Give accepted alternate answers (aliases: spellings, surnames, short forms) when they are equally correct.
- Give exactly 3 plausible but definitely wrong distractors of the same type and similar fame.
- One-sentence explanation adding context.
- fact_key: a short canonical id of the fact, like "author|things fall apart" or "capital|bhutan".
- Do NOT reuse these answers already in the bank: {", ".join(avoid[:120]) or "none"}.

Return a JSON array of objects with keys: question, answer, aliases, distractors, explanation, fact_key."""
        raw = await ask_llm(system, prompt)
        items = [i for i in parse_json(raw) if isinstance(i, dict)]
        items = [i for i in items if i.get("question") and i.get("answer") and len(i.get("distractors") or []) >= 3]
        if not items:
            raise ValueError("generator returned no usable items")

        review = await self.fact_check(label, level, items)
        accepted = rejected = dupes = 0
        for idx, item in enumerate(items):
            verdict = review.get(idx)
            if not verdict or verdict.get("verdict") != "keep":
                rejected += 1
                continue
            new_level = int(verdict.get("level") or level)
            if abs(new_level - level) >= 2 or not 1 <= new_level <= 5:
                rejected += 1  # outlier against the target calibration
                continue
            fk = f"{category}|{normalize(str(item.get('fact_key') or item['answer']))}"
            doc = make_doc(category, new_level, str(item["question"]), str(item["answer"]),
                           [str(x) for x in item.get("aliases") or []],
                           [str(x) for x in item["distractors"]],
                           str(item.get("explanation") or ""), fk, "ai")
            if await self.is_duplicate(doc):
                dupes += 1
                continue
            try:
                await self.db.questions.insert_one(doc)
                accepted += 1
            except Exception:
                dupes += 1
        self.state["accepted"] += accepted
        self.state["rejected"] += rejected
        self.state["duplicates"] += dupes
        self.state["batches"] += 1
        self.state["last_error"] = None
        self.state["last_batch_at"] = datetime.now(timezone.utc).isoformat()
        log.info("batch %s L%s: +%s, rejected %s, dupes %s", category, level, accepted, rejected, dupes)

    async def fact_check(self, label: str, level: int, items: list[dict]) -> dict[int, dict]:
        listing = "\n".join(
            f"{i}. Q: {it['question']} | A: {it['answer']} | also accepted: {', '.join(map(str, it.get('aliases') or [])) or '-'}"
            f" | wrong options: {', '.join(map(str, it['distractors'][:3]))}"
            for i, it in enumerate(items)
        )
        system = "You are a meticulous fact-checker and difficulty calibrator for an academic quiz. Output strict JSON only."
        prompt = f"""Category: {label}. Intended level: {level}.
{LEVEL_RUBRIC}

Check every item below. Mark "drop" if ANY of these apply: the answer is wrong or doubtful; another answer could also be correct and is not listed as accepted; a 'wrong option' could actually be correct; the answer is given away by the question; it is trivial filler; it is specialist minutiae beyond an educated undergraduate; it depends on changing/current facts; it duplicates another item in the list.
Otherwise "keep", and give the level (1-5) you honestly judge it to be.

{listing}

Return a JSON array: [{{"i": index, "verdict": "keep"|"drop", "level": 1-5, "reason": "short"}}]"""
        raw = await ask_llm(system, prompt)
        result = {}
        for row in parse_json(raw):
            if isinstance(row, dict) and isinstance(row.get("i"), int):
                result[row["i"]] = row
        return result

    async def is_duplicate(self, doc: dict) -> bool:
        if await self.db.questions.find_one({"$or": [{"qnorm": doc["qnorm"]}, {"fact_key": doc["fact_key"]}]}, {"_id": 1}):
            return True
        same_answer = await self.db.questions.find(
            {"anorm": doc["anorm"]}, {"_id": 0, "question": 1, "category": 1}
        ).to_list(200)
        for other in same_answer:
            limit = 0.35 if other["category"] == doc["category"] else 0.5
            if jaccard(other["question"], doc["question"]) >= limit:
                return True
        return False
