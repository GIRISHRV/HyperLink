import React from "react";
import { render, screen, act } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import QRCodeModal from "@/components/qr-code-modal";

// Mock qrcode.react — we just need the SVG stub to render
vi.mock("qrcode.react", () => ({
  QRCodeSVG: ({ value }: { value: string }) => (
    <svg data-testid="qrcode-svg" aria-label={`QR code for ${value}`} />
  ),
}));

describe("QRCodeModal", () => {
  const onClose = vi.fn();
  const peerId = "peer-abc-123";
  const userId = "user-abc-123";
  const expectedLink = `${window.location.origin}/send?userId=${userId}`;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders nothing when isOpen is false", () => {
    const { container } = render(
      <QRCodeModal isOpen={false} peerId={peerId} userId={userId} onClose={onClose} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders dialog with aria-label 'Scan Receiver Code' when open", async () => {
    await act(async () => {
      render(<QRCodeModal isOpen={true} peerId={peerId} userId={userId} onClose={onClose} />);
    });
    expect(screen.getByRole("dialog", { name: /scan receiver code/i })).toBeTruthy();
  });

  it("renders a QR code SVG element", async () => {
    await act(async () => {
      render(<QRCodeModal isOpen={true} peerId={peerId} userId={userId} onClose={onClose} />);
    });
    expect(screen.getByTestId("qrcode-svg")).toBeTruthy();
    expect(screen.getByTestId("qrcode-svg").getAttribute("aria-label")).toContain(expectedLink);
  });

  it("displays the userId-based share link", async () => {
    await act(async () => {
      render(<QRCodeModal isOpen={true} peerId={peerId} userId={userId} onClose={onClose} />);
    });
    expect(screen.getByText(expectedLink)).toBeTruthy();
  });

  it("shows 'Share Link' label", async () => {
    await act(async () => {
      render(<QRCodeModal isOpen={true} peerId={peerId} userId={userId} onClose={onClose} />);
    });
    expect(screen.getByText(/share link/i)).toBeTruthy();
  });

  it("shows 'Scan Receiver Code' heading", async () => {
    await act(async () => {
      render(<QRCodeModal isOpen={true} peerId={peerId} userId={userId} onClose={onClose} />);
    });
    // Heading reads "Scan <span>Receiver Code</span>" — query the span directly
    expect(screen.getByText("Receiver Code")).toBeTruthy();
  });

  it("calls onClose when Close button is clicked", async () => {
    await act(async () => {
      render(<QRCodeModal isOpen={true} peerId={peerId} userId={userId} onClose={onClose} />);
    });
    // The bottom "Close" button
    const closeButtons = screen.getAllByRole("button", { name: /close/i });
    // Click the last one (the full-width close button at the bottom)
    closeButtons[closeButtons.length - 1].click();
    expect(onClose).toHaveBeenCalled();
  });

  it("renders icon close button with explicit aria-label", async () => {
    await act(async () => {
      render(<QRCodeModal isOpen={true} peerId={peerId} userId={userId} onClose={onClose} />);
    });
    expect(screen.getByRole("button", { name: /close receiver code dialog/i })).toBeTruthy();
  });
});
