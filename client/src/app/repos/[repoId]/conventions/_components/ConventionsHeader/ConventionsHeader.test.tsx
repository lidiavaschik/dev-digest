import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, cleanup } from "@testing-library/react";
import { ConventionsHeader } from "./ConventionsHeader";
import { makeScan, renderWithProviders } from "../../_testing/render";

afterEach(cleanup);

const base = { repoName: "acme/payments-api", scanning: false, hasCandidates: false, onScan: () => {} };

describe("ConventionsHeader", () => {
  it("before any scan: subtitle + Run Scan (no ReScan)", () => {
    const onScan = vi.fn();
    renderWithProviders(<ConventionsHeader {...base} scan={null} onScan={onScan} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Conventions in acme/payments-api");
    fireEvent.click(screen.getByRole("button", { name: "Run Scan" }));
    expect(onScan).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "ReScan" })).not.toBeInTheDocument();
  });

  it("after a scan: sample count, model/cost summary and ReScan (no Run Scan)", () => {
    renderWithProviders(<ConventionsHeader {...base} scan={makeScan()} hasCandidates />);
    expect(screen.getByText(/Detected from 2 sample files · last scan/)).toBeInTheDocument();
    expect(screen.getByText(/deepseek\/deepseek-v4-flash · \$0\.0010 · 3 proposed · 1 dropped without evidence/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ReScan" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Run Scan" })).not.toBeInTheDocument();
  });

  it("while scanning: disabled button and a status line", () => {
    renderWithProviders(<ConventionsHeader {...base} scan={makeScan({ status: "running" })} scanning />);
    expect(screen.getByRole("button", { name: /Scanning/ })).toBeDisabled();
    expect(screen.getByText(/Scanning the repository/)).toBeInTheDocument();
  });

  it("a failed scan shows its error", () => {
    renderWithProviders(
      <ConventionsHeader {...base} scan={makeScan({ status: "failed", error: "OpenRouter 429" })} />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Extraction failed — OpenRouter 429");
  });
});
