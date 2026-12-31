import asyncio
import logging
import os
import random
from contextlib import suppress
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional

from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from grading import fallback_close, local_grade  # noqa: E402
from grower import LEVEL_WEIGHTS, TARGET_TOTAL, Grower, ask_llm, parse_json, seed_doc  # noqa: E402
from seed_data import CATEGORIES, SEED  # noqa: E402

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

INDEXES: dict[str, list[IndexModel]] = {
    "questions": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("fact_key", ASCENDING)], name="fact_key", unique=True),
        IndexModel([("qnorm", ASCENDING)], name="qnorm", unique=True),
        IndexModel([("anorm", ASCENDING)], name="anorm"),
        IndexModel([("category", ASCENDING), ("level", ASCENDING)], name="cat_level"),
        IndexModel([("category", ASCENDING), ("created_at", DESCENDING)], name="cat_created"),
    ],
    "seen": [
        IndexModel([("device_id", ASCENDING), ("qid", ASCENDING)], name="device_qid", unique=True),
        IndexModel([("device_id", ASCENDING), ("category", ASCENDING), ("level", ASCENDING)], name="device_cat_level"),
    ],
    "settings": [IndexModel([("key", ASCENDING)], name="key", unique=True)],
}

CATEGORY_KEYS = [k for k, _, _ in CATEGORIES]
PUBLIC = {"_id": 0, "id": 1, "category": 1, "level": 1, "question": 1}

app = FastAPI()
api = APIRouter(prefix="/api")
grower = Grower(db)


@app.get("/health", include_in_schema=False)
@app.head("/health", include_in_schema=False)
async def health():
    return {"status": "ok"}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


async def seed_bank() -> None:
    for category, items in SEED.items():
        for item in items:
            doc = seed_doc(category, item)
            try:
                await db.questions.update_one({"id": doc["id"]}, {"$set": doc}, upsert=True)
            except Exception as exc:
                logger.warning("seed skip %s: %s", doc["id"], exc)


# ---------- models ----------
class NextRequest(BaseModel):
    device_id: str = Field(min_length=4, max_length=80)
    categories: List[str] = []
    level: Optional[int] = Field(default=None, ge=1, le=5)  # None = random
    exclude: List[str] = []


class AnswerRequest(BaseModel):
    response: str = Field(default="", max_length=300)
    assisted: bool = False


class ResetRequest(BaseModel):
    device_id: str = Field(min_length=4, max_length=80)
    categories: List[str] = []
    level: Optional[int] = Field(default=None, ge=1, le=5)


class ToggleRequest(BaseModel):
    enabled: bool


class ReplenishRequest(BaseModel):
    categories: List[str] = []
    level: Optional[int] = Field(default=None, ge=1, le=5)


def clean_categories(cats: List[str]) -> List[str]:
    return [c for c in cats if c in CATEGORY_KEYS]


def weighted_level() -> int:
    return random.choices(list(LEVEL_WEIGHTS), weights=list(LEVEL_WEIGHTS.values()))[0]


# ---------- routes ----------
@api.get("/")
async def root():
    return {"app": "Scholar Trivia"}


@api.get("/categories")
async def categories():
    return [{"key": k, "label": label} for k, label, _ in CATEGORIES]


@api.post("/questions/next")
async def next_question(req: NextRequest):
    cats = clean_categories(req.categories)
    seen_ids = await db.seen.distinct("qid", {"device_id": req.device_id})
    base = {"id": {"$nin": list(set(seen_ids) | set(req.exclude))}}
    if cats:
        base["category"] = {"$in": cats}

    levels_to_try = [req.level] if req.level else [weighted_level(), None]
    doc = None
    for lvl in levels_to_try:
        match = dict(base, **({"level": lvl} if lvl else {}))
        found = await db.questions.aggregate([{"$match": match}, {"$sample": {"size": 1}}, {"$project": PUBLIC}]).to_list(1)
        if found:
            doc = found[0]
            break

    if not doc:
        for c in (cats or random.sample(CATEGORY_KEYS, 3)):
            grower.request(c, req.level or weighted_level())
        return {"exhausted": True}

    await db.seen.update_one(
        {"device_id": req.device_id, "qid": doc["id"]},
        {"$setOnInsert": {"category": doc["category"], "level": doc["level"],
                          "at": datetime.now(timezone.utc).isoformat()}},
        upsert=True,
    )
    cell = dict(base, category=doc["category"])
    if req.level:
        cell["level"] = req.level
    remaining = await db.questions.count_documents(cell)
    if remaining < 25:
        grower.request(doc["category"], req.level or doc["level"])
    return {"exhausted": False, "question": doc, "remaining_in_category": max(remaining - 1, 0)}


