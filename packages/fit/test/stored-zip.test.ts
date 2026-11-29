import { crc32 as nodeCrc32 } from "node:zlib";

import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";

import { storedZip, uniqueNames } from "../src/stored-zip.js";

const END_OF_CENTRAL_DIRECTORY = 0x06_05_4b_50;

const CENTRAL_HEADER = 0x02_01_4b_50;

const LOCAL_HEADER = 0x04_03_4b_50;

const readZip = (zip: Uint8Array) => {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const decoder = new TextDecoder();
  const end = zip.byteLength - 22;

  expect(view.getUint32(end, true)).toBe(END_OF_CENTRAL_DIRECTORY);

  const count = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  const entries: { name: string; bytes: Uint8Array }[] = [];

  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(cursor, true)).toBe(CENTRAL_HEADER);

    const method = view.getUint16(cursor + 10, true);
    const crc = view.getUint32(cursor + 16, true);
    const size = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const offset = view.getUint32(cursor + 42, true);

    const name = decoder.decode(
      zip.subarray(cursor + 46, cursor + 46 + nameLength)
    );

    expect(method).toBe(0);
    expect(view.getUint32(offset, true)).toBe(LOCAL_HEADER);
    expect(
      decoder.decode(zip.subarray(offset + 30, offset + 30 + nameLength))
    ).toBe(name);

    const start = offset + 30 + nameLength;
    const bytes = zip.slice(start, start + size);

    expect(nodeCrc32(bytes)).toBe(crc);
    entries.push({ bytes, name });
    cursor += 46 + nameLength;
  }

  return entries;
};

const Entries = Schema.Array(
  Schema.Struct({
    bytes: Schema.Uint8Array,
    name: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9 ._-]{1,40}$/u)),
  })
).check(Schema.isMaxLength(30));

describe("stored ZIP", () => {
  it.prop(
    "reads back the same names and bytes, with CRC-32 matching zlib",
    { entries: Entries },
    ({ entries }) => {
      const files = uniqueNames(entries);

      expect(readZip(storedZip(files))).toStrictEqual(
        files.map((file) => ({
          bytes: Uint8Array.from(file.bytes),
          name: file.name,
        }))
      );
    },
    { arbitrary: { runs: 200 } }
  );

  it.prop(
    "gives every entry a distinct name, ignoring case, and keeps the extension",
    { entries: Entries },
    ({ entries }) => {
      const names = uniqueNames(
        entries.map((entry) => ({ ...entry, name: `${entry.name}.fit` }))
      ).map((entry) => entry.name);

      expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(
        names.length
      );
      expect(names.every((name) => name.endsWith(".fit"))).toBe(true);
    },
    { arbitrary: { runs: 200 } }
  );
});
