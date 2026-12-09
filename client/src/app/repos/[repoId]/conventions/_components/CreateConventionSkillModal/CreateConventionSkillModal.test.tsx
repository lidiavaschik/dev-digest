import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { CreateConventionSkillModal } from "./CreateConventionSkillModal";
import { defaultAgentId } from "./helpers";
import {
  apiErrorResponse,
  callBodies,
  makeDraft,
  makeSkill,
  mockFetch,
  renderWithProviders,
} from "../../_testing/render";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENTS = [
  { id: "a-sec", name: "Security Reviewer" },
  { id: "a-gen", name: "General Reviewer" },
];

function open(handlers: Record<string, (body: unknown) => unknown> = {}) {
  const onClose = vi.fn();
  const spy = mockFetch({
    "POST /repos/r1/conventions/skill-draft": () => makeDraft(),
    "GET /agents": () => AGENTS,
    "POST /repos/r1/conventions/skill": () => ({ skill: makeSkill(), created: true, linked_agent_id: "a-gen" }),
    ...handlers,
  });
  renderWithProviders(
    <CreateConventionSkillModal repoId="r1" repoName="acme/payments-api" candidateIds={["c1"]} onClose={onClose} />,
  );
  return { spy, onClose };
}

describe("CreateConventionSkillModal", () => {
  it("prefills the form from the server draft built for the chosen candidates", async () => {
    const { spy } = open();
    expect(await screen.findByDisplayValue("repo-conventions")).toBeInTheDocument();
    expect(screen.getByText(/Merged from 1 accepted convention in acme\/payments-api/)).toBeInTheDocument();
    expect(screen.getByLabelText("Skill body")).toHaveValue(makeDraft().body);
    expect(screen.getByText("Saved as v1 · added to Skills Lab")).toBeInTheDocument();
    expect(callBodies(spy, "POST", "/repos/r1/conventions/skill-draft")[0]).toEqual({ candidate_ids: ["c1"] });
  });

  it("pre-selects the General Reviewer, saves edits + link, toasts and closes", async () => {
    const { spy, onClose } = open();
    await screen.findByDisplayValue("repo-conventions");
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Link to agent" })).toHaveValue("a-gen"));

    fireEvent.change(screen.getByLabelText("Skill body"), { target: { value: "# edited" } });
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(callBodies(spy, "POST", "/repos/r1/conventions/skill")[0]).toEqual({
      candidate_ids: ["c1"],
      name: "repo-conventions",
      description: makeDraft().description,
      type: "convention",
      body: "# edited",
      enabled: false,
      agent_id: "a-gen",
    });
    expect(await screen.findByText("Skill “repo-conventions” saved and linked to General Reviewer.")).toBeInTheDocument();
  });

  it("can save without linking an agent", async () => {
    const { spy } = open();
    await screen.findByDisplayValue("repo-conventions");
    fireEvent.change(screen.getByRole("combobox", { name: "Link to agent" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    await waitFor(() =>
      expect(callBodies(spy, "POST", "/repos/r1/conventions/skill")[0]).toMatchObject({ agent_id: null }),
    );
  });

  it("an existing repo-conventions skill is updated as its next version", async () => {
    open({ "POST /repos/r1/conventions/skill-draft": () => makeDraft({ existing_skill_id: "sk1", existing_version: 3 }) });
    expect(await screen.findByText("Updates the existing skill to v4 · history kept")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update skill" })).toBeInTheDocument();
  });

  it("shows a validation error inline under the name", async () => {
    open({
      "POST /repos/r1/conventions/skill": () => apiErrorResponse(422, "validation_error", "Name is invalid"),
    });
    await screen.findByDisplayValue("repo-conventions");
    fireEvent.click(screen.getByRole("button", { name: "Create skill" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Name is invalid");
  });

  it("Cancel closes without saving", async () => {
    const { spy, onClose } = open();
    await screen.findByDisplayValue("repo-conventions");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(callBodies(spy, "POST", "/repos/r1/conventions/skill")).toHaveLength(0);
  });

  it("defaultAgentId falls back to no agent", () => {
    expect(defaultAgentId(AGENTS)).toBe("a-gen");
    expect(defaultAgentId([{ id: "x", name: "Other" }])).toBe("");
    expect(defaultAgentId(undefined)).toBe("");
  });
});
