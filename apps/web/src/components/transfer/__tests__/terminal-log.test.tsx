import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import TerminalLog from "../terminal-log";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("react-virtuoso", () => {
  return {
    Virtuoso: ({ data, itemContent, components }: any) => (
      <div data-testid="mock-virtuoso">
        {components?.Header?.()}
        {data.map((item: any, index: number) => (
          <div key={index}>{itemContent(index, item)}</div>
        ))}
        {components?.Footer?.()}
      </div>
    ),
  };
});

const writeTextMock = vi.fn();

describe("TerminalLog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writeTextMock.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });
  });

  it("renders an empty log without crashing", () => {
    const { container } = render(<TerminalLog logs={[]} />);
    expect(container.firstChild).toBeTruthy();
  });

  it("renders each log entry", () => {
    const logs = ["Initializing WebRTC handshake...", "Waiting for peer connection..."];
    render(<TerminalLog logs={logs} />);
    expect(screen.getByText("Initializing WebRTC handshake...")).toBeTruthy();
    expect(screen.getByText("Waiting for peer connection...")).toBeTruthy();
  });

  it("renders all log entries when there are many", () => {
    const logs = Array.from({ length: 10 }, (_, i) => `Log entry ${i + 1}`);
    render(<TerminalLog logs={logs} />);
    logs.forEach((log) => {
      expect(screen.getByText(log)).toBeTruthy();
    });
  });

  it("renders a blinking cursor element", () => {
    const { container } = render(<TerminalLog logs={["test"]} />);
    // The cursor is a span with animate-pulse
    const cursor = container.querySelector("span.animate-pulse");
    expect(cursor).toBeTruthy();
  });

  it("filters logs by category", () => {
    const logs = ["[NET] Data channel opened", "[SEC] Key derived", "[ERR] Connection failed"];
    render(<TerminalLog logs={logs} />);

    fireEvent.click(screen.getByRole("button", { name: "Network" }));
    expect(screen.getByText("[NET] Data channel opened")).toBeTruthy();
    expect(screen.queryByText("[SEC] Key derived")).toBeNull();
  });

  it("copies visible logs", async () => {
    const logs = ["[SYS] Boot", "[NET] Ready"];
    render(<TerminalLog logs={logs} />);

    fireEvent.click(screen.getByRole("button", { name: /copy technical log/i }));

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
  });
});