@api.get("/questions/{qid}/choices")
async def choices(qid: str):
    doc = await db.questions.find_one({"id": qid}, {"_id": 0, "answer": 1, "distractors": 1})
    if not doc:
        raise HTTPException(404, "Question not found")
    options = [doc["answer"], *doc["distractors"][:3]]
    random.shuffle(options)
    return {"choices": options}


async def ai_review(question: str, answer: str, aliases: list[str], response: str) -> Optional[bool]:
    system = "You grade quiz answers fairly. Output strict JSON only."
    prompt = f"""Question: {question}
Official answer: {answer}
Also accepted: {", ".join(aliases) or "-"}
Player typed: {response}

Mark correct if the player clearly means the same specific answer (misspellings, missing first names, word order, minor extra words are fine). Mark incorrect if it names a different person/place/thing, is vaguer than required, or hedges between options.
Return {{"correct": true|false}}"""
    try:
        raw = await ask_llm(system, prompt, timeout=25)
        return bool(parse_json(raw, "{", "}").get("correct"))
    except Exception as exc:
        logger.warning("ai review unavailable: %s", exc)
        return None


@api.post("/questions/{qid}/answer")
async def answer(qid: str, req: AnswerRequest):
    doc = await db.questions.find_one({"id": qid}, {"_id": 0})
    if not doc:
        raise HTTPException(404, "Question not found")
    level = doc["level"]
    if req.assisted:
        correct = req.response.strip() == doc["answer"]
        method = "choice"
    else:
        verdict, method = local_grade(req.response, doc["answer"], doc.get("aliases", []))
        correct = verdict == "correct"
        if verdict == "close":
            judged = await ai_review(doc["question"], doc["answer"], doc.get("aliases", []), req.response)
            if judged is None:
                correct, method = fallback_close(method), "lenient"
            else:
                correct, method = judged, "ai_review"
    points = (level / 2 if req.assisted else level) if correct else 0
    return {
        "correct": correct,
        "answer": doc["answer"],
        "explanation": doc.get("explanation", ""),
        "method": method,
        "points": points,
        "possible": level,
        "level": level,
    }


@api.post("/progress/reset")
async def reset_progress(req: ResetRequest):
    q = {"device_id": req.device_id}
    cats = clean_categories(req.categories)
    if cats:
        q["category"] = {"$in": cats}
    if req.level:
        q["level"] = req.level
    res = await db.seen.delete_many(q)
    return {"cleared": res.deleted_count}


@api.get("/bank/stats")
async def bank_stats(device_id: Optional[str] = None):
    counts = await grower.cell_counts()
    seen_rows = []
    if device_id:
        seen_rows = await db.seen.aggregate([
            {"$match": {"device_id": device_id}},
            {"$group": {"_id": "$category", "n": {"$sum": 1}}},
        ]).to_list(100)
    seen = {r["_id"]: r["n"] for r in seen_rows}
    cats = []
    for key, label, _ in CATEGORIES:
        levels = {str(lvl): counts.get((key, lvl), 0) for lvl in range(1, 6)}
        cats.append({"key": key, "label": label, "total": sum(levels.values()), "levels": levels, "seen": seen.get(key, 0)})
    level_totals = {str(lvl): sum(counts.get((k, lvl), 0) for k in CATEGORY_KEYS) for lvl in range(1, 6)}
    ai_count = await db.questions.count_documents({"source": "ai"})
    return {
        "total": sum(counts.values()),
        "target": TARGET_TOTAL,
        "ai_written": ai_count,
        "level_totals": level_totals,
        "categories": cats,
        "seen_total": sum(seen.values()),
        "grower": {**grower.state, "auto_grow": await grower.auto_grow(), "queued": len(grower.queue)},
    }


@api.post("/bank/auto-grow")
async def set_auto_grow(req: ToggleRequest):
    await db.settings.update_one({"key": "auto_grow"}, {"$set": {"value": req.enabled}}, upsert=True)
    if req.enabled:
        grower.wake.set()
    return {"auto_grow": req.enabled}


@api.post("/bank/replenish")
async def replenish(req: ReplenishRequest):
    cats = clean_categories(req.categories) or random.sample(CATEGORY_KEYS, 2)
    for c in cats[:6]:
        grower.request(c, req.level or random.choice([2, 3, 4]))
    return {"queued": len(grower.queue)}


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.on_event("startup")
async def startup():
    await ensure_indexes()
    await seed_bank()
    app.state.grower_task = asyncio.create_task(grower.run())


@app.on_event("shutdown")
async def shutdown():
    app.state.grower_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.grower_task
    client.close()
