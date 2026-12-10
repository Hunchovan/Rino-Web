import { fileURLToPath } from "node:url";
import { previewMode } from "./site/preview-mode.mjs";

export default {
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
  async redirects() {
    return previewMode ? [{ source: "/summary-subscriptions.html", destination: "/planos", permanent: false }] : [];
  },
};
