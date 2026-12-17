// Test helpers for the accessibility checks (Plan D Task 3). Never imported by app code.
// jsdom has no layout, so color-contrast and region are off here; scripts/nyx-capture/a11y.cjs
// runs every rule in a real window.
import axe from "axe-core";
import type { UserEvent } from "@testing-library/user-event";

export type AxeFinding = { id: string; impact: string; nodes: number; targets: string[] };

export const BLOCKING_IMPACTS: ReadonlySet<string> = new Set(["serious", "critical"]);

export async function runAxe(container: HTMLElement): Promise<AxeFinding[]> {
  // An empty container passes every rule, which is how a blank screen would slip through.
  if (container.querySelector("*") === null) throw new Error("runAxe: empty container, nothing to check");
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact ?? "minor",
    nodes: v.nodes.length,
    targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
  }));
}

export function blockingFindings(findings: AxeFinding[]): AxeFinding[] {
  return findings.filter((f) => BLOCKING_IMPACTS.has(f.impact));
}

export function formatFindings(findings: AxeFinding[]): string {
  return findings.map((f) => `${f.id} (${f.impact}, ${f.nodes}): ${f.targets.join(" | ")}`).join("\n");
}

const TABBABLE =
  "a[href], area[href], button, input:not([type=hidden]), select, textarea, summary, iframe, [tabindex], [contenteditable]:not([contenteditable=false])";

function isHiddenFromTab(el: HTMLElement): boolean {
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    if (node.hidden || node.hasAttribute("inert")) return true;
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return true;
  }
  return false;
}

/** Elements a Tab key press can land on, in tab order (positive tabindex first, then DOM order). */
export function tabStops(root: HTMLElement): HTMLElement[] {
  const found = Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) => !el.matches(":disabled") && el.tabIndex >= 0 && !isHiddenFromTab(el),
  );
  const positive = found.filter((el) => el.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
  return [...positive, ...found.filter((el) => el.tabIndex === 0)];
}

/** Elements under root that carry a tabindex above zero (they reorder the Tab sequence). */
export function positiveTabindex(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>("[tabindex]")).filter((el) => el.tabIndex > 0);
}

/** Presses Tab from the top of the page and returns each element focus lands on inside root, stopping when it leaves or repeats. */
export async function walkTab(user: UserEvent, root: HTMLElement, max = 200): Promise<HTMLElement[]> {
  (document.activeElement as HTMLElement | null)?.blur();
  const visited: HTMLElement[] = [];
  for (let i = 0; i < max; i++) {
    await user.tab();
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body || !root.contains(el) || visited.includes(el)) break;
    visited.push(el);
  }
  return visited;
}

const describeEl = (el: HTMLElement) => {
  const label = el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 30) || el.getAttribute("placeholder") || "";
  return el.tagName.toLowerCase() + (label ? " " + JSON.stringify(label) : "");
};

/**
 * What a Tab walk got wrong, as readable lines (empty when fine). A component may forward focus from a
 * stop to a child (Radix roving groups), and focusing a tab may open its panel, so stops are matched
 * after the walk: a stop is reached when it or something inside it took focus.
 */
export function tabWalkProblems(walked: HTMLElement[], stops: HTMLElement[]): string[] {
  const problems: string[] = [];
  walked.forEach((el, i) => {
    if (i > 0 && !(walked[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) {
      problems.push("focus went backwards in the page: " + describeEl(walked[i - 1]) + " then " + describeEl(el));
    }
    if (!stops.some((stop) => stop === el || stop.contains(el))) {
      problems.push("focus landed on something that is not a tab stop: " + describeEl(el));
    }
  });
  for (const stop of stops) {
    if (!walked.some((el) => el === stop || stop.contains(el))) problems.push("Tab never reached " + describeEl(stop));
  }
  return problems;
}
