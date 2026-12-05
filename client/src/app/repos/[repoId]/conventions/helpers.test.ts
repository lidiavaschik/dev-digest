import { describe, it, expect } from "vitest";
import { acceptedIds, confidenceColor, countByStatus, defaultFilter, evidenceLabel, filterCandidates, selectedIds, upToDateSkill } from "./helpers";
import { makeCandidate } from "./_testing/render";

const board = [
  makeCandidate({ id: "a", status: "pending", confidence: 0.6 }),
  makeCandidate({ id: "b", status: "accepted", confidence: 0.9 }),
  makeCandidate({ id: "c", status: "rejected", confidence: 0.7 }),
  makeCandidate({ id: "d", status: "accepted", confidence: 0.8 }),
];

describe("conventions helpers", () => {
  it("filters by status, highest confidence first", () => {
    expect(filterCandidates(board, "accepted").map((c) => c.id)).toEqual(["b", "d"]);
    expect(filterCandidates(board, "rejected").map((c) => c.id)).toEqual(["c"]);
  });

  it("counts every status", () => {
    expect(countByStatus(board)).toEqual({ pending: 1, accepted: 2, rejected: 1 });
  });

  it("lands on pending, then accepted — never on rejected", () => {
    expect(defaultFilter(board)).toBe("pending");
    expect(defaultFilter(board.filter((c) => c.status !== "pending"))).toBe("accepted");
    expect(defaultFilter(board.filter((c) => c.status === "rejected"))).toBe("pending");
  });

  it("selects accepted candidates minus the excluded ones", () => {
    expect(selectedIds(board, new Set())).toEqual(["b", "d"]);
    expect(selectedIds(board, new Set(["b"]))).toEqual(["d"]);
  });

  it("bands confidence colours", () => {
    expect(confidenceColor(0.91)).toBe("var(--ok)");
    expect(confidenceColor(0.7)).toBe("var(--warn)");
    expect(confidenceColor(0.3)).toBe("var(--text-muted)");
  });

  it("labels evidence with an optional line", () => {
    expect(evidenceLabel("a.ts", 3)).toBe("a.ts:3");
    expect(evidenceLabel("a.ts", null)).toBe("a.ts");
  });

  describe("upToDateSkill", () => {
    const sk = { id: "sk1", name: "repo-conventions", version: 2 };
    const inSkill = (id: string, o = {}) => makeCandidate({ id, status: "accepted", skill: sk, ...o });

    it("is the skill when it holds exactly the selection", () => {
      expect(upToDateSkill([inSkill("a"), inSkill("b")], ["a", "b"])).toEqual(sk);
    });

    it("is null when a selected rule is new or edited (not linked)", () => {
      expect(upToDateSkill([inSkill("a"), makeCandidate({ id: "b", status: "accepted" })], ["a", "b"])).toBeNull();
    });

    it("is null when a linked rule was deselected or rejected", () => {
      expect(upToDateSkill([inSkill("a"), inSkill("b")], ["a"])).toBeNull();
      expect(upToDateSkill([inSkill("a"), inSkill("b", { status: "rejected" })], ["a"])).toBeNull();
    });

    it("is null with nothing selected or no skill yet", () => {
      expect(upToDateSkill([inSkill("a")], [])).toBeNull();
      expect(upToDateSkill([makeCandidate({ id: "a", status: "accepted" })], ["a"])).toBeNull();
    });
  });
});

describe("acceptedIds", () => {
  it("collects only accepted candidates", () => {
    const ids = acceptedIds([
      makeCandidate({ id: "a", status: "accepted" }),
      makeCandidate({ id: "p", status: "pending" }),
      makeCandidate({ id: "r", status: "rejected" }),
    ]);
    expect([...ids]).toEqual(["a"]);
  });
});
