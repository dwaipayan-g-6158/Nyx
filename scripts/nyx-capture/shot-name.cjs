"use strict";

const PART_MAX = 40;

function slug(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, PART_MAX)
    .replace(/-+$/, "");
}

// Last path segment of the url without extension, query or hash.
function pageName(url) {
  const last = String(url || "").split(/[?#]/)[0].split("/").pop() || "";
  return last.replace(/\.[^.]*$/, "");
}

function shotName(index, title, url) {
  const parts = [slug(pageName(url)), slug(title)].filter(Boolean);
  return String(index).padStart(2, "0") + "-" + (parts.join("-") || "page") + ".png";
}

module.exports = { shotName };
