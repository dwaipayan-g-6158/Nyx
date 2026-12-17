// Microphone list and the level meter for the voice settings.
export type Mic = { deviceId: string; label: string };

export async function listMics(media: MediaDevices = navigator.mediaDevices): Promise<Mic[]> {
  const devices = await media.enumerateDevices();
  return devices
    .filter((d) => d.kind === "audioinput")
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}

/** Opens the chosen mic only while the test runs and reports an RMS level (0..1) 20 times a second. */
export function createMicTest(o: {
  media?: MediaDevices;
  audio?: () => AudioContext;
  setIntervalFn?: (fn: () => void, ms: number) => unknown;
  clearIntervalFn?: (id: unknown) => void;
} = {}) {
  const setI = o.setIntervalFn ?? ((fn: () => void, ms: number) => setInterval(fn, ms));
  const clearI = o.clearIntervalFn ?? ((id: unknown) => clearInterval(id as ReturnType<typeof setInterval>));
  const listeners = new Set<(level: number) => void>();
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let timer: unknown = null;
  let run = 0;

  function stop() {
    run++;
    if (timer !== null) clearI(timer);
    timer = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    ctx?.close().catch(() => {});
    ctx = null;
  }

  async function start(deviceId?: string) {
    stop();
    const id = run;
    const audio: MediaTrackConstraints = deviceId ? { deviceId: { exact: deviceId } } : {};
    const s = await (o.media ?? navigator.mediaDevices).getUserMedia({ audio });
    if (id !== run) { s.getTracks().forEach((t) => t.stop()); return; }
    stream = s;
    const c = (o.audio ?? (() => new AudioContext()))();
    ctx = c;
    await c.resume();
    if (id !== run) return;
    const analyser = c.createAnalyser();
    analyser.fftSize = 256;
    c.createMediaStreamSource(s).connect(analyser);
    const data = new Float32Array(analyser.fftSize || 256);
    timer = setI(() => {
      analyser.getFloatTimeDomainData(data);
      let power = 0;
      for (const x of data) power += x * x;
      const level = Math.min(1, Math.sqrt(power / data.length));
      for (const cb of listeners) cb(level);
    }, 50);
  }

  return {
    start,
    stop,
    onLevel(cb: (level: number) => void) { listeners.add(cb); return () => { listeners.delete(cb); }; },
  };
}
