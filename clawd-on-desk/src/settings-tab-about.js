"use strict";

(function initSettingsTabAbout(root) {
  let runtime = null;
  let helpers = null;
  let ops = null;

  function t(key) {
    return helpers.t(key);
  }

  // "Created with love {heart} by Zoho and Dwai": the heart is a slot so each language can place it, and it beats.
  // The accessible name is the sentence without the slot; the heart itself is decoration.
  const HEART_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">'
    + '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>';

  function createCredit() {
    const text = t("aboutCredit");
    const parts = text.split("{heart}");
    const wrap = document.createElement("div");
    wrap.className = "about-credit";
    wrap.setAttribute("role", "img");
    wrap.setAttribute("aria-label", text.replace("{heart}", "").replace(/\s{2,}/g, " ").trim());
    const before = document.createElement("span");
    before.setAttribute("aria-hidden", "true");
    before.textContent = (parts[0] || "").trimEnd();
    const heart = document.createElement("span");
    heart.className = "about-heart";
    heart.setAttribute("aria-hidden", "true");
    heart.innerHTML = HEART_SVG;
    const after = document.createElement("span");
    after.setAttribute("aria-hidden", "true");
    after.textContent = (parts[1] || "").trimStart();
    wrap.appendChild(before);
    wrap.appendChild(heart);
    wrap.appendChild(after);
    return wrap;
  }

  const STATIC_ABOUT_KEYS = ["repoUrl", "modelRepoUrl", "license", "copyright", "upstreamRepoUrl", "upstreamLabel", "heroSvgContent"];
  function fetchAboutInfo() {
    if (!window.settingsAPI || typeof window.settingsAPI.getAboutInfo !== "function") {
      return Promise.resolve(runtime.about.infoCache || null);
    }
    return window.settingsAPI.getAboutInfo().then((info) => {
      if (!info) return runtime.about.infoCache || null;
      const merged = { ...(runtime.about.infoCache || {}) };
      for (const key of STATIC_ABOUT_KEYS) {
        if (info[key] != null) merged[key] = info[key];
      }
      merged.version = info.version;
      merged.appName = info.appName;
      runtime.about.infoCache = merged;
      return merged;
    }).catch(() => runtime.about.infoCache || null);
  }

  function handleAboutLogoClick(logoWrap) {
    const slot = logoWrap.querySelector("#shake-slot");
    if (slot) {
      slot.classList.remove("shake");
      void slot.getBoundingClientRect();
      slot.classList.add("shake");
      const onEnd = () => {
        slot.classList.remove("shake");
        slot.removeEventListener("animationend", onEnd);
      };
      slot.addEventListener("animationend", onEnd);
    }
    runtime.about.clickCount++;
    if (runtime.about.clickCount >= 7) {
      runtime.about.clickCount = 0;
      ops.showToast(t("aboutEasterEggToast"), { ttl: 5000 });
    }
  }

  function buildAboutLinkRow(label, url, displayText) {
    const row = document.createElement("div");
    row.className = "about-info-row";
    const l = document.createElement("div");
    l.className = "about-info-label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "about-info-value";
    const a = document.createElement("a");
    a.href = "#";
    a.textContent = displayText;
    a.addEventListener("click", (e) => {
      e.preventDefault();
      helpers.openExternalSafe(url);
    });
    v.appendChild(a);
    row.appendChild(l);
    row.appendChild(v);
    return row;
  }

  function buildAboutLicenseRow(info) {
    const row = document.createElement("div");
    row.className = "about-info-row";
    const label = document.createElement("div");
    label.className = "about-info-label";
    label.textContent = t("aboutLicenseLabel");
    const value = document.createElement("div");
    value.className = "about-info-value about-license-value";

    const parts = [];
    if (info.license) parts.push(info.license);
    if (info.copyright) parts.push(info.copyright);

    if (parts.length > 0) {
      const text = document.createElement("span");
      text.textContent = parts.join(" · ");
      value.appendChild(text);
    }

    if (info.upstreamRepoUrl && info.upstreamLabel) {
      if (value.childNodes.length > 0) {
        value.appendChild(document.createTextNode(" · "));
      }
      const prefix = document.createElement("span");
      prefix.textContent = t("aboutBasedOnUpstream") + " ";
      value.appendChild(prefix);
      const link = document.createElement("a");
      link.href = "#";
      link.textContent = info.upstreamLabel;
      link.addEventListener("click", (e) => {
        e.preventDefault();
        helpers.openExternalSafe(info.upstreamRepoUrl);
      });
      value.appendChild(link);
    }

    row.appendChild(label);
    row.appendChild(value);
    return row;
  }

  function formatCleanupSummary(result) {
    const summary = result && result.cleanup && result.cleanup.summary;
    if (!summary) return t("aboutCleanupSuccess");
    const failed = Number(summary.failed || 0);
    let text = t("aboutCleanupSuccess")
      .replace("{removed}", String(Number(summary.entriesRemoved || 0)))
      .replace("{affected}", String(Number(summary.agentsAffected || 0)))
      .replace("{failed}", String(failed));
    const hasKiroNote = Array.isArray(result.cleanup.agents)
      && result.cleanup.agents.some((agent) =>
        agent
        && agent.agentId === "kiro-cli"
        && Array.isArray(agent.notes)
        && agent.notes.length > 0
      );
    if (hasKiroNote) text += " " + t("aboutCleanupKiroNote");
    return text;
  }

  function createCleanupFooterAction() {
    const wrap = document.createElement("div");
    wrap.className = "about-cleanup-wrap";
    const button = document.createElement("button");
    button.className = "about-cleanup-button";
    button.type = "button";
    button.textContent = t("aboutCleanupButton");
    const status = document.createElement("div");
    status.className = "about-cleanup-status";

    button.addEventListener("click", () => {
      if (!window.settingsAPI || typeof window.settingsAPI.command !== "function") return;
      if (typeof window.confirm !== "function") {
        status.textContent = t("aboutCleanupFailed");
        return;
      }
      if (!window.confirm(t("aboutCleanupConfirm"))) return;
      button.disabled = true;
      button.textContent = t("aboutCleanupRunning");
      status.textContent = "";
      window.settingsAPI.command("cleanupIntegrations")
        .then((result) => {
          if (!result || result.status !== "ok") {
            throw new Error((result && result.message) || t("aboutCleanupFailed"));
          }
          const message = formatCleanupSummary(result);
          status.textContent = message;
          ops.showToast(message, { ttl: 7000 });
        })
        .catch((err) => {
          const message = t("aboutCleanupFailed") + (err && err.message ? ": " + err.message : "");
          status.textContent = message;
          ops.showToast(message, { ttl: 7000 });
        })
        .finally(() => {
          button.disabled = false;
          button.textContent = t("aboutCleanupButton");
        });
    });

    wrap.appendChild(button);
    wrap.appendChild(status);
    return wrap;
  }

  function render(parent) {
    const hero = document.createElement("div");
    hero.className = "about-hero";

    const logoWrap = document.createElement("div");
    logoWrap.className = "about-logo-wrap";
    logoWrap.title = "Nyx";

    const title = document.createElement("h2");
    title.className = "about-title";
    title.textContent = "Nyx";

    const tagline = document.createElement("p");
    tagline.className = "about-tagline";
    tagline.textContent = t("aboutTagline");

    hero.appendChild(logoWrap);
    hero.appendChild(title);
    hero.appendChild(tagline);
    parent.appendChild(hero);

    const infoSection = document.createElement("section");
    infoSection.className = "section";
    parent.appendChild(infoSection);

    parent.appendChild(createCleanupFooterAction());
    parent.appendChild(createCredit());

    fetchAboutInfo().then((info) => {
      const safe = info || {};

      if (safe.appName) title.textContent = safe.appName;

      if (safe.heroSvgContent) {
        logoWrap.innerHTML = safe.heroSvgContent;
      }
      logoWrap.addEventListener("click", () => handleAboutLogoClick(logoWrap));

      infoSection.innerHTML = "";

      const versionRow = document.createElement("div");
      versionRow.className = "about-info-row";
      const vl = document.createElement("div");
      vl.className = "about-info-label";
      vl.textContent = t("aboutVersionLabel");
      const vvWrap = document.createElement("div");
      vvWrap.style.display = "flex";
      vvWrap.style.alignItems = "center";
      vvWrap.style.gap = "10px";
      const vv = document.createElement("span");
      vv.className = "about-info-value";
      vv.textContent = "v" + (safe.version || "?");
      vvWrap.appendChild(vv);
      versionRow.appendChild(vl);
      versionRow.appendChild(vvWrap);
      infoSection.appendChild(versionRow);

      if (safe.modelRepoUrl) {
        infoSection.appendChild(buildAboutLinkRow(
          t("aboutModelRepositoryLabel"),
          safe.modelRepoUrl,
          safe.modelRepoUrl.replace(/^https?:\/\//, "")
        ));
      }

      if (safe.license || safe.copyright || safe.upstreamRepoUrl) {
        infoSection.appendChild(buildAboutLicenseRow(safe));
      }
    });
  }

  function init(core) {
    runtime = core.runtime;
    helpers = core.helpers;
    ops = core.ops;
    core.tabs.about = {
      render,
    };
  }

  root.ClawdSettingsTabAbout = { init };
})(globalThis);
