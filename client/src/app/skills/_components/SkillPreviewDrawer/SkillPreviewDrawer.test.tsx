import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { makeSkill, renderWithProviders } from "../../_testing/render";
import { SkillPreviewDrawer } from "./SkillPreviewDrawer";

afterEach(cleanup);

describe("SkillPreviewDrawer", () => {
  it("renders the body as markdown with the skill's meta", () => {
    renderWithProviders(<SkillPreviewDrawer skill={makeSkill()} onOpen={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // `# Rule` is rendered as a heading, not shown as raw markdown.
    expect(screen.getByRole("heading", { name: "Rule" })).toBeInTheDocument();
    expect(screen.queryByText("# Rule")).not.toBeInTheDocument();
    expect(screen.getByText("Version 3")).toBeInTheDocument();
    expect(screen.getByText("2 agents")).toBeInTheDocument();
  });

  it("Open skill and Close call back", () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    renderWithProviders(<SkillPreviewDrawer skill={makeSkill()} onOpen={onOpen} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Open skill" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[0]!);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
