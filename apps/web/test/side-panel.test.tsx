import { SidePanel } from "@dopusk/ui";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);

function renderPanel() {
  const onOpenChange = vi.fn();
  render(
    <div className="app">
      <SidePanel
        open
        onOpenChange={onOpenChange}
        title="Request"
        subtitle="step 1 of 3"
        closeLabel="Close"
      >
        <p>Body</p>
      </SidePanel>
    </div>,
  );
  return onOpenChange;
}

describe("SidePanel", () => {
  it("focuses the panel itself on open, not the close button", async () => {
    renderPanel();
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(document.activeElement).toBe(dialog));
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Close" }));
  });

  it("closes when the scrim is clicked", async () => {
    const onOpenChange = renderPanel();
    const dialog = await screen.findByRole("dialog");
    const scrim = dialog.parentElement?.querySelector(".pnl-backdrop");
    expect(scrim).not.toBeNull();
    fireEvent.click(scrim as HTMLElement);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
