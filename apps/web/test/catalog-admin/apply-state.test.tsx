import { type ApplyState, applyStateSchema } from "@dopusk/contract";
import { createTranslator } from "@dopusk/i18n";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { renderApplyState } from "../../src/features/catalog-admin/CatalogAdminShared";

afterEach(cleanup);

const labels: Record<ApplyState, [label: string, statusClass: string, reason?: string]> = {
  imported: ["From system", "st mu"],
  pending: ["Waiting to apply", "st"],
  retrying: ["Retrying", "st now", "the system is unavailable"],
  applied: ["Applied", "st"],
  not_needed: ["Not needed", "st mu"],
  failed: ["Not applied", "st err", "the system is unavailable"],
};

it.each(applyStateSchema.options)("renders the %s apply state with its status tone", (state) => {
  const [label, statusClass, reason] = labels[state];
  render(renderApplyState(state, "system_unavailable", "en", createTranslator("en")));
  expect(screen.getByText(label).closest(".st")?.className).toBe(statusClass);
  if (reason) {
    expect(screen.getByText(reason)).toBeDefined();
  }
});
