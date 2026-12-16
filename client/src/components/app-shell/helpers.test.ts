import { describe, it, expect } from "vitest";
import { activeKeyFor, repoSwitchHref } from "./helpers";

describe("repoSwitchHref", () => {
  it("keeps a repo-scoped page when switching repos", () => {
    expect(repoSwitchHref("/repos/a/conventions", "b")).toBe("/repos/b/conventions");
  });

  it("falls back to the PR list everywhere else", () => {
    expect(repoSwitchHref("/repos/a/pulls/12", "b")).toBe("/repos/b/pulls");
    expect(repoSwitchHref("/skills", "b")).toBe("/repos/b/pulls");
  });
});

describe("activeKeyFor", () => {
  it("highlights Conventions on the conventions page", () => {
    expect(activeKeyFor("/repos/a/conventions")).toBe("conventions");
  });
});
