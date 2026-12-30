#!/usr/bin/env node
/**
 * Packs `dist-itch/` into `kaplya-v<version>-itch.zip` with index.html at the root, and checks the limits of itch.io first.
 * The archive is written here and not by the `zip` program, so it is made the same way on every system.
 * With GITHUB_OUTPUT set, the name of the file is handed to the next step of the workflow.
 */
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

/** https://itch.io/docs/creators/html5 */
export const LIMITS = { files: 1000, bytes: 500 * 1024 * 1024, oneFile: 200 * 1024 * 1024, name: 240 };

/** @param {string} dir @returns {{ name: string, data: Buffer }[]} every file, by its path with forward slashes */
export function readTree(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => {
      const path = join(f.parentPath, f.name);
      return { name: path.slice(resolve(dir).length + 1).replaceAll("\\", "/"), data: readFileSync(path) };
    })
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** @param {{ name: string, data: Buffer }[]} files @returns {string[]} what itch.io would refuse or could not load */
export function problemsOf(files, limits = LIMITS) {
  const out = [];
  const bytes = files.reduce((n, f) => n + f.data.length, 0);
  if (files.length > limits.files) out.push(`${files.length} files, itch.io takes ${limits.files}`);
  if (bytes > limits.bytes) out.push(`${bytes} bytes unpacked, itch.io takes ${limits.bytes}`);
  for (const f of files) {
    if (f.data.length > limits.oneFile) out.push(`${f.name} is larger than itch.io takes`);
    if (f.name.length > limits.name) out.push(`${f.name} has too long a name`);
    if (/[^\x20-\x7e]/.test(f.name)) out.push(`${f.name}: only plain letters in names`);
  }
  const index = files.find((f) => f.name === "index.html");
  if (!index) out.push("no index.html at the root");
  else if (/(?:src|href)="(?:\/|https?:)/.test(index.data.toString())) out.push("index.html loads something by an address that is not relative");
  for (const f of files) if (f.name.endsWith(".css") && /url\(\s*["']?(?:\/|https?:)/.test(f.data.toString())) out.push(`${f.name} loads something by an address that is not relative`);
  return out;
}

/** @param {{ name: string, data: Buffer }[]} files @returns {Buffer} */
export function zip(files) {
  const body = [];
  const list = [];
  let at = 0;
  for (const { name, data } of files) {
    const packed = deflateRawSync(data, { level: 9 });
    const id = Buffer.from(name);
    // the fields that the local header and the entry of the list share: version, flags, deflate, a fixed date (2026-01-01), checksum, sizes
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(8, 4);
    shared.writeUInt16LE(((2026 - 1980) << 9) | (1 << 5) | 1, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(id.length, 22);
    body.push(Buffer.from("PK\x03\x04", "latin1"), shared, id, packed);
    // comment, disk, attributes, then where the file starts
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    list.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), shared, tail, id);
    at += 30 + id.length + packed.length;
  }
  const size = list.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(size, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...body, ...list, Buffer.from("PK\x05\x06", "latin1"), end]);
}

function main() {
  const root = resolve(import.meta.dirname, "..");
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const files = readTree(join(root, "dist-itch"));
  const problems = problemsOf(files);
  if (problems.length) {
    for (const p of problems) console.error(`FAIL ${p}`);
    process.exit(1);
  }
  const name = `kaplya-v${version}-itch.zip`;
  const packed = zip(files);
  writeFileSync(join(root, name), packed);
  const mb = (/** @type {number} */ n) => `${(n / 1024 / 1024).toFixed(2)} MB (${n} bytes)`;
  console.log(`${name}: ${files.length} files of ${LIMITS.files}, packed ${mb(packed.length)}, unpacked ${mb(files.reduce((n, f) => n + f.data.length, 0))} of 500 MB`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `zip=${name}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
