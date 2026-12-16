import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../messages/en/prReview.json";
import { CloneFailedBanner } from "./CloneFailedBanner";

afterEach(cleanup);

describe("CloneFailedBanner", () => {
  it("shows the clone failure as an alert", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <CloneFailedBanner error="GitHub refused access to this repository." />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Repository clone failed — GitHub refused access to this repository.",
    );
  });
});
