import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createConversations } from "@/lib/chat/conversations";
import { createFakeStore } from "@/lib/chat/store-fake";
import type { Conversation } from "@/lib/chat/types";
import { HistorySidebar } from "./HistorySidebar";
import { tick } from "./test-helpers";

const conv = (id: string, title: string, updatedAt: number, pinned = false): Conversation => ({
  id, title, pinned, createdAt: updatedAt, updatedAt, messages: [{ role: "user", content: title, at: updatedAt }, { role: "assistant", content: "re " + title, at: updatedAt }],
});

function setup(o: { incognito?: boolean } = {}) {
  const store = createFakeStore((d) => {
    d.conversations = [conv("c1", "Old pinned", 100, true), conv("c2", "Recent chat", 300), conv("c3", "Tea plans", 200)];
    d.settings.incognito = !!o.incognito;
  });
  const conversations = createConversations({ store });
  const props = {
    conversations,
    store,
    activeId: "c2",
    refreshKey: 0,
    incognito: !!o.incognito,
    onIncognito: vi.fn(),
    onOpen: vi.fn(),
    onNew: vi.fn(),
    onDelete: vi.fn(),
  };
  render(<HistorySidebar {...props} />);
  return { store, props };
}

const titles = () => screen.getAllByRole("button", { name: /^Open / }).map((b) => b.getAttribute("aria-label"));

describe("HistorySidebar", () => {
  it("lists pinned first, then newest", async () => {
    setup();
    await tick(10);
    expect(titles()).toEqual(["Open Old pinned", "Open Recent chat", "Open Tea plans"]);
  });

  it("pin patches pinned", async () => {
    const { store } = setup();
    await tick(10);
    fireEvent.click(screen.getByRole("button", { name: "Pin Tea plans" }));
    await tick(10);
    expect(store.patch).toHaveBeenCalledWith([{ op: "set", collection: "conversations", id: "c3", value: { pinned: true } }]);
    // Both pinned now; the store stamps the pin as an update, so Tea plans leads.
    expect(titles()).toEqual(["Open Tea plans", "Open Old pinned", "Open Recent chat"]);
  });

  it("search filters", async () => {
    setup();
    await tick(10);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search chats" }), { target: { value: "TEA" } });
    expect(titles()).toEqual(["Open Tea plans"]);
  });

  it("opens a conversation and starts a new one", async () => {
    const { props } = setup();
    await tick(10);
    fireEvent.click(screen.getByRole("button", { name: "Open Tea plans" }));
    expect(props.onOpen).toHaveBeenCalledWith("c3");
    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(props.onNew).toHaveBeenCalled();
    expect(titles()).toHaveLength(3);
  });

  it("the Incognito switch reports the new value", async () => {
    const { props } = setup();
    await tick(10);
    fireEvent.click(screen.getByRole("switch", { name: "Incognito" }));
    expect(props.onIncognito).toHaveBeenCalledWith(true);
  });
});

describe("HistorySidebar delete", () => {
  it("each row offers a delete button that names the chat and asks the parent, without opening it", async () => {
    const { props } = setup();
    await tick(10);
    fireEvent.click(screen.getByRole("button", { name: "Delete Tea plans" }));
    expect(props.onDelete).toHaveBeenCalledWith("c3", "Tea plans");
    expect(props.onOpen).not.toHaveBeenCalled();
  });
});
