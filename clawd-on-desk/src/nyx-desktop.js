"use strict";

const desktop = (() => {
  const el = key => document.getElementById("nyx-" + key);
  const api = window.minicpm;
  const preview = el("preview");
  let attached = null;
  let source = "file";
  let original = "";
  let request = 0;
  function status(text) { el("tools-status").textContent = text; }
  async function load(kind) {
    const id = ++request;
    preview.value = "";
    status("Reading locally…");
    try {
      const text = await api.readContext(kind);
      if (request !== id) return;
      if (text === null) return status("");
      source = kind;
      original = text;
      preview.value = text;
      status(text ? "Review the text. Attach to search it locally and see matching quotes." : "No readable text found.");
    } catch {
      if (request === id) status(kind === "snip" ? "Copy a snip first and check Windows OCR language support." : "Could not read the file. Try an unlocked document under 10 MB.");
    }
  }
  el("file").onclick = () => load("file");
  el("snip").hidden = !api?.windowsSpeech;
  el("snip").onclick = () => load("snip");
  function badge() {
    el("attachment")?.remove();
    if (!attached || !inputEl) return;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.id = "nyx-attachment";
    remove.textContent = `Remove source (${attached.count} passages) ×`;
    remove.onclick = () => { attached = null; badge(); inputEl.dispatchEvent(new Event("input")); };
    inputEl.closest(".voice-row").before(remove);
  }
  el("attach").onclick = () => {
    if (!preview.value.trim()) return status("Choose a file or copy a screen snip first.");
    attached = window.nyxIndex.build(preview.value.slice(0, 50000), preview.value === original ? source : "edited");
    badge();
    nyx.close();
  };
  function take() {
    const value = attached;
    attached = null;
    badge();
    return value;
  }
  function clearPreview() {
    request++;
    original = "";
    preview.value = "";
    status("");
  }
  async function reminders(change) {
    const list = el("reminders");
    try {
      const items = await api.reminders(change);
      list.replaceChildren();
      for (const item of items) {
        const row = document.createElement("p");
        row.textContent = `${new Date(item.when).toLocaleString()} · ${item.text} `;
        const remove = document.createElement("button");
        remove.textContent = "Cancel";
        remove.onclick = () => reminders({ cancel: item.id });
        row.append(remove);
        list.append(row);
      }
      el("reminder-error").textContent = "";
      if (change?.text) el("task").value = "";
    } catch { el("reminder-error").textContent = "Use a future date and a short task. Limit: 40 reminders."; }
  }
  el("schedule").onclick = () => reminders({ text: el("task").value.trim(), when: new Date(el("due").value).getTime() });
  el("tasks").ontoggle = () => { if (el("tasks").open) reminders(); };

  return { badge, clearPreview, take, get attached() { return !!attached; } };
})();
