const LOCAL_HEADER = 0x04_03_4b_50;

const CENTRAL_HEADER = 0x02_01_4b_50;

const END_OF_CENTRAL_DIRECTORY = 0x06_05_4b_50;

const VERSION = 20;

const DOS_DATE_1980_01_01 = 0x21;

const LOCAL_HEADER_SIZE = 30;

const CENTRAL_HEADER_SIZE = 46;

const END_SIZE = 22;

const CRC_POLYNOMIAL = 0xed_b8_83_20;

const CRC_INITIAL = 0xff_ff_ff_ff;

const crcTableEntry = (index: number) => {
  let value = index;

  for (let bit = 0; bit < 8; bit += 1) {
    // oxlint-disable-next-line no-bitwise -- CRC-32 is defined as shifts and XORs over the reflected polynomial.
    value = value & 1 ? (CRC_POLYNOMIAL ^ (value >>> 1)) >>> 0 : value >>> 1;
  }

  return value;
};

const CRC_TABLE = Array.from({ length: 256 }, (_, index) =>
  crcTableEntry(index)
);

export const crc32 = (bytes: Uint8Array): number => {
  let crc = CRC_INITIAL;

  for (const byte of bytes) {
    // oxlint-disable-next-line no-bitwise -- CRC-32 is defined as shifts and XORs over the reflected polynomial.
    crc = ((CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8)) >>> 0;
  }

  // oxlint-disable-next-line no-bitwise -- CRC-32 ends by inverting every bit of the register.
  return (crc ^ CRC_INITIAL) >>> 0;
};

export interface ZipEntry {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export const storedZip = (entries: readonly ZipEntry[]): Uint8Array => {
  const encoder = new TextEncoder();

  const prepared = entries.map((entry) => ({
    bytes: entry.bytes,
    crc: crc32(entry.bytes),
    name: encoder.encode(entry.name),
  }));

  const localSize = prepared.reduce(
    (size, entry) =>
      size + LOCAL_HEADER_SIZE + entry.name.length + entry.bytes.length,
    0
  );

  const centralSize = prepared.reduce(
    (size, entry) => size + CENTRAL_HEADER_SIZE + entry.name.length,
    0
  );

  const output = new Uint8Array(localSize + centralSize + END_SIZE);
  const view = new DataView(output.buffer);
  const offsets: number[] = [];
  let cursor = 0;

  const u16 = (value: number) => {
    view.setUint16(cursor, value, true);
    cursor += 2;
  };

  const u32 = (value: number) => {
    view.setUint32(cursor, value, true);
    cursor += 4;
  };

  const bytes = (value: Uint8Array) => {
    output.set(value, cursor);
    cursor += value.length;
  };

  const sharedFields = (entry: (typeof prepared)[number]) => {
    u16(0);
    u16(0);
    u16(0);
    u16(DOS_DATE_1980_01_01);
    u32(entry.crc);
    u32(entry.bytes.length);
    u32(entry.bytes.length);
    u16(entry.name.length);
    u16(0);
  };

  for (const entry of prepared) {
    offsets.push(cursor);
    u32(LOCAL_HEADER);
    u16(VERSION);
    sharedFields(entry);
    bytes(entry.name);
    bytes(entry.bytes);
  }

  const centralOffset = cursor;

  for (const [index, entry] of prepared.entries()) {
    u32(CENTRAL_HEADER);
    u16(VERSION);
    u16(VERSION);
    sharedFields(entry);
    u16(0);
    u16(0);
    u16(0);
    u32(0);
    u32(offsets[index] ?? 0);
    bytes(entry.name);
  }

  u32(END_OF_CENTRAL_DIRECTORY);
  u16(0);
  u16(0);
  u16(prepared.length);
  u16(prepared.length);
  u32(centralSize);
  u32(centralOffset);
  u16(0);

  return output;
};

export const uniqueNames = (entries: readonly ZipEntry[]): ZipEntry[] => {
  const taken = new Set<string>();

  return entries.map((entry) => {
    const dot = entry.name.lastIndexOf(".");
    const stem = dot > 0 ? entry.name.slice(0, dot) : entry.name;
    const extension = dot > 0 ? entry.name.slice(dot) : "";
    let { name } = entry;

    for (let copy = 2; taken.has(name.toLowerCase()); copy += 1) {
      name = `${stem} ${copy}${extension}`;
    }

    taken.add(name.toLowerCase());

    return { ...entry, name };
  });
};
