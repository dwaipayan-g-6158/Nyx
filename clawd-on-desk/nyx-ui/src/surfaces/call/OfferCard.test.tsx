import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import OfferCard from "./OfferCard";

const state = { phase: "offer", app: "teams", defaultMode: "local-only", policyAck: true, policyNotice: "Check your employer's policy." } as const;

describe("OfferCard", () => {
  it("shows the policy notice before the modes on first use", async () => {
    const invoke = vi.fn().mockResolvedValue(undefined);
    render(<OfferCard state={{ ...state, policyAck: false }} bridge={{ invoke } as any} />);
    expect(screen.getByText(/employer's policy/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /start recording/i })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /i understand/i }));
    expect(invoke).toHaveBeenCalledWith("brief", "ackPolicy", undefined);
  });
  it("needs the confirmation checkbox before an announced start", async () => {
    render(<OfferCard state={state} bridge={{ invoke: vi.fn() } as any} />);
    await userEvent.click(screen.getByRole("radio", { name: /announced/i }));
    const start = screen.getByRole("button", { name: /start recording/i });
    expect((start as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(screen.getByRole("checkbox", { name: /told everyone/i }));
    expect((start as HTMLButtonElement).disabled).toBe(false);
  });
});
