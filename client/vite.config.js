import react from "@vitejs/plugin-react-swc";
import { defineConfig, loadEnv } from "vite";

// The browser enforces these limits: only our own scripts run, and data can
// only go to the API and Cloudinary. Added to the built page, so it works on
// every host. nginx.conf adds the headers that can't be set from a page.
const contentSecurityPolicy = (api) => ({
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml: () => {
    const { origin } = new URL(api);
    const files = `${origin} https://res.cloudinary.com`;
    const policy = [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'", // Argon2 is WebAssembly
      "style-src 'self' 'unsafe-inline'", // MUI writes its styles at runtime
      `img-src 'self' data: blob: ${files}`,
      "media-src blob:",
      `connect-src 'self' ${files} ${origin.replace(/^http/, "ws")}`,
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
    ].join("; ");

    return [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: policy },
        injectTo: "head-prepend",
      },
    ];
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    contentSecurityPolicy(
      loadEnv(mode, process.cwd()).VITE_SERVER || "http://localhost:3000"
    ),
  ],
}));
