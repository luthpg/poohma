import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const EOCD_SIGNATURE = 0x06054b50;
const ZIP64_EOCD_LOCATOR_SIGNATURE = 0x07064b50;
const ZIP64_EOCD_SIGNATURE = 0x06064b50;
const CENTRAL_DIR_SIGNATURE = 0x02014b50;
const LOCAL_FILE_SIGNATURE = 0x04034b50;

function readZipEntries(zipPath: string): Map<string, Buffer> {
  const buf = fs.readFileSync(zipPath);
  const minOffset = Math.max(0, buf.length - 65557);

  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i--) {
    if (buf.readUInt32LE(i) === EOCD_SIGNATURE) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) {
        eocdOffset = i;
        break;
      }
    }
  }

  if (eocdOffset === -1) {
    throw new Error(`Invalid ZIP archive (EOCD not found): ${zipPath}`);
  }

  const diskNumber = buf.readUInt16LE(eocdOffset + 4);
  const centralDirDisk = buf.readUInt16LE(eocdOffset + 6);
  let entryCount = buf.readUInt16LE(eocdOffset + 10);
  let centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  if (
    (diskNumber !== 0 && diskNumber !== 0xffff) ||
    (centralDirDisk !== 0 && centralDirDisk !== 0xffff)
  ) {
    throw new Error(`Unsupported multi-disk ZIP archive: ${zipPath}`);
  }

  if (entryCount === 0xffff || centralDirOffset === 0xffffffff) {
    const locatorOffset = eocdOffset - 20;
    if (
      locatorOffset < 0 ||
      buf.readUInt32LE(locatorOffset) !== ZIP64_EOCD_LOCATOR_SIGNATURE
    ) {
      throw new Error(`ZIP64 EOCD locator not found: ${zipPath}`);
    }
    const zip64EocdOffset = Number(buf.readBigUInt64LE(locatorOffset + 8));
    if (buf.readUInt32LE(zip64EocdOffset) !== ZIP64_EOCD_SIGNATURE) {
      throw new Error(`Invalid ZIP64 EOCD signature: ${zipPath}`);
    }
    entryCount = Number(buf.readBigUInt64LE(zip64EocdOffset + 32));
    centralDirOffset = Number(buf.readBigUInt64LE(zip64EocdOffset + 48));
  }

  const entries = new Map<string, Buffer>();
  let cursor = centralDirOffset;

  for (let i = 0; i < entryCount; i++) {
    if (buf.readUInt32LE(cursor) !== CENTRAL_DIR_SIGNATURE) {
      throw new Error(
        `Invalid ZIP central directory signature at offset ${cursor}: ${zipPath}`,
      );
    }

    const compressionMethod = buf.readUInt16LE(cursor + 10);
    let compressedSize = buf.readUInt32LE(cursor + 20);
    let uncompressedSize = buf.readUInt32LE(cursor + 24);
    const fileNameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    let localHeaderOffset = buf.readUInt32LE(cursor + 42);
    const fileName = buf
      .subarray(cursor + 46, cursor + 46 + fileNameLen)
      .toString("utf-8");

    const extraStart = cursor + 46 + fileNameLen;
    const extraEnd = extraStart + extraLen;
    if (
      uncompressedSize === 0xffffffff ||
      compressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      let extraPos = extraStart;
      while (extraPos + 4 <= extraEnd) {
        const headerId = buf.readUInt16LE(extraPos);
        const dataSize = buf.readUInt16LE(extraPos + 2);
        const blockStart = extraPos + 4;
        if (headerId === 0x0001) {
          let fieldPos = blockStart;
          if (
            uncompressedSize === 0xffffffff &&
            fieldPos + 8 <= blockStart + dataSize
          ) {
            uncompressedSize = Number(buf.readBigUInt64LE(fieldPos));
            fieldPos += 8;
          }
          if (
            compressedSize === 0xffffffff &&
            fieldPos + 8 <= blockStart + dataSize
          ) {
            compressedSize = Number(buf.readBigUInt64LE(fieldPos));
            fieldPos += 8;
          }
          if (
            localHeaderOffset === 0xffffffff &&
            fieldPos + 8 <= blockStart + dataSize
          ) {
            localHeaderOffset = Number(buf.readBigUInt64LE(fieldPos));
            fieldPos += 8;
          }
          break;
        }
        extraPos = blockStart + dataSize;
      }
    }

    cursor = extraEnd + commentLen;

    if (fileName.endsWith("/")) {
      continue;
    }

    if (buf.readUInt32LE(localHeaderOffset) !== LOCAL_FILE_SIGNATURE) {
      throw new Error(
        `Invalid ZIP local header signature for "${fileName}": ${zipPath}`,
      );
    }

    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = buf.subarray(dataStart, dataStart + compressedSize);

    let data: Buffer;
    if (compressionMethod === 0) {
      data = Buffer.from(compressedSlice);
    } else if (compressionMethod === 8) {
      data = zlib.inflateRawSync(compressedSlice);
    } else {
      throw new Error(
        `Unsupported ZIP compression method ${compressionMethod} for "${fileName}": ${zipPath}`,
      );
    }

    if (data.length !== uncompressedSize) {
      throw new Error(
        `Uncompressed size mismatch for "${fileName}" (expected ${uncompressedSize}, got ${data.length}): ${zipPath}`,
      );
    }

    entries.set(fileName, data);
  }

  return entries;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const prop = record[key];
      if (prop !== undefined) {
        sorted[key] = canonicalize(prop);
      }
    }
    return sorted;
  }
  return value;
}

