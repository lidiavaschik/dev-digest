import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup } from "@testing-library/react";
import React from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../messages/en/skills.json";
import { BodyEditor } from "./BodyEditor";

function renderWithProviders(ui: React.ReactElement) {
  const wrap = (node: React.ReactElement) => (
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      {node}
    </NextIntlClientProvider>
  );
  const utils = render(wrap(ui));
  return { ...utils, rerender: (next: React.ReactElement) => utils.rerender(wrap(next)) };
}

afterEach(cleanup);

describe("BodyEditor", () => {
  it("renders one gutter number per line and the unsaved badge only when dirty", () => {
    const { rerender } = renderWithProviders(
      <BodyEditor filename="x.md" value={"a\nb\nc"} onChange={() => {}} dirty={false} tokens={1} />,
    );
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.queryByText("4")).not.toBeInTheDocument();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();
    rerender(<BodyEditor filename="x.md" value={"a"} onChange={() => {}} dirty tokens={1} />);
    expect(screen.getByText("unsaved")).toBeInTheDocument();
    expect(screen.getByText("1 token")).toBeInTheDocument();
  });
});
