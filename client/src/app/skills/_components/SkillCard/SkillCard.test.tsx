import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { makeSkill, renderWithProviders } from "../../_testing/render";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

describe("SkillCard", () => {
  it("renders name, type chip, source label and usage footer", () => {
    renderWithProviders(<SkillCard skill={makeSkill()} />);
    expect(screen.getByText("untested-branches")).toBeInTheDocument();
    expect(screen.getByText("rubric")).toBeInTheDocument();
    expect(screen.getByText("Manual")).toBeInTheDocument();
    expect(screen.getByText(/2 agents · — pull · — accept/)).toBeInTheDocument();
    expect(screen.queryByText("needs vetting")).not.toBeInTheDocument();
  });

  it("flags a disabled imported skill as needing vetting", () => {
    renderWithProviders(<SkillCard skill={makeSkill({ source: "imported_file", enabled: false })} />);
    expect(screen.getByText("Imported")).toBeInTheDocument();
    expect(screen.getByText("needs vetting")).toBeInTheDocument();
  });

  it("toggling calls onToggle without triggering the card click", () => {
    const onClick = vi.fn();
    const onToggle = vi.fn();
    renderWithProviders(<SkillCard skill={makeSkill()} onClick={onClick} onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("switch", { name: "Enable untested-branches" }));
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("untested-branches"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("the name is a real button, so Enter and Space open the skill", () => {
    const onClick = vi.fn();
    renderWithProviders(<SkillCard skill={makeSkill()} onClick={onClick} active />);
    const open = screen.getByRole("button", { name: "untested-branches" });
    expect(open).toHaveAttribute("aria-current", "true");
    fireEvent.click(open); // what a native button fires on Enter / Space
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("shows the current version and the agent count", () => {
    renderWithProviders(<SkillCard skill={makeSkill({ version: 3, agent_count: 2 })} />);
    expect(screen.getByText("v3")).toBeInTheDocument();
    expect(screen.getByText(/2 agents/)).toBeInTheDocument();
  });

  it("Delete calls onDelete without opening the skill", () => {
    const onClick = vi.fn();
    const onDelete = vi.fn();
    renderWithProviders(<SkillCard skill={makeSkill()} onClick={onClick} onDelete={onDelete} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete untested-branches" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });
});
