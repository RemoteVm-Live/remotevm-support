import { registerHooks } from "node:module";

const shimUrl = new URL("./cloudflare-workers-shim.js", import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "cloudflare:workers") {
      return { url: shimUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  }
});
