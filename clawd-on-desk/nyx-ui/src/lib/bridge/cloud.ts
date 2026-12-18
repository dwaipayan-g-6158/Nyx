// Typed wrapper over the host "cloud" domain (src/nyx-ui-cloud.js): the Anthropic API key and the
// Claude settings. The key goes in through connect and never comes back: getState carries only its
// last four characters.
import type { NyxBridge } from "@/lib/bridge";

export type CloudModel = { id: string; label: string };

/** The gateway's state names (minicpm-sidecar/gateway/cloud.py), as the host forwards them. */
export type GatewayState = "off" | "unconfigured" | "ready" | "cooldown" | "invalid_key" | "billing" | "bad_model" | "unavailable";
/** reason is the failure behind a cooldown or a sticky state (network, rate_limit, auth, ...); retryInS counts down a cooldown. */
export type CloudGateway = { state: GatewayState; reason: string | null; retryInS: number };

export type CloudState = {
  /** The owner's switch. */
  enabled: boolean;
  /** A key is stored on this PC. */
  configured: boolean;
  /** Last four characters of the stored key. */
  keyHint: string | null;
  model: string;
  models: CloudModel[];
  /** The gateway's own view; null when it could not be asked. */
  gateway: CloudGateway | null;
};

/** code is the gateway's reason (auth, billing, model, network, timeout, ...) or the host's: gateway, storage, nokey, model, invalid. message is fixed text that is safe to show. */
export type CloudFailure = { ok: false; code: string; message: string };
export type ConnectResult = { ok: true; models: CloudModel[] } | CloudFailure;
export type CloudResult = { ok: true } | CloudFailure;

export function createCloudApi(b: NyxBridge) {
  return {
    getState: () => b.invoke("cloud", "getState") as Promise<CloudState>,
    /** Tests the key with Anthropic, stores it encrypted, and switches Claude on when no key was stored before. */
    connect: (apiKey: string) => b.invoke("cloud", "connect", { apiKey }) as Promise<ConnectResult>,
    /** Removes the key and switches Claude off. */
    disconnect: () => b.invoke("cloud", "disconnect") as Promise<CloudResult>,
    setModel: (model: string) => b.invoke("cloud", "setModel", { model }) as Promise<CloudResult>,
    setEnabled: (enabled: boolean) => b.invoke("cloud", "setEnabled", { enabled }) as Promise<CloudResult>,
    /**
     * Gives the gateway the config only if it lacks it (a failure or cooldown it has recorded is left alone), tests the
     * stored key and answers the state. A key the test rejects shows as invalid_key or billing; an invalid_key or billing
     * state the test disproves is cleared. Can take up to 30 seconds.
     */
    refresh: () => b.invoke("cloud", "refresh") as Promise<CloudState>,
  };
}
export type CloudApi = ReturnType<typeof createCloudApi>;
