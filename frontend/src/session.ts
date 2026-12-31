import { storage } from "@/src/utils/storage";

export const LEVELS = [
  { value: 1, name: "Primer", blurb: "Common knowledge, still worth knowing" },
  { value: 2, name: "Foundation", blurb: "A curious graduate's grasp" },
  { value: 3, name: "Collegiate", blurb: "Educated undergraduate breadth" },
  { value: 4, name: "Honors", blurb: "A strong liberal-arts reader" },
  { value: 5, name: "Scholar", blurb: "Final-round depth, no minutiae" },
];
export const levelName = (n: number) => LEVELS.find((l) => l.value === n)?.name ?? "";

export type Setup = {
  mode: "finite" | "endless";
  length: number;
  categories: string[]; // empty = all
  level: number | null; // null = random
};
export const DEFAULT_SETUP: Setup = { mode: "finite", length: 10, categories: [], level: null };

export type AnswerRecord = {
  qid: string;
  question: string;
  category: string;
  level: number;
  response: string;
  answer: string;
  correct: boolean;
  assisted: boolean;
  points: number;
  possible: number;
};

export type Session = { id: string; date: string; setup: Setup; records: AnswerRecord[] };

export function tally(records: AnswerRecord[]) {
  const t = { total: 0, correct: 0, earned: 0, possible: 0, assisted: 0, unassisted: 0, assistedCorrect: 0, unassistedCorrect: 0 };
  for (const r of records) {
    t.total += 1;
    t.possible += r.possible;
    t.earned += r.points;
    if (r.correct) t.correct += 1;
    if (r.assisted) {
      t.assisted += 1;
      if (r.correct) t.assistedCorrect += 1;
    } else {
      t.unassisted += 1;
      if (r.correct) t.unassistedCorrect += 1;
    }
  }
  return t;
}

export const fmtPts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

const HISTORY_KEY = "scholar_history_v1";
const SETUP_KEY = "scholar_setup_v1";
const DEVICE_KEY = "scholar_device_id";

export async function loadHistory(): Promise<Session[]> {
  const raw = await storage.getItem(HISTORY_KEY, "[]");
  try {
    return JSON.parse(raw ?? "[]") as Session[];
  } catch {
    return [];
  }
}

export async function saveSession(s: Session) {
  const all = await loadHistory();
  await storage.setItem(HISTORY_KEY, JSON.stringify([s, ...all.filter((x) => x.id !== s.id)].slice(0, 300)));
}

export async function getSession(id: string) {
  return (await loadHistory()).find((s) => s.id === id) ?? null;
}

export async function clearHistory() {
  await storage.removeItem(HISTORY_KEY);
}

export async function loadSetup(): Promise<Setup> {
  const raw = await storage.getItem(SETUP_KEY, "");
  try {
    return raw ? { ...DEFAULT_SETUP, ...(JSON.parse(raw) as Setup) } : DEFAULT_SETUP;
  } catch {
    return DEFAULT_SETUP;
  }
}

export async function saveSetup(s: Setup) {
  await storage.setItem(SETUP_KEY, JSON.stringify(s));
}

export async function getDeviceId(): Promise<string> {
  const existing = await storage.getItem(DEVICE_KEY, "");
  if (existing) return existing;
  const id = `dev_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  await storage.setItem(DEVICE_KEY, id);
  return id;
}

export function setupToParams(s: Setup) {
  return { mode: s.mode, length: String(s.length), cats: s.categories.join(","), level: s.level ? String(s.level) : "random" };
}

export function paramsToSetup(p: { mode?: string; length?: string; cats?: string; level?: string }): Setup {
  return {
    mode: p.mode === "endless" ? "endless" : "finite",
    length: Number(p.length) || 10,
    categories: p.cats ? p.cats.split(",").filter(Boolean) : [],
    level: p.level && p.level !== "random" ? Number(p.level) : null,
  };
}
