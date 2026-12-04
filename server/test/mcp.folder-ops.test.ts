import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createApp, type AppHandle } from "../src/app";

let dir!: string;
let handle!: AppHandle;
let client!: Client;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "brain-mcp-folders-"));
  handle = createApp({ vaultDir: dir, gitAutocommit: false });
  const transport = new StreamableHTTPClientTransport(new URL("http://localhost/mcp"), {
    fetch: ((input: string | URL | Request, init?: RequestInit) =>
      handle.app.handle(new Request(input, init))) as unknown as typeof fetch,
  });
  client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(transport);
});
afterEach(async () => {
  await client.close();
  await rm(dir, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown>) {
  const r = await client.callTool({ name, arguments: args });
  return { isError: !!r.isError, body: JSON.parse((r.content as Array<{ text: string }>)[0]!.text) };
}

async function put(p: string, content: string) {
  const r = await call("write_note", { path: p, content });
  expect(r.isError).toBe(false);
}

describe("mkdir_folder", () => {
  test("creates a folder; write_note into it works without prior mkdir", async () => {
    const mk = await call("mkdir_folder", { path: "work/plans" });
    expect(mk.isError).toBe(false);
    expect(mk.body.ok).toBe(true);

    await put("work/plans/a.md", "x");
    // mkdir is idempotent on an existing folder
    const again = await call("mkdir_folder", { path: "work/plans" });
    expect(again.isError).toBe(false);
  });

  test("refuses to escape the vault", async () => {
    const r = await call("mkdir_folder", { path: "../outside" });
    expect(r.isError).toBe(true);
  });
});

describe("delete_folder", () => {
  test("deletes an empty folder (the original MCP-gap case)", async () => {
    await put("work/seed.md", "x");
    await call("delete_note", { path: "work/seed.md" });

    const del = await call("delete_folder", { path: "work" });
    expect(del.isError).toBe(false);
    expect(del.body.ok).toBe(true);
    expect(del.body.trashed.startsWith(".brain/trash/")).toBe(true);
  });

  test("deletes a folder with notes under it, into trash", async () => {
    await put("work/a.md", "a");
    await put("work/sub/b.md", "b");

    const del = await call("delete_folder", { path: "work" });
    expect(del.isError).toBe(false);

    const read = await call("read_note", { path: "work/a.md" });
    expect(read.isError).toBe(true);
    expect(read.body.code).toBe("NOT_FOUND");
  });

  test("deleting a missing folder is NOT_FOUND, not silent ok", async () => {
    const del = await call("delete_folder", { path: "never-was" });
    expect(del.isError).toBe(true);
    expect(del.body.code).toBe("NOT_FOUND");
  });

  test("refuses to delete the vault root", async () => {
    // Empty path is rejected by the tool schema before it reaches the vault.
    const r = await client.callTool({ name: "delete_folder", arguments: { path: "" } });
    expect(r.isError).toBe(true);
    const del = await call("delete_folder", { path: ".brain" });
    expect(del.isError).toBe(true);
    expect(del.body.code).toBe("INVALID_PATH");
  });

  test("refuses to escape the vault", async () => {
    const del = await call("delete_folder", { path: "../outside" });
    expect(del.isError).toBe(true);
  });
});

describe("list_trash + restore_from_trash", () => {
  test("delete → list → restore round trip brings the note back", async () => {
    await put("work/lost.md", "recoverable");

    const del = await call("delete_note", { path: "work/lost.md" });
    expect(del.isError).toBe(false);
    const trashedAt = del.body.trashed as string;

    const list = await call("list_trash", {});
    expect(list.isError).toBe(false);
    const entries = list.body as Array<{ path: string; is_dir: boolean }>;
    const hit = entries.find((e) => e.path === trashedAt);
    expect(hit).toBeDefined();

    const res = await call("restore_from_trash", { trash_path: trashedAt });
    expect(res.isError).toBe(false);
    expect(res.body.path).toBe("work/lost.md");

    const read = await call("read_note", { path: "work/lost.md" });
    expect(read.isError).toBe(false);
    expect(read.body.content).toBe("recoverable");
  });

  test("restoring a non-trash path is rejected", async () => {
    const r = await call("restore_from_trash", { trash_path: "work/normal.md" });
    expect(r.isError).toBe(true);
  });

  test("folder delete lands in trash and restores whole tree", async () => {
    await put("work/deep/one.md", "1");
    await put("work/deep/two.md", "2");

    const del = await call("delete_folder", { path: "work" });
    expect(del.isError).toBe(false);

    const res = await call("restore_from_trash", { trash_path: del.body.trashed });
    expect(res.isError).toBe(false);

    const read = await call("read_note", { path: "work/deep/one.md" });
    expect(read.isError).toBe(false);
    expect(read.body.content).toBe("1");
  });
});