function withoutDefaultOwnerType(
  doc: Record<string, unknown>,
): Record<string, unknown> {
  const clone: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) {
    if (key === "defaultOwnerType") continue;
    clone[key] = value;
  }
  return clone;
}

interface UserDocRecord extends Record<string, unknown> {
  _id: string;
  defaultOwnerType?: unknown;
}

function parseJsonlUsers(
  buffer: Buffer,
  label: string,
): Map<string, UserDocRecord> {
  const text = buffer.toString("utf-8").trim();
  const map = new Map<string, UserDocRecord>();
  if (!text) return map;

  const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
  for (const [idx, line] of lines.entries()) {
    const parsed = JSON.parse(line) as UserDocRecord;
    if (typeof parsed._id !== "string" || !parsed._id) {
      throw new Error(`${label} line ${idx + 1}: missing _id field`);
    }
    if (map.has(parsed._id)) {
      throw new Error(
        `${label} line ${idx + 1}: duplicate _id "${parsed._id}"`,
      );
    }
    map.set(parsed._id, parsed);
  }
  return map;
}

function main() {
  const args = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  const flags = new Set(
    process.argv.slice(2).filter((arg) => arg.startsWith("--")),
  );
  const allowNoUsers = flags.has("--allow-empty");

  if (args.length < 2) {
    console.error(
      "Usage: tsx scripts/verify-users-migration.ts <before.zip> <after.zip> [--allow-empty]",
    );
    process.exit(1);
  }

  const beforePath = path.resolve(process.cwd(), args[0] ?? "");
  const afterPath = path.resolve(process.cwd(), args[1] ?? "");

  if (!fs.existsSync(beforePath)) {
    console.error(`❌ Before ZIP not found: ${beforePath}`);
    process.exit(1);
  }
  if (!fs.existsSync(afterPath)) {
    console.error(`❌ After ZIP not found: ${afterPath}`);
    process.exit(1);
  }

  const beforeEntries = readZipEntries(beforePath);
  const afterEntries = readZipEntries(afterPath);

  const beforeDocFiles = Array.from(beforeEntries.keys())
    .filter((k) => k.endsWith("/documents.jsonl"))
    .sort();
  const afterDocFiles = Array.from(afterEntries.keys())
    .filter((k) => k.endsWith("/documents.jsonl"))
    .sort();

  const beforeStorageFiles = Array.from(beforeEntries.keys())
    .filter((k) => k.startsWith("_storage/"))
    .sort();
  const afterStorageFiles = Array.from(afterEntries.keys())
    .filter((k) => k.startsWith("_storage/"))
    .sort();

  if (
    JSON.stringify(beforeStorageFiles) !== JSON.stringify(afterStorageFiles)
  ) {
    console.error(
      "❌ _storage entries changed between before and after backups.",
    );
    process.exit(1);
  }

  const errors: string[] = [];

  if (JSON.stringify(beforeDocFiles) !== JSON.stringify(afterDocFiles)) {
    errors.push(
      `Table documents.jsonl set mismatch:\n  before: ${beforeDocFiles.join(", ")}\n  after:  ${afterDocFiles.join(", ")}`,
    );
  }

  let verifiedOtherTables = 0;
  for (const docFile of afterDocFiles) {
    if (docFile === "users/documents.jsonl") continue;
    const beforeBuf = beforeEntries.get(docFile);
    const afterBuf = afterEntries.get(docFile);
    if (!beforeBuf || !afterBuf || Buffer.compare(beforeBuf, afterBuf) !== 0) {
      errors.push(
        `Non-users table "${docFile}" was unexpectedly modified between before and after backups.`,
      );
    } else {
      verifiedOtherTables++;
    }
  }

  const beforeUsersBuf = beforeEntries.get("users/documents.jsonl");
  const afterUsersBuf = afterEntries.get("users/documents.jsonl");

  let backfilledCount = 0;
  let preservedUserCount = 0;
  let preservedFamilyCount = 0;
  let missingAfterCount = 0;
  let totalUsers = 0;

  if (!beforeUsersBuf || !afterUsersBuf) {
    if (
      beforeDocFiles.length === 0 &&
      afterDocFiles.length === 0 &&
      allowNoUsers
    ) {
      console.log("ℹ️  Both backups contain 0 tables (empty database).");
    } else if (!beforeUsersBuf && !afterUsersBuf && allowNoUsers) {
      console.log(
        "ℹ️  users/documents.jsonl is absent in both empty backups (--allow-empty).",
      );
    } else {
      errors.push(
        `users/documents.jsonl missing (before: ${Boolean(beforeUsersBuf)}, after: ${Boolean(afterUsersBuf)})`,
      );
    }
  } else {
    const beforeUsers = parseJsonlUsers(
      beforeUsersBuf,
      "before:users/documents.jsonl",
    );
    const afterUsers = parseJsonlUsers(
      afterUsersBuf,
      "after:users/documents.jsonl",
    );
    totalUsers = afterUsers.size;

    if (beforeUsers.size !== afterUsers.size) {
      errors.push(
        `users total count mismatch: before=${beforeUsers.size}, after=${afterUsers.size}`,
      );
    }

    for (const id of beforeUsers.keys()) {
      if (!afterUsers.has(id)) {
        errors.push(`users doc missing after migration: _id=${id}`);
      }
    }
    for (const id of afterUsers.keys()) {
      if (!beforeUsers.has(id)) {
        errors.push(
          `unexpected new users doc found after migration: _id=${id}`,
        );
      }
    }

    for (const [id, beforeDoc] of beforeUsers.entries()) {
      const afterDoc = afterUsers.get(id);
      if (!afterDoc) continue;

      if (afterDoc.defaultOwnerType === undefined) {
        missingAfterCount++;
        errors.push(
          `users doc still missing defaultOwnerType after migration: _id=${id}`,
        );
      } else if (
        afterDoc.defaultOwnerType !== "user" &&
        afterDoc.defaultOwnerType !== "family"
      ) {
        errors.push(
          `users doc has invalid defaultOwnerType "${String(afterDoc.defaultOwnerType)}": _id=${id}`,
        );
      } else if (beforeDoc.defaultOwnerType === undefined) {
        if (afterDoc.defaultOwnerType !== "user") {
          errors.push(
            `users doc expected backfill defaultOwnerType="user", got "${afterDoc.defaultOwnerType}": _id=${id}`,
          );
        } else {
          backfilledCount++;
        }
      } else if (beforeDoc.defaultOwnerType !== afterDoc.defaultOwnerType) {
        errors.push(
          `users doc defaultOwnerType changed unexpectedly ("${String(beforeDoc.defaultOwnerType)}" -> "${String(afterDoc.defaultOwnerType)}"): _id=${id}`,
        );
      } else if (afterDoc.defaultOwnerType === "user") {
        preservedUserCount++;
      } else {
        preservedFamilyCount++;
      }

      const canonBefore = JSON.stringify(
        canonicalize(withoutDefaultOwnerType(beforeDoc)),
      );
      const canonAfter = JSON.stringify(
        canonicalize(withoutDefaultOwnerType(afterDoc)),
      );
      if (canonBefore !== canonAfter) {
        errors.push(
          `users doc other fields altered or dropped between before and after: _id=${id}`,
        );
      }
    }
  }

  console.log("=== Users Migration 1:1 Snapshot Verification ===");
  console.log(`Before ZIP : ${beforePath}`);
  console.log(`After ZIP  : ${afterPath}`);
  console.log(`Users total               : ${totalUsers}`);
  console.log(`Backfilled (undef -> user): ${backfilledCount}`);
  console.log(`Preserved ("user")        : ${preservedUserCount}`);
  console.log(`Preserved ("family")      : ${preservedFamilyCount}`);
  console.log(`Missing after migration   : ${missingAfterCount}`);
  console.log(`Unchanged non-user tables : ${verifiedOtherTables}`);

  if (errors.length > 0) {
    console.error("\n❌ Verification FAILED:");
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    "\n✅ OK: 1:1 snapshot check passed with 0 unexpected diffs and 0 missing values.",
  );
}

main();
