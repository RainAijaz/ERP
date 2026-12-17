"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

// Generate stable content versions once at startup. Browser/CDN caches may keep
// each version; changed styles always receive a new URL alongside new templates.
const createStylesheetAssetUrls = (publicRoot = path.resolve(__dirname, "../../../public")) => {
  const urls = {};
  for (const [key, filename] of [["styles", "styles.css"], ["mobile", "mobile.css"]]) {
    let version;
    try {
      version = createHash("sha256").update(fs.readFileSync(path.join(publicRoot, filename))).digest("hex").slice(0, 20);
    } catch (err) {
      console.error("Error in StylesheetAssetsService:", err);
      // A missing/unreadable stylesheet must not take down the ERP service.
      version = `fallback-${Date.now()}`;
    }
    urls[key] = `/${filename}?v=${version}`;
  }
  return Object.freeze(urls);
};

module.exports = { createStylesheetAssetUrls };
