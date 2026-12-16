import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { AppInfo, NyxBridge } from "@/lib/bridge";

export default function Hello({ bridge }: { bridge: NyxBridge }) {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    bridge.app.getInfo().then(
      (value) => {
        if (!cancelled) setInfo(value);
      },
      (err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [bridge]);

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>{info ? `Nyx ${info.version}` : "Nyx"}</CardTitle>
          <CardDescription>
            {error ? `Could not read app info: ${error}` : info ? `Running on ${info.platform}` : "Loading..."}
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {info ? `Sidecar at ${info.sidecarUrl}` : null}
        </CardContent>
        <CardFooter className="justify-end">
          <Button onClick={() => void bridge.app.closeSurface()}>Close</Button>
        </CardFooter>
      </Card>
    </main>
  );
}
