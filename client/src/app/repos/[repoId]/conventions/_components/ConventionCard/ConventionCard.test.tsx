import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, cleanup, within } from "@testing-library/react";
import { ConventionCard } from "./ConventionCard";
import { makeCandidate, renderWithProviders } from "../../_testing/render";

afterEach(cleanup);

function setup(over: Partial<React.ComponentProps<typeof ConventionCard>> = {}) {
  const onStatus = vi.fn();
  const onSave = vi.fn();
  const onCopy = vi.fn();
  renderWithProviders(
    <ConventionCard candidate={makeCandidate()} onStatus={onStatus} onSave={onSave} onCopy={onCopy} {...over} />,
  );
  return { onStatus, onSave, onCopy };
}

describe("ConventionCard", () => {
  it("shows the rule, verified evidence with file:line, and the confidence", () => {
    setup({ evidenceHref: "https://github.com/acme/x/blob/main/src/api/users.ts#L23" });
    expect(screen.getByText("Always use async/await instead of .then() chains")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /src\/api\/users\.ts:23/ })).toHaveAttribute(
      "href",
      "https://github.com/acme/x/blob/main/src/api/users.ts#L23",
    );
    expect(screen.getByText("const user = await db.users.find(id);")).toBeInTheDocument();
    expect(screen.getByText("91%")).toBeInTheDocument();
  });

  it("accepts and rejects a pending candidate", () => {
    const { onStatus } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onStatus.mock.calls).toEqual([["accepted"], ["rejected"]]);
  });

  it("clicking the active state again moves it back to pending", () => {
    const { onStatus } = setup({ candidate: makeCandidate({ status: "accepted", accepted: true }) });
    const btn = screen.getByRole("button", { name: "Accepted" });
    expect(btn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(btn);
    expect(onStatus).toHaveBeenCalledWith("pending");
  });

  it("edits rule, rationale and category inline", () => {
    const { onSave } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Rule"), { target: { value: "  Prefer async/await  " } });
    fireEvent.change(screen.getByRole("combobox", { name: "Category" }), { target: { value: "api" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({
      rule: "Prefer async/await",
      rationale: "Keeps error handling in one try/catch.",
      category: "api",
    });
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("cannot save an empty rule", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Rule"), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("copies path:line plus the snippet", () => {
    const { onCopy } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Copy evidence" }));
    expect(onCopy).toHaveBeenCalledWith("src/api/users.ts:23\nconst user = await db.users.find(id);");
  });

  it("only accepted candidates show the include-in-skill checkbox", () => {
    const onSelect = vi.fn();
    setup({ candidate: makeCandidate({ status: "accepted" }), selection: { selected: true, onChange: onSelect } });
    const article = screen.getByRole("article");
    fireEvent.click(within(article).getByText("Include in skill"));
    expect(onSelect).toHaveBeenCalledWith(false);
  });

  it("shows which skill the rule is already in", () => {
    setup({ candidate: makeCandidate({ status: "accepted", skill: { id: "sk1", name: "repo-conventions", version: 2 } }) });
    expect(screen.getByText("In repo-conventions · v2")).toBeInTheDocument();
  });
});
