import { type ApplyState, applyStateSchema } from "@dopusk/contract";
import { createTranslator } from "@dopusk/i18n";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { renderApplyState } from "../../src/features/catalog-admin/CatalogAdminShared";

afterEach(cleanup);

const labels: Record<ApplyState, [string, string]> = {
  imported: ["From system", "st mu"],
  pending: ["Waiting to apply", "st"],
  retrying: ["Retrying: the system is unavailable", "st now"],
  applied: ["Applied", "st"],
  not_needed: ["Not needed", "st mu"],
  failed: ["Not applied: the system is unavailable", "st err"],
};

it.each(applyStateSchema.options)("renders the %s apply state with its status tone", (state) => {
  const [label, statusClass] = labels[state];
  render(renderApplyState(state, "system_unavailable", "en", createTranslator("en")));
  expect(screen.getByText(label).closest(".st")?.className).toBe(statusClass);
});
