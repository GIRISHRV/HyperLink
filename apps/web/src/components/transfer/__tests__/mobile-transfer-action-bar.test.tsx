import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import MobileTransferActionBar from "@/components/transfer/mobile-transfer-action-bar";

describe("MobileTransferActionBar", () => {
  it("renders pause and cancel controls", () => {
    render(<MobileTransferActionBar isPaused={false} onPauseResume={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByRole("region", { name: /mobile transfer actions/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /pause transfer/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeTruthy();
  });

  it("calls handlers when controls are clicked", () => {
    const onPauseResume = vi.fn();
    const onCancel = vi.fn();

    render(
      <MobileTransferActionBar isPaused={false} onPauseResume={onPauseResume} onCancel={onCancel} />
    );

    fireEvent.click(screen.getByRole("button", { name: /pause transfer/i }));
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onPauseResume).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("disables pause action when paused by remote peer", () => {
    render(
      <MobileTransferActionBar
        isPaused={true}
        pausedBy="remote"
        onPauseResume={vi.fn()}
        onCancel={vi.fn()}
      />
    );

    const pauseButton = screen.getByRole("button", { name: /paused by peer/i });
    expect(pauseButton).toBeDisabled();
  });
});
