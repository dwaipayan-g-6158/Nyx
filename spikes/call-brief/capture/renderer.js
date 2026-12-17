"use strict";

(() => {
  const api = window.captureApi;
  const $ = (id) => document.getElementById(id);
  const startBtn = $("start");
  const stopBtn = $("stop");
  let run = null; // the live capture: { streams, ctx, taps, startedAt }
  let used = false;
  let confirmedAt = null;
  let timer = null;

  const mode = () => document.querySelector("input[name=mode]:checked").value;

  function setStatus(text, state) {
    $("status").textContent = text;
    if (state) document.body.dataset.state = state;
  }

  function refresh() {
    const announced = mode() === "announced";
    $("confirm-row").hidden = !announced;
    startBtn.disabled = used || (announced && confirmedAt === null);
    stopBtn.disabled = !run;
  }

  document.querySelectorAll("input[name=mode]").forEach((r) => r.addEventListener("change", refresh));
  $("confirm").addEventListener("change", (e) => {
    confirmedAt = e.target.checked ? Date.now() : null;
    refresh();
  });

  // The red bar, the title prefix and the overlay icon all follow the recorder state held in main.
  api.onState(({ state, indicator }) => {
    $("rec-bar").hidden = !indicator;
    if (indicator) {
      const t0 = performance.now();
      timer = setInterval(() => {
        const s = Math.floor((performance.now() - t0) / 1000);
        $("elapsed").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
      }, 250);
    } else if (timer) {
      clearInterval(timer);
      timer = null;
    }
    document.body.dataset.state = state;
  });

  // Level of the last 256 ms batch, falling 6 dB per batch so short sounds stay visible.
  const levels = { you: -96, them: -96 };
  function showLevel(track, data) {
    let sum = 0;
    for (let i = 0; i < data.length; i += 1) sum += data[i] * data[i];
    const db = Math.max(-96, Math.round(20 * Math.log10(Math.sqrt(sum / data.length) || 1e-5)));
    levels[track] = Math.max(db, levels[track] - 6);
    $("meter-" + track).value = levels[track];
    $("db-" + track).textContent = levels[track] + " dB";
  }

  function tap(ctx, track, mediaTrack) {
    const source = ctx.createMediaStreamSource(new MediaStream([mediaTrack]));
    // No output: nothing is played back, so the loopback cannot feed itself and the mic file cannot leak into Them.
    const node = new AudioWorkletNode(ctx, "pcm-tap", {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: "explicit",
      processorOptions: { track },
    });
    const t = { source, node, onFlushed: null };
    node.port.onmessage = (e) => {
      if (e.data.flushed) {
        if (t.onFlushed) t.onFlushed();
        return;
      }
      showLevel(track, e.data.data);
      api.pcm(e.data);
    };
    source.connect(node);
    t.flush = () => new Promise((resolve) => {
      t.onFlushed = resolve;
      node.port.postMessage("flush");
      setTimeout(resolve, 2000);
    });
    return t;
  }

  function teardown(r) {
    for (const s of r.streams) s.getTracks().forEach((t) => t.stop());
    if (r.ctx && r.ctx.state !== "closed") r.ctx.close().catch(() => {});
  }

  const infoReady = api.info();

  startBtn.addEventListener("click", async (event) => {
    const info = await infoReady;
    const begin = await api.begin({ type: event.type, isTrusted: event.isTrusted, mode: mode(), confirmedAt });
    if (!begin.ok) {
      setStatus(begin.error, "error");
      return;
    }
    used = true;
    const r = { streams: [], ctx: null, taps: [] };
    run = r;
    refresh();
    setStatus("Starting capture...", "recording");
    try {
      // getDisplayMedia needs video; the video track is stopped at once, only the loopback audio is kept.
      // The loopback track defaults to AGC, echo cancellation and noise suppression all on (measured), which
      // would reshape the other side's voice, so they are switched off here.
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      r.streams.push(display);
      display.getVideoTracks().forEach((t) => t.stop());
      const loopback = display.getAudioTracks()[0];
      if (!loopback) throw new Error("system audio was not shared");
      let micTrack = null;
      if (!info.loopbackOnly) {
        const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } });
        r.streams.push(mic);
        micTrack = mic.getAudioTracks()[0];
      }
      r.ctx = new AudioContext({ sampleRate: 16000, latencyHint: "playback" });
      if (r.ctx.sampleRate !== 16000) throw new Error("AudioContext runs at " + r.ctx.sampleRate + " Hz, not 16000");
      await r.ctx.audioWorklet.addModule("recorder-worklet.js");
      r.taps = [tap(r.ctx, "them", loopback)];
      if (micTrack) r.taps.unshift(tap(r.ctx, "you", micTrack));
      await r.ctx.resume();
      const micLabel = micTrack ? micTrack.label : "off (loopback only)";
      await api.started({
        echoCancellation: micTrack ? micTrack.getSettings().echoCancellation === true : false,
        devices: {
          mic: micLabel,
          loopback: loopback.label,
          settings: { mic: micTrack ? micTrack.getSettings() : null, loopback: loopback.getSettings() },
        },
      });
      setStatus("Recording: microphone " + micLabel + " + system audio", "recording");
    } catch (err) {
      teardown(r);
      run = null;
      await api.abort(String((err && err.message) || err));
      setStatus("Could not start: " + ((err && err.message) || err), "error");
      refresh();
    }
  });

  stopBtn.addEventListener("click", async () => {
    const r = run;
    if (!r) return;
    run = null;
    stopBtn.disabled = true;
    setStatus("Saving...", "recording");
    await Promise.all(r.taps.map((t) => t.flush()));
    teardown(r);
    const res = await api.end();
    if (res.ok) {
      $("result").hidden = false;
      $("result").textContent = "Saved to " + res.dir;
      setStatus("Stopped. Restart the app for another recording.", "stopped");
    } else {
      setStatus("Stop failed: " + res.error, "error");
    }
    refresh();
  });

  infoReady.then((info) => {
    const mic = info.loopbackOnly ? "off (loopback-only test run). " : info.fakeDevices ? "file-fed fake device (test run). " : "system default. ";
    $("info").textContent = "Microphone: " + mic + "Profile: " + info.userData;
    document.body.dataset.fake = String(info.fakeDevices);
    document.body.dataset.loopbackOnly = String(info.loopbackOnly);
    $("row-you").hidden = info.loopbackOnly;
    if (info.loopbackOnly) document.querySelector(".lead").textContent = "Test run: records system audio only, no microphone. Nothing leaves this PC.";
  });
  refresh();
})();
