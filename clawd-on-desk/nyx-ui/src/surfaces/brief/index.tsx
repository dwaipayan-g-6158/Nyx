import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, Headphones } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import type { NyxBridge } from "@/lib/bridge";
import { createBriefApi, errorText } from "./api";
import BriefView from "./BriefView";
import CallList from "./CallList";
import type { CallDetail, CallSummary, Live } from "./types";


// A call id in ?section= (app.openSurface({ id: "brief", section: callId })) or ?call= picks the call to show.
function requestedId(): string | null {
  const params = new URLSearchParams(window.location.search);
  return params.get("call") ?? params.get("section");
}

function Centered({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex h-screen items-center justify-center p-8">
      <div className="flex max-w-sm flex-col items-center text-center">
        <div className="mb-4 grid size-14 place-items-center rounded-full bg-muted text-muted-foreground">{icon}</div>
        <h1 className="text-lg font-semibold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

export default function BriefSurface({ bridge }: { bridge: NyxBridge }) {
  const api = useMemo(() => createBriefApi(bridge), [bridge]);
  const [calls, setCalls] = useState<CallSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(requestedId);
  const [detail, setDetail] = useState<{ id: string; call: CallDetail | null; error: string | null } | null>(null);
  const [live, setLive] = useState<Record<string, Live>>({});
  const [tick, setTick] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Pushes only say "something changed": the list and the open call are read again from the host.
  useEffect(() => {
    const refresh = () => setTick((n) => n + 1);
    const offChanged = api.onChanged(refresh);
    const offProgress = api.onProgress((push) => {
      if (typeof push.callId === "string") {
        const id = push.callId;
        setLive((all) => ({ ...all, [id]: { status: push.status, progress: push.progress } }));
      }
      refresh();
    });
    const offSection = bridge.on("app", "section", (data) => {
      const wanted = data && typeof data === "object" ? (data as { section?: unknown }).section : null;
      if (typeof wanted === "string") setPicked(wanted);
    });
    return () => {
      offChanged();
      offProgress();
      offSection();
    };
  }, [api, bridge]);

  useEffect(() => {
    let current = true;
    api.list().then(
      (list) => {
        if (!current) return;
        setCalls(list);
        setListError(null);
      },
      (err) => {
        if (current) setListError(errorText(err));
      },
    );
    return () => {
      current = false;
    };
  }, [api, tick]);

  const activeId = calls ? (calls.find((c) => c.id === picked)?.id ?? calls[0]?.id ?? null) : null;

  useEffect(() => {
    if (!activeId) return;
    let current = true;
    api.get(activeId).then(
      (call) => current && setDetail({ id: activeId, call, error: null }),
      (err) => current && setDetail({ id: activeId, call: null, error: errorText(err) }),
    );
    return () => {
      current = false;
    };
  }, [api, activeId, tick]);

  const remove = useCallback(
    async (id: string) => {
      await api.remove(id);
      if (alive.current) setTick((n) => n + 1);
    },
    [api],
  );

  const retryLoad = () => {
    setListError(null);
    setCalls(null);
    setTick((n) => n + 1);
  };

  let body: React.ReactNode;
  if (listError !== null && calls === null) {
    return (
      <Centered icon={<CircleAlert className="size-6 text-destructive" aria-hidden="true" />} title="Call briefs could not be loaded">
        <p className="mt-1 text-sm text-muted-foreground">Nyx could not read your calls. {listError}</p>
        <Button type="button" variant="outline" size="sm" className="mt-5" onClick={retryLoad}>
          Try again
        </Button>
      </Centered>
    );
  }
  if (calls === null) {
    return (
      <div className="flex h-screen" aria-busy="true">
        <div role="status" className="sr-only">
          Loading call briefs
        </div>
        <div className="w-[300px] space-y-3 border-r bg-card p-5" aria-hidden="true">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
        <div className="flex-1 space-y-4 p-10" aria-hidden="true">
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }
  if (calls.length === 0) {
    return (
      <>
        <Centered icon={<Headphones className="size-6" aria-hidden="true" />} title="No call briefs yet">
          <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
            When a Teams or Zoho Meeting call starts, Nyx offers to take notes. Nothing is recorded until you click Start, and the briefs stay on this PC.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-5"
            onClick={() => void api.offer().catch((err) => toast.error(errorText(err)))}
          >
            Take notes on this call
          </Button>
        </Centered>
        <Toaster />
      </>
    );
  }

  const shown = detail && detail.id === activeId ? detail : null;
  if (!shown) {
    body = (
      <div role="status" className="space-y-4 p-10" aria-busy="true">
        <span className="sr-only">Loading the call</span>
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  } else if (shown.error !== null || shown.call === null) {
    body = (
      <div className="flex h-full items-center justify-center p-8">
        <div className="flex max-w-sm flex-col items-center text-center">
          <CircleAlert className="mb-3 size-6 text-muted-foreground" aria-hidden="true" />
          <h1 className="text-base font-semibold">{shown.error !== null ? "This call could not be opened" : "This call is no longer available"}</h1>
          {shown.error !== null ? <p className="mt-1 text-sm text-muted-foreground">{shown.error}</p> : null}
          {shown.error !== null ? (
            <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => setTick((n) => n + 1)}>
              Try again
            </Button>
          ) : null}
        </div>
      </div>
    );
  } else {
    body = (
      <div className="mx-auto max-w-[760px] px-10 pt-9 pb-14">
        <BriefView call={shown.call} bridge={bridge} live={live[shown.call.id]} />
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <aside className="flex w-[300px] shrink-0 flex-col border-r bg-card">
        <CallList
          calls={calls}
          activeId={activeId}
          onSelect={setPicked}
          onDelete={remove}
        />
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto [scrollbar-width:thin]">{body}</main>
      <Toaster />
    </div>
  );
}
