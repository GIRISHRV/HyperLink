import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import TransferCompleteState from "@/components/transfer/transfer-complete-state";

describe("TransferCompleteState", () => {
  const onReset = vi.fn();
  const onSendBack = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("renders without throwing", () => {
    const { container } = render(<TransferCompleteState fileName="file.txt" onReset={onReset} />);
    expect(container.firstChild).not.toBeNull();
  });

  it("shows 'Transfer Complete!' heading", () => {
    render(<TransferCompleteState fileName="file.txt" onReset={onReset} />);
    expect(screen.getByText(/transfer complete/i)).toBeTruthy();
  });

  it("shows the filename in the success message", () => {
    render(<TransferCompleteState fileName="photo.jpg" onReset={onReset} />);
    const message = screen.getByText(/has been sent successfully/i).closest("p");
    expect(message).toBeTruthy();
    expect(message?.textContent || "").toMatch(/photo\.jpg\s+has been sent\s+successfully/i);
  });

  it("renders 'Transfer Again' button", () => {
    render(<TransferCompleteState fileName="file.txt" onReset={onReset} />);
    expect(screen.getByRole("button", { name: /transfer again/i })).toBeTruthy();
  });

  it("calls onReset when 'Transfer Again' is clicked", () => {
    render(<TransferCompleteState fileName="file.txt" onReset={onReset} />);
    fireEvent.click(screen.getByRole("button", { name: /transfer again/i }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("shows check icon", () => {
    render(<TransferCompleteState fileName="file.txt" onReset={onReset} />);
    expect(screen.getByText("check")).toBeTruthy();
  });

  it("shows send back and save peer actions when peer context is provided", () => {
    render(
      <TransferCompleteState
        fileName="file.txt"
        onReset={onReset}
        peerUserId="user-abc"
        lastKnownPeerId="peer-abc"
        onSendBack={onSendBack}
      />
    );

    expect(screen.getByRole("button", { name: /send back/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /save peer/i })).toBeTruthy();
  });

  it("calls onSendBack when send back action is clicked", () => {
    render(
      <TransferCompleteState
        fileName="file.txt"
        onReset={onReset}
        peerUserId="user-abc"
        lastKnownPeerId="peer-abc"
        onSendBack={onSendBack}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /send back/i }));
    expect(onSendBack).toHaveBeenCalledTimes(1);
  });

  it("saves peer when save action is clicked", () => {
    render(
      <TransferCompleteState
        fileName="file.txt"
        onReset={onReset}
        peerUserId="user-abc"
        lastKnownPeerId="peer-abc"
        onSendBack={onSendBack}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /save peer/i }));
    expect(screen.getByText(/peer saved for later/i)).toBeTruthy();
    const stored = localStorage.getItem("hl_saved_peers");
    expect(stored).toContain("user-abc");
    expect(stored).toContain("peer-abc");
  });
});
