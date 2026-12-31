import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { UPSTASH_REDIS_REST_TOKEN, UPSTASH_REDIS_REST_URL } from "./config";

/* =====================================================================
 * DATA JSON  →  Upstash Redis (REST API, tanpa SDK & tanpa .env)
 *   - setiap dokumen disimpan sebagai string di key  sm:j:<key>
 *   - setiap "folder" punya indeks SET di key        sm:idx:<folder>
 *     sehingga listKeys() cepat dan tidak perlu SCAN seluruh database.
 * FILE BINER (upload) tetap di EdgeOne Blob, karena Redis tidak cocok untuk file besar.
 * ===================================================================== */

type Cmd = (string | number)[];
const BASE = UPSTASH_REDIS_REST_URL.replace(/\/+$/, "");
const AUTH = { Authorization: `Bearer ${UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" };

async function redis(command: Cmd): Promise<any> {
  const res = await fetch(BASE, { method: "POST", headers: AUTH, body: JSON.stringify(command), cache: "no-store" });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) throw new Error(`Upstash error: ${data?.error || res.status}`);
  return data.result;
}

async function redisPipeline(commands: Cmd[]): Promise<any[]> {
  const res = await fetch(`${BASE}/pipeline`, { method: "POST", headers: AUTH, body: JSON.stringify(commands), cache: "no-store" });
  const data: any = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data)) throw new Error(`Upstash pipeline error: ${(data as any)?.error || res.status}`);
  const failed = data.find((item: any) => item?.error);
  if (failed) throw new Error(`Upstash error: ${failed.error}`);
  return data.map((item: any) => item.result);
}

function safeKey(key: string) {
  const normalized = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.split("/").some((part) => part === ".." || part === ".")) throw new Error("Invalid storage key");
  return normalized;
}
const dataKey = (safe: string) => `sm:j:${safe}`;
const folderOf = (safe: string) => (safe.includes("/") ? safe.slice(0, safe.lastIndexOf("/")) : "");
const indexKey = (folder: string) => `sm:idx:${folder}`;

export async function readJSON<T>(key: string): Promise<T | null> {
  const raw = await redis(["GET", dataKey(safeKey(key))]);
  if (raw === null || raw === undefined) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}

export async function readMany<T>(keys: string[]): Promise<(T | null)[]> {
  const out: (T | null)[] = [];
  for (let i = 0; i < keys.length; i += 100) {
    const slice = keys.slice(i, i + 100).map((k) => dataKey(safeKey(k)));
    const values: (string | null)[] = await redis(["MGET", ...slice]);
    for (const raw of values) {
      if (raw === null || raw === undefined) { out.push(null); continue; }
      try { out.push(JSON.parse(raw) as T); } catch { out.push(null); }
    }
  }
  return out;
}

export async function writeJSON(key: string, value: unknown) {
  const safe = safeKey(key);
  await redisPipeline([
    ["SET", dataKey(safe), JSON.stringify(value)],
    ["SADD", indexKey(folderOf(safe)), safe],
  ]);
}

export async function deleteKey(key: string) {
  const safe = safeKey(key);
  await redisPipeline([
    ["DEL", dataKey(safe)],
    ["SREM", indexKey(folderOf(safe)), safe],
  ]);
}

export async function listKeys(prefix: string): Promise<string[]> {
  const folder = prefix ? safeKey(prefix).replace(/\/$/, "") : "";
  const members: string[] = await redis(["SMEMBERS", indexKey(folder)]);
  return (members || []).sort();
}

/* =====================================================================
 * FILE BINER  →  EdgeOne Blob (produksi) / folder .data (lokal) / memori (fallback)
 * ===================================================================== */
const LOCAL_ROOT = path.join(process.cwd(), ".data");
let edgeStorePromise: Promise<any> | null = null;
const g = globalThis as any;
const mem: Map<string, Uint8Array> = g.__sm_mem || (g.__sm_mem = new Map<string, Uint8Array>());
let fallbackMode = false;
const TMP_ROOT = path.join("/tmp", "sharing-media-data");

export function isFallbackMode() {
  return fallbackMode || process.env.NODE_ENV !== "production";
}
function isLocal() { return process.env.NODE_ENV !== "production"; }

async function tmpPath(key: string) {
  const target = path.join(TMP_ROOT, ...safeKey(key).split("/"));
  await mkdir(path.dirname(target), { recursive: true });
  return target;
}
async function memWrite(key: string, bytes: Uint8Array) {
  mem.set(safeKey(key), bytes);
  try { await writeFile(await tmpPath(key), bytes); } catch { /* memori saja */ }
}
async function memRead(key: string): Promise<Uint8Array | null> {
  const hit = mem.get(safeKey(key));
  if (hit) return hit;
  try {
    const bytes = new Uint8Array(await readFile(await tmpPath(key)));
    mem.set(safeKey(key), bytes);
    return bytes;
  } catch { return null; }
}

async function viaEdge<T>(edge: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
  if (fallbackMode) return fallback();
  try { return await edge(); }
  catch (error) {
    console.error("EdgeOne Blob tidak tersedia, pakai fallback memori:", error);
    fallbackMode = true;
    return fallback();
  }
}

async function edgeStore() {
  if (!edgeStorePromise) edgeStorePromise = import("@edgeone/pages-blob").then((mod: any) => mod.getStore("sharing-media"));
  return edgeStorePromise;
}

async function localPath(key: string) {
  const safe = safeKey(key);
  const target = path.join(LOCAL_ROOT, ...safe.split("/"));
  if (!target.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid storage path");
  await mkdir(path.dirname(target), { recursive: true });
  return target;
}

export async function createUploadUrl(key: string, contentType: string) {
  const safe = safeKey(key);
  if (isLocal()) return { url: `/api/local-upload?key=${encodeURIComponent(safe)}`, key: safe, expiresAt: Date.now() + 3600_000, local: true };
  return viaEdge(async () => {
    const store = await edgeStore();
    const result = await store.createUploadUrl(safe, { expireSeconds: 3600, contentType: contentType || "application/octet-stream" });
    return { ...result, local: false };
  }, async () => ({ url: `/api/local-upload?key=${encodeURIComponent(safe)}`, key: safe, expiresAt: Date.now() + 3600_000, local: true }));
}

export async function writeBinary(key: string, data: ArrayBuffer | Uint8Array) {
  const safe = safeKey(key);
  if (isLocal()) {
    const target = await localPath(safe);
    const bytes = data instanceof ArrayBuffer ? Buffer.from(data) : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
    const tmp = `${target}.${randomUUID()}.tmp`;
    await writeFile(tmp, bytes);
    await rename(tmp, target);
    return;
  }
  await viaEdge(async () => {
    const store = await edgeStore();
    const binary = data instanceof ArrayBuffer ? data : new Uint8Array(data).buffer;
    await store.set(safe, binary);
  }, async () => { await memWrite(safe, data instanceof ArrayBuffer ? new Uint8Array(data) : data); });
}

export async function readBinaryStream(key: string): Promise<ReadableStream<Uint8Array> | null> {
  const safe = safeKey(key);
  if (isLocal()) {
    try {
      const bytes = await readFile(await localPath(safe));
      return new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(bytes)); c.close(); } });
    } catch (error: any) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
  }
  return viaEdge(async () => {
    const store = await edgeStore();
    return (await store.get(safe, { type: "stream", consistency: "strong" })) as ReadableStream<Uint8Array> | null;
  }, async () => {
    const bytes = await memRead(safe);
    if (!bytes) return null;
    return new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes); c.close(); } });
  });
}

export async function readCombinedStream(keys: string[]): Promise<ReadableStream<Uint8Array> | null> {
  let index = 0;
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        while (index < keys.length) {
          if (!reader) {
            const stream = await readBinaryStream(keys[index]);
            if (!stream) { controller.error(new Error("File part is missing")); return; }
            reader = stream.getReader();
          }
          const result = await reader.read();
          if (result.done) { reader.releaseLock(); reader = null; index += 1; continue; }
          controller.enqueue(result.value);
          return;
        }
        controller.close();
      } catch (error) { controller.error(error); }
    },
    async cancel(reason) { if (reader) await reader.cancel(reason); },
  });
}
