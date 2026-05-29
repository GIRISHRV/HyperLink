import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CommandPaletteModal from "@/components/command-palette-modal";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe("CommandPaletteModal", () => {
  const onClose = vi.fn();
  const onShowShortcuts = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders nothing when closed", () => {
    const { container } = render(
      <CommandPaletteModal isOpen={false} onClose={onClose} onShowShortcuts={onShowShortcuts} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders dialog when open", () => {
    render(
      <CommandPaletteModal isOpen={true} onClose={onClose} onShowShortcuts={onShowShortcuts} />
    );
    expect(screen.getByRole("dialog", { name: /command palette/i })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: /search commands/i })).toBeTruthy();
  });

  it("filters command results by query", () => {
    render(
      <CommandPaletteModal isOpen={true} onClose={onClose} onShowShortcuts={onShowShortcuts} />
    );

    const input = screen.getByRole("textbox", { name: /search commands/i });
    fireEvent.change(input, { target: { value: "saved" } });

    expect(screen.getByText(/open saved peers/i)).toBeTruthy();
    expect(screen.queryByText(/new transfer/i)).toBeNull();
  });

  it("executes selected command on click", () => {
    render(
      <CommandPaletteModal isOpen={true} onClose={onClose} onShowShortcuts={onShowShortcuts} />
    );

    fireEvent.click(screen.getByRole("button", { name: /open history/i }));

    expect(mockPush).toHaveBeenCalledWith("/history");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("executes top command on enter", () => {
    render(
      <CommandPaletteModal isOpen={true} onClose={onClose} onShowShortcuts={onShowShortcuts} />
    );

    const input = screen.getByRole("textbox", { name: /search commands/i });
    fireEvent.change(input, { target: { value: "status" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(mockPush).toHaveBeenCalledWith("/status");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("can trigger keyboard shortcuts command", () => {
    render(
      <CommandPaletteModal isOpen={true} onClose={onClose} onShowShortcuts={onShowShortcuts} />
    );

    fireEvent.click(screen.getByRole("button", { name: /show keyboard shortcuts/i }));

    expect(onShowShortcuts).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
