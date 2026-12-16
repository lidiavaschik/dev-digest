import { describe, it, expect, afterEach, vi } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../messages/en/skills.json";
import { SkillMetaFields, type SkillMeta } from "./SkillMetaFields";

afterEach(cleanup);

const VALUE: SkillMeta = { name: "dup-name", description: "", type: "rubric" };

function setup(nameError?: string | null) {
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillMetaFields value={VALUE} onChange={vi.fn()} nameError={nameError} />
    </NextIntlClientProvider>,
  );
  return screen.getByRole("textbox", { name: messages.form.name });
}

describe("SkillMetaFields", () => {
  it("links the name error to the Name input and marks it invalid", () => {
    const name = setup("A skill with this name already exists");
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("A skill with this name already exists");
  });

  it("has no error wiring while the name is valid", () => {
    const name = setup(null);
    expect(name).not.toHaveAttribute("aria-invalid");
    expect(name).not.toHaveAttribute("aria-describedby");
  });
});
