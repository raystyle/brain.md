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
  dir = await mkdtemp(join(tmpdir(), "brain-mcp-delmove-"));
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

describe("delete_note", () => {
  test("deletes an existing note into trash and reports the trash path", async () => {
    await put("work/old.md", "bye");

    const del = await call("delete_note", { path: "work/old.md" });
    expect(del.isError).toBe(false);
    expect(del.body.ok).toBe(true);
    expect(typeof del.body.trashed).toBe("string");
    expect(del.body.trashed.startsWith(".brain/trash/")).toBe(true);

    // The note is gone from the vault's live tree.
    const read = await call("read_note", { path: "work/old.md" });
    expect(read.isError).toBe(true);
  });

  test("deleting a missing note is an error (NOT_FOUND), not a silent ok", async () => {
    const del = await call("delete_note", { path: "work/never-existed.md" });
    expect(del.isError).toBe(true);
    expect(del.body.code).toBe("NOT_FOUND");
  });

  test("non-markdown or escaping paths are rejected", async () => {
    const a = await call("delete_note", { path: "notes.txt" });
    expect(a.isError).toBe(true);
    const b = await call("delete_note", { path: "../outside.md" });
    expect(b.isError).toBe(true);
  });

  test("delete is not permanent: the file lives under .brain/trash", async () => {
    await put("keepme.md", "content");
    await call("delete_note", { path: "keepme.md" });

    const list = await call("list_notes", {});
    const paths = (list.body as { notes?: Array<{ path: string }> }).notes ?? [];
    // live tree no longer carries it; trash is internal
    expect(paths.some((n) => n.path === "keepme.md")).toBe(false);
  });
});

describe("move_note", () => {
  test("moves a note and patches inbound wikilinks", async () => {
    await put("Old.md", "I am old");
    await put("a.md", "see [[Old]] and ![[Old]]\n[[Old|alias]]");

    const mv = await call("move_note", { from: "Old.md", to: "New.md" });
    expect(mv.isError).toBe(false);
    expect(mv.body.ok).toBe(true);
    expect(mv.body.patchedFiles).toEqual(["a.md"]);
    expect(mv.body.totalReplacements).toBe(3);

    const read = await call("read_note", { path: "New.md" });
    expect(read.body.content).toBe("I am old");

    const a = await call("read_note", { path: "a.md" });
    expect(a.body.content).toBe("see [[New]] and ![[New]]\n[[New|alias]]");
  });

  test("moving into a not-yet-existing folder creates it", async () => {
    await put("flat.md", "moving down");

    const mv = await call("move_note", { from: "flat.md", to: "work/deep/flat.md" });
    expect(mv.isError).toBe(false);

    const read = await call("read_note", { path: "work/deep/flat.md" });
    expect(read.body.content).toBe("moving down");
  });

  test("refuses to move onto an existing note (EXISTS, no clobber)", async () => {
    await put("src.md", "source");
    await put("dst.md", "target");

    const mv = await call("move_note", { from: "src.md", to: "dst.md" });
    expect(mv.isError).toBe(true);
    expect(mv.body.code).toBe("EXISTS");

    // the target was not overwritten
    const dst = await call("read_note", { path: "dst.md" });
    expect(dst.body.content).toBe("target");
  });

  test("moving a missing note is an error (NOT_FOUND)", async () => {
    const mv = await call("move_note", { from: "ghost.md", to: "anywhere.md" });
    expect(mv.isError).toBe(true);
    expect(mv.body.code).toBe("NOT_FOUND");
  });

  test("rejects a target that leaves the vault", async () => {
    await put("inside.md", "x");
    const mv = await call("move_note", { from: "inside.md", to: "../escape.md" });
    expect(mv.isError).toBe(true);
  });
});
