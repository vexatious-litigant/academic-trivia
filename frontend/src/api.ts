const BASE = `${process.env.EXPO_PUBLIC_BACKEND_URL}/api`;

export type Category = { key: string; label: string };
export type PublicQuestion = { id: string; category: string; level: number; question: string };
export type NextResult = { exhausted: boolean; question?: PublicQuestion; remaining_in_category?: number };
export type AnswerResult = {
  correct: boolean;
  answer: string;
  explanation: string;
  method: string;
  points: number;
  possible: number;
  level: number;
};
export type BankStats = {
  total: number;
  target: number;
  ai_written: number;
  seen_total: number;
  level_totals: Record<string, number>;
  categories: { key: string; label: string; total: number; seen: number; levels: Record<string, number> }[];
  grower: {
    running: boolean;
    current: string | null;
    accepted: number;
    rejected: number;
    duplicates: number;
    batches: number;
    last_error: string | null;
    last_batch_at: string | null;
    auto_grow: boolean;
    queued: number;
  };
};

async function request<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`The archive did not respond (${res.status}).`);
  return res.json() as Promise<T>;
}

export const api = {
  categories: () => request<Category[]>("/categories"),
  next: (body: { device_id: string; categories: string[]; level: number | null; exclude: string[] }) =>
    request<NextResult>("/questions/next", body),
  choices: (qid: string) => request<{ choices: string[] }>(`/questions/${qid}/choices`),
  answer: (qid: string, body: { response: string; assisted: boolean }) =>
    request<AnswerResult>(`/questions/${qid}/answer`, body),
  reset: (body: { device_id: string; categories: string[]; level: number | null }) =>
    request<{ cleared: number }>("/progress/reset", body),
  stats: (deviceId: string) => request<BankStats>(`/bank/stats?device_id=${encodeURIComponent(deviceId)}`),
  autoGrow: (enabled: boolean) => request<{ auto_grow: boolean }>("/bank/auto-grow", { enabled }),
  replenish: (categories: string[], level: number | null) =>
    request<{ queued: number }>("/bank/replenish", { categories, level }),
};
