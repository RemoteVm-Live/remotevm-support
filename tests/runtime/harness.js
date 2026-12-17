import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

export async function createHarness(persistPath) {
  const directory = persistPath || await mkdtemp(join(tmpdir(), "remotevm-support-do-"));
  const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
  const options = convertV4MiniflareOptions({
    modulesRoot: repoRoot,
    modules: [
      { type: "ESModule", path: fileURLToPath(new URL("./do-test-entry.js", import.meta.url)) },
      { type: "ESModule", path: fileURLToPath(new URL("../../src/support-durable-objects.js", import.meta.url)) },
      { type: "ESModule", path: fileURLToPath(new URL("../../src/support-storage.js", import.meta.url)) }
    ],
    compatibilityDate: "2026-12-16",
    durableObjects: {
      VISITOR_CONVERSATION: { className: "VisitorConversation", useSQLite: true },
      SUPPORT_DIRECTORY: { className: "SupportDirectory", useSQLite: true }
    },
    resourcePersistencePath: directory
  });
  const miniflare = new Miniflare(options);
  await miniflare.ready;
  return {
    directory,
    miniflare,
    async close(remove = !persistPath) {
      await miniflare.dispose();
      if (remove) await rm(directory, { recursive: true, force: true });
    },
    async visitor(name) {
      const namespace = await miniflare.getDurableObjectNamespace("VISITOR_CONVERSATION");
      return namespace.get(namespace.idFromName(name));
    },
    async directoryStub(name = "support-directory") {
      const namespace = await miniflare.getDurableObjectNamespace("SUPPORT_DIRECTORY");
      return namespace.get(namespace.idFromName(name));
    }
  };
}

export async function call(stub, payload) {
  const response = await stub.fetch("http://do.test/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  return response.json();
}
