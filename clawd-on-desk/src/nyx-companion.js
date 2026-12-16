"use strict";

const nyx = (() => {
  const api = window.minicpm;
  const memory = window.nyxMemory;
  const prefs = { live: true, silence: false, language: "", engine: "", aloud: true, auto: false, voice: "", rate: 0, ...JSON.parse(localStorage.getItem("nyx.voice") || "{}") };
  const panel = document.getElementById("nyx-panel");
  const el = id => document.getElementById("nyx-" + id);
  const persist = () => localStorage.setItem("nyx.voice", JSON.stringify(prefs));
  if (/^zh(?:-|$)/i.test(prefs.language)) { prefs.language = "en"; persist(); }
  const native = api?.windowsSpeech;
  let speaking = false;
  let generation = 0;
  let last = "";
  let notice = "";
  function update() {
    if (typeof window.onSpeechState === 'function') window.onSpeechState(speaking);
    el("sample").textContent = speaking ? "Stop" : "Preview";
    if (notice) el("feedback").textContent = notice;
    const btn = el("audio");
    if (!btn) return;
    btn.textContent = speaking ? "■" : "▶";
    btn.hidden = !last;
    btn.title = speaking ? "Stop speaking" : "Read last reply";
    btn.setAttribute("aria-label", btn.title);
    btn.classList.toggle("active", speaking);
    const msg = document.getElementById("voice-status");
    if (notice && msg) {
      msg.textContent = notice;
      scheduleLiveMeasure(320);
    }
  }
  function animate(state) { api?.voiceState?.(state); }
  let audioContext, source, queue = Promise.resolve();
  function stop() {
    generation++;
    queue = Promise.resolve();
    source?.stop();
    source = null;
    if (!speaking) return;
    speaking = false;
    if (native) api.stopSpeech();
    else window.speechSynthesis?.cancel();
    animate("idle");
    update();
  }
  async function neural(text, id) {
    const data = await api.neural({ text, voice: prefs.engine, rate: prefs.rate });
    if (generation !== id) return;
    audioContext ||= new AudioContext();
    await audioContext.resume();
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const buffer = await audioContext.decodeAudioData(bytes.buffer);
    if (generation !== id) return;
    source = audioContext.createBufferSource();
    // Feed silence through the output device before the first phoneme.
    const lead = Math.ceil(buffer.sampleRate * 0.28);
    const padded = audioContext.createBuffer(buffer.numberOfChannels, buffer.length + lead, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) padded.copyToChannel(buffer.getChannelData(ch), ch, lead);
    source.buffer = padded;
    source.connect(audioContext.destination);
    await new Promise(resolve => { source.onended = resolve; source.start(); });
    if (generation === id) source = null;
  }
  async function play(text, id) {
    if (generation !== id) return;
    speaking = true;
    animate("speaking");
    update();
    try {
      if (native && prefs.engine) {
        try { return await neural(text, id); }
        catch {
          if (generation !== id) return;
          prefs.engine = el("engine").value = "";
          persist();
          notice = "Kokoro unavailable. Using Windows speech.";
        }
      }
      if (native) await api.speak({ text, voice: prefs.voice, rate: prefs.rate });
      else {
        const voices = speechSynthesis.getVoices().filter(v => v.localService);
        if (!voices.length) throw new Error("No offline voice");
        const u = new SpeechSynthesisUtterance(text);
        u.voice = voices.find(v => v.name === prefs.voice) || voices[0];
        u.rate = 1 + prefs.rate / 10;
        await new Promise((resolve, reject) => {
          u.onend = resolve;
          u.onerror = reject;
          speechSynthesis.speak(u);
        });
      }
    } catch {
      if (generation === id) notice = "Speech unavailable. Check your installed voices.";
    } finally {
      if (generation === id) {
        speaking = false;
        animate("idle");
        update();
      }
    }
  }
  function stream(force = false) {
    stop();
    const id = generation;
    last = notice = "";
    const feed = sentenceStream(text => {
      if (generation !== id || (!force && !prefs.aloud)) return;
      queue = queue.then(() => play(text, id));
    });
    return (delta, final = false) => {
      if (generation !== id) return;
      last += delta;
      feed(delta, final);
      if (final) update();
    };
  }
  async function drained() {
    const id = generation;
    await queue;
    return generation === id;
  }
  function speak(text, force = false) { stream(force)(text, true); return drained(); }
  function button(label, action) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.onclick = action;
    return b;
  }
  function attach(row) {
    const audio = button("▶", () => speaking ? stop() : speak(last, true));
    audio.id = "nyx-audio";
    const tools = button("⋯", () => open());
    tools.id = "nyx-tools";
    tools.title = "Nyx settings and tools";
    tools.setAttribute("aria-label", tools.title);
    row.append(audio, tools);
    update();
  }
  function renderNotes() {
    const list = el("notes");
    list.replaceChildren();
    const data = memory.read();
    data.notes.forEach((note, index) => {
      const row = document.createElement("div");
      const field = document.createElement("input");
      field.value = note;
      field.maxLength = 200;
      field.setAttribute("aria-label", `Memory ${index + 1}`);
      row.append(field, button("Save", () => {
        if (memory.edit(index, field.value)) history = [];
        renderNotes();
      }), button("Delete", () => { memory.remove(index); history = []; renderNotes(); }));
      list.append(row);
    });
    el("recent").textContent = data.recent.map(m => `${m.role === "user" ? "You" : "Nyx"}: ${m.content}`).join("\n") || "No saved conversation.";
    el("recall").checked = data.recall;
    el("count").textContent = memory.error || `${data.notes.length}/12 notes · Encrypted locally`;
  }
  function open() {
    if (pttState === "transcribing") return;
    clearFade();
    endConversation();
    stop();
    renderNotes();
    content.hidden = true;
    panel.hidden = false;
    setBubbleSize(338, 336);
    el("back").focus();
  }
  function close() {
    if (panel.hidden) return;
    desktop.clearPreview();
    panel.hidden = true;
    content.hidden = false;
    inputEl?.focus();
    inputEl?.dispatchEvent(new Event("input"));
  }
  el("back").onclick = close;
  panel.addEventListener("keydown", e => { if (e.key === "Escape") { e.preventDefault(); close(); } });
  for (const group of panel.querySelectorAll("details")) {
    group.addEventListener("toggle", () => { if (group.open) group.scrollIntoView({block: "start"}); });
  }
  el("add").onclick = () => {
    const field = el("note");
    if (memory.edit(memory.read().notes.length, field.value)) {
      field.value = "";
    }
    renderNotes();
  };
  el("recall").onchange = e => { memory.recall(e.target.checked); history = []; renderNotes(); };
  el("clear").onclick = () => {
    if (!confirm("Delete all saved notes and conversation history on this device?")) return;
    if (memory.clear() === false) { renderNotes(); return; }
    history = [];
    thread.clear();
    last = "";
    update();
    renderNotes();
    close();
    void showAsk();
  };
  for (const key of ["aloud", "auto", "silence", "live"]) {
    el(key).checked = prefs[key];
    el(key).onchange = e => { prefs[key] = e.target.checked; persist(); if (!prefs.aloud) stop(); };
  }
  el("rate").value = prefs.rate;
  el("rate").oninput = e => { prefs.rate = Number(e.target.value); persist(); };
  el("voice").onchange = e => { prefs.voice = e.target.value; persist(); };
  el("sample").onclick = () => speaking ? stop() : speak("Hi, I’m Nyx. This is my voice.", true);
  el("language").value = prefs.language;
  el("language").onchange = e => { prefs.language = e.target.value; persist(); };
  el("natural").hidden = !native;
  el("engine").value = prefs.engine;
  el("engine").onchange = e => {
    stop();
    prefs.engine = e.target.value;
    persist();
    el("feedback").textContent = "";
  };
  el("install").onclick = async () => {
    stop();
    el("install").disabled = true;
    el("feedback").textContent = "Preparing local voices…";
    try {
      await api.installVoice();
      prefs.engine = el("engine").value = "af_heart";
      persist();
      el("feedback").textContent = "Ready · Heart selected. Try Preview.";
    } catch { el("feedback").textContent = "Voice setup failed. Check your connection and retry."; }
    finally { el("install").disabled = false; }
  };
  async function voices() {
    const select = el("voice");
    const names = native ? await api.voices() : window.speechSynthesis?.getVoices().filter(v => v.localService).map(v => v.name) || [];
    select.replaceChildren(new Option("System voice", ""), ...names.map(name => new Option(name, name)));
    select.value = names.includes(prefs.voice) ? prefs.voice : "";
    prefs.voice = select.value;
  }
  if (!native) window.speechSynthesis?.addEventListener("voiceschanged", voices);
  voices().catch(() => { el("sample").textContent = "Retry voice"; });
  function remember(text) {
    const match = text.match(/^remember (?:that )?(.+)$/i);
    if (!match) return false;
    const ok = memory.edit(memory.read().notes.length, match[1]);
    const answer = ok ? "Saved on this device. Manage notes in ⋯ → Memory." : memory.error || "Use up to 12 notes of 200 characters each.";
    return answer;
  }
  return { forgetReply() { stop(); last = ""; update(); }, attach, stream, drained, speak, stop, animate, close, remember, prefs, memory, get panelOpen() { return !panel.hidden; }, get speaking() { return speaking; } };
})();
