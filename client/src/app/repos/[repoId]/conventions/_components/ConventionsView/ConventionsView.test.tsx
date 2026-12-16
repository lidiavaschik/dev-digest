import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, cleanup, waitFor, within } from "@testing-library/react";
import type { ConventionsBoard } from "@devdigest/shared";
import { ConventionsView } from "./ConventionsView";
import { callBodies, makeCandidate, makeDraft, makeScan, mockFetch, renderWithProviders } from "../../_testing/render";

vi.mock("@/lib/repo-context", () => ({
  useActiveRepo: () => ({
    activeRepo: { id: "r1", full_name: "acme/payments-api", default_branch: "main" },
  }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BOARD: ConventionsBoard = {
  candidates: [
    makeCandidate({ id: "c1", rule: "Rule one", status: "pending", confidence: 0.9 }),
    makeCandidate({ id: "c2", rule: "Rule two", status: "accepted", accepted: true, confidence: 0.8 }),
    makeCandidate({ id: "c3", rule: "Rule three", status: "accepted", accepted: true, confidence: 0.7 }),
  ],
  last_scan: makeScan(),
};

describe("ConventionsView", () => {
  it("empty repo: runs an extraction, polls the job, then shows the candidates", async () => {
    let board: ConventionsBoard = { candidates: [], last_scan: null };
    let latest: unknown = null;
    const spy = mockFetch({
      "GET /repos/r1/conventions": () => board,
      "GET /repos/r1/conventions/scans/latest": () => latest,
      "POST /repos/r1/conventions/extract": () => {
        latest = makeScan({ status: "running", finished_at: null });
        return latest;
      },
    });
    renderWithProviders(<ConventionsView repoId="r1" />);

    // Header and empty state both offer the first scan.
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Run Scan" })).toHaveLength(2));
    fireEvent.click(screen.getAllByRole("button", { name: "Run Scan" })[0]!);
    expect(await screen.findByText(/Scanning the repository/)).toBeInTheDocument();

    // The job finishes server-side; the next poll flips the scan and refetches the board.
    board = BOARD;
    latest = makeScan();
    expect(await screen.findByText("Rule one", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(callBodies(spy, "POST", "/repos/r1/conventions/extract")).toHaveLength(1);
  });

  it("lands on pending, filters, and accepts optimistically", async () => {
    let board = BOARD;
    const spy = mockFetch({
      "GET /repos/r1/conventions": () => board,
      "GET /repos/r1/conventions/scans/latest": () => makeScan(),
      "PATCH /conventions/c1": () => {
        const c1 = { ...BOARD.candidates[0]!, status: "accepted" as const, accepted: true };
        board = { ...BOARD, candidates: [c1, ...BOARD.candidates.slice(1)] };
        return c1;
      },
    });
    renderWithProviders(<ConventionsView repoId="r1" />);

    expect(await screen.findByText("Rule one")).toBeInTheDocument();
    expect(screen.queryByText("Rule two")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /src\/api\/users\.ts:23/ })).toHaveAttribute(
      "href",
      "https://github.com/acme/payments-api/blob/main/src/api/users.ts#L23",
    );

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    // Nothing left to triage → the board moves on to the accepted rules.
    const card = await screen.findByRole("article", { name: "Rule one" });
    expect(within(card).getByRole("button", { name: "Accepted" })).toBeInTheDocument();
    expect(screen.getByText("Rule three")).toBeInTheDocument();
    expect(callBodies(spy, "PATCH", "/conventions/c1")[0]).toEqual({ status: "accepted" });

    fireEvent.click(screen.getByRole("button", { name: /^Rejected/ }));
    expect(await screen.findByText("Nothing here")).toBeInTheDocument();
  });

  it("a rejected candidate stays out of sight after a reload", async () => {
    mockFetch({
      "GET /repos/r1/conventions": () => ({
        candidates: [
          makeCandidate({ id: "c1", rule: "Kept rule", status: "accepted", accepted: true }),
          makeCandidate({ id: "c2", rule: "Rejected rule", status: "rejected" }),
        ],
        last_scan: makeScan(),
      }),
      "GET /repos/r1/conventions/scans/latest": () => makeScan(),
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    expect(await screen.findByText("Kept rule")).toBeInTheDocument();
    expect(screen.queryByText("Rejected rule")).not.toBeInTheDocument();
  });

  it("opens the Create-skill modal with only the selected accepted candidates", async () => {
    const spy = mockFetch({
      "GET /repos/r1/conventions": () => BOARD,
      "GET /repos/r1/conventions/scans/latest": () => makeScan(),
      "POST /repos/r1/conventions/skill-draft": () => makeDraft({ candidate_ids: ["c3"] }),
      "GET /agents": () => [],
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    await screen.findByText("Rule one");
    expect(screen.getByText("2 of 2 accepted")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Accepted/ }));
    const includes = await screen.findAllByText("Include in skill");
    fireEvent.click(includes[0]!); // drop c2 (highest confidence first)
    expect(screen.getByText("1 of 2 accepted")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(await screen.findByText("Create skill from conventions")).toBeInTheDocument();
    await waitFor(() =>
      expect(callBodies(spy, "POST", "/repos/r1/conventions/skill-draft")[0]).toEqual({ candidate_ids: ["c3"] }),
    );
  });

  it("shows a failed scan's error", async () => {
    mockFetch({
      "GET /repos/r1/conventions": () => ({ candidates: [], last_scan: null }),
      "GET /repos/r1/conventions/scans/latest": () => makeScan({ status: "failed", error: "Nothing to sample" }),
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing to sample");
  });

  it("after the skill is created, Create skill is disabled until something changes", async () => {
    const sk = { id: "sk1", name: "repo-conventions", version: 1 };
    let board: ConventionsBoard = {
      candidates: [
        makeCandidate({ id: "c1", rule: "Rule one", status: "accepted", accepted: true, skill: sk }),
        makeCandidate({ id: "c2", rule: "Rule two", status: "pending" }),
      ],
      last_scan: makeScan(),
    };
    mockFetch({
      "GET /repos/r1/conventions": () => board,
      "GET /repos/r1/conventions/scans/latest": () => makeScan(),
      "PATCH /conventions/c2": () => {
        const c2 = makeCandidate({ id: "c2", rule: "Rule two", status: "accepted", accepted: true });
        board = { ...board, candidates: [board.candidates[0]!, c2] };
        return c2;
      },
    });
    renderWithProviders(<ConventionsView repoId="r1" />);
    expect(await screen.findByText("Already in repo-conventions · v1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create skill" })).toBeDisabled();

    // A newly accepted rule is not in the skill yet → Create skill comes back.
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Create skill" })).toBeEnabled());
    expect(screen.queryByText(/Already in/)).not.toBeInTheDocument();
  });
});
