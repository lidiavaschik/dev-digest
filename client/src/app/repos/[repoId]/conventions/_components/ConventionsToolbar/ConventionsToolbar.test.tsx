import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { ConventionsToolbar } from "./ConventionsToolbar";
import { renderWithProviders } from "../../_testing/render";

afterEach(cleanup);

type Props = React.ComponentProps<typeof ConventionsToolbar>;

function setup(
  over: { counts?: Props["filter"]["counts"] } & Partial<Props["selection"]> = {},
) {
  const { counts, ...selection } = over;
  const filter = {
    value: "pending" as const,
    counts: counts ?? { pending: 2, accepted: 3, rejected: 1 },
    onChange: vi.fn(),
  };
  const sel = {
    selected: 3,
    allSelected: true,
    onToggleAll: vi.fn(),
    onCreateSkill: vi.fn(),
    creating: false,
    ...selection,
  };
  renderWithProviders(<ConventionsToolbar filter={filter} selection={sel} />);
  return { onFilter: filter.onChange, ...sel };
}

describe("ConventionsToolbar", () => {
  it("switches filter and shows the selection count", () => {
    const p = setup();
    fireEvent.click(screen.getByRole("button", { name: /Accepted/ }));
    expect(p.onFilter).toHaveBeenCalledWith("accepted");
    expect(screen.getByText("3 of 3 accepted")).toBeInTheDocument();
  });

  it("Deselect all / Select all toggles", () => {
    const p = setup();
    fireEvent.click(screen.getByRole("button", { name: "Deselect all" }));
    expect(p.onToggleAll).toHaveBeenCalled();
    cleanup();
    setup({ allSelected: false, selected: 1 });
    expect(screen.getByRole("button", { name: "Select all" })).toBeInTheDocument();
  });

  it("Create skill is disabled when every accepted candidate is deselected", () => {
    setup({ selected: 0, allSelected: false });
    expect(screen.getByRole("button", { name: "Create skill" })).toBeDisabled();
  });

  it("Create skill appears only after at least one Accept", () => {
    setup({ counts: { pending: 2, accepted: 0, rejected: 0 }, selected: 0 });
    expect(screen.queryByRole("button", { name: "Create skill" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deselect all" })).not.toBeInTheDocument();
  });

  it("Create skill is disabled with a hint when the skill already holds the selection", () => {
    setup({ upToDate: { id: "sk1", name: "repo-conventions", version: 2 } });
    expect(screen.getByRole("button", { name: "Create skill" })).toBeDisabled();
    expect(screen.getByText("Already in repo-conventions · v2")).toBeInTheDocument();
  });
});
