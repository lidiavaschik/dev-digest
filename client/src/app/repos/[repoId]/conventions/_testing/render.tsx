/* Test-only helpers for the Conventions route: providers, fixtures and a routed
   fetch mock. Imported only from *.test.tsx files. */
import React from "react";
import { render, type RenderResult } from "@testing-library/react";
import { vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ConventionCandidate, ConventionScan, ConventionSkillDraft, Skill } from "@devdigest/shared";
import conventions from "../../../../../../messages/en/conventions.json";
import skills from "../../../../../../messages/en/skills.json";
import { ToastProvider } from "@/lib/toast";

export function makeCandidate(o: Partial<ConventionCandidate> = {}): ConventionCandidate {
  return {
    id: "c1",
    rule: "Always use async/await instead of .then() chains",
    rationale: "Keeps error handling in one try/catch.",
    category: "general",
    evidence_path: "src/api/users.ts",
    evidence_line: 23,
    evidence_snippet: "const user = await db.users.find(id);",
    confidence: 0.91,
    accepted: false,
    status: "pending",
    created_at: "2026-10-13T10:00:00.000Z",
    skill: null,
    ...o,
  };
}

export function makeScan(o: Partial<ConventionScan> = {}): ConventionScan {
  return {
    id: "s1",
    status: "done",
    sampled_files: ["package.json", "src/api/users.ts"],
    proposed: 3,
    dropped_ungrounded: 1,
    dropped_duplicate: 0,
    model: "deepseek/deepseek-v4-flash",
    cost_usd: 0.001,
    error: null,
    created_at: "2026-10-13T10:00:00.000Z",
    finished_at: "2026-10-13T10:00:20.000Z",
    ...o,
  };
}

export function makeDraft(o: Partial<ConventionSkillDraft> = {}): ConventionSkillDraft {
  return {
    name: "repo-conventions",
    description: "When reviewing a change to acme/payments-api, flag code that breaks one of its 1 house convention.",
    type: "convention",
    body: "# repo-conventions\n\n## always-use-asyncawait\nAlways use async/await.",
    candidate_ids: ["c1"],
    existing_skill_id: null,
    existing_version: null,
    ...o,
  };
}

export function makeSkill(o: Partial<Skill> = {}): Skill {
  return {
    id: "sk1",
    name: "repo-conventions",
    description: "",
    type: "convention",
    source: "extracted",
    body: "# x",
    enabled: true,
    version: 1,
    evidence_files: null,
    tokens: 3,
    agent_count: 1,
    updated_at: "2026-10-13T10:00:00.000Z",
    ...o,
  };
}

export type ProvidersRenderResult = RenderResult & { qc: QueryClient };

export function renderWithProviders(ui: React.ReactElement): ProvidersRenderResult {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ conventions, skills }} timeZone="UTC">
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return { ...utils, qc };
}

/** A handler returns plain data (→ 200 JSON) or a ready Response. */
type Handler = (body: unknown) => unknown;

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

export function apiErrorResponse(status: number, code: string, message: string): Response {
  return jsonResponse({ error: { code, message } }, status);
}

/** Stub global fetch; routes by "METHOD /path". Unmatched calls reject loudly. */
export function mockFetch(handlers: Record<string, Handler>) {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const key = `${(init?.method ?? "GET").toUpperCase()} ${url.pathname}`;
    const h = handlers[key];
    if (!h) throw new Error(`unmocked fetch: ${key}`);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    const out = h(body);
    return out instanceof Response ? out : jsonResponse(out);
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

/** Parsed JSON bodies of every call to `METHOD /path`. */
export function callBodies(spy: ReturnType<typeof mockFetch>, method: string, path: string): unknown[] {
  return spy.mock.calls
    .filter(([input, init]) => (init?.method ?? "GET") === method && new URL(String(input)).pathname === path)
    .map(([, init]) => (typeof init?.body === "string" ? JSON.parse(init.body) : undefined));
}
