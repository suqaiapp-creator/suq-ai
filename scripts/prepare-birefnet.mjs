import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat, readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

// Zahla Vision Lab: build-time preparation only. No inference or product data.
export const VERSION = '1.0.0';
export const MODEL = Object.freeze({
  repository: 'h143N/birefnet-lite-512-chunked',
  revision: 'd0b0c299a1d10b0a57b04d0f1f6088d5c0d6ebf2',
  file: 'onnx/model.onnx',
  bytes: 193268476,
  sha256: '16f6a4f726ff851eb6b50b56daf54c426c836a7372f44df21b2065af2d915d23',
  license: 'MIT',
  precision: 'fp32',
  inputName: 'input_image',
  inputShape: Object.freeze([1, 3, 512, 512]),
  outputShape: Object.freeze([1, 1, 512, 512]),
  outputActivation: 'sigmoid',
  commercialApproved: false,
});
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = resolve(ROOT, 'lib/templates/models/birefnet-lite-512');
const BASE = `https://huggingface.co/${MODEL.repository}/resolve/${MODEL.revision}`;
const MODEL_PATH = resolve(TARGET, 'model.onnx');
const LICENSE_PATH = resolve(TARGET, 'LICENSE');

export async function verifyFile(path, expected = MODEL) {
  const info = await stat(path);
  if (!info.isFile() || info.size !== expected.bytes) return false;
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex') === expected.sha256;
}

// Bound both download size and time; never load the entire model into RAM.
export async function writeVerifiedResponse(response, destination, expected) {
  if (!response.ok || !response.body) throw new Error('Model download failed');
  const temp = `${destination}.${randomUUID()}.partial`;
  const hash = createHash('sha256');
  let bytes = 0;
  const check = new Transform({
    transform(chunk, encoding, callback) {
      bytes += chunk.length;
      if (bytes > expected.bytes) return callback(new Error('Model exceeds pinned size'));
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body), check, createWriteStream(temp, { flags: 'wx' }));
    if (bytes !== expected.bytes || hash.digest('hex') !== expected.sha256) {
      throw new Error('Model size or SHA-256 mismatch');
    }
    await rename(temp, destination);
  } finally {
    await rm(temp, { force: true });
  }
}

async function fetchPinned(file, timeoutMs) {
  const response = await fetch(`${BASE}/${file}`, {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'follow',
  });
  if (!response.ok || !response.body || new URL(response.url).protocol !== 'https:') {
    await response.body?.cancel();
    throw new Error(`Pinned artifact download failed: ${file}`);
  }
  return response;
}

function validLicense(text) {
  return text.includes('MIT License') && text.includes('ZhengPeng') &&
    text.includes('Studio Ludens') && text.includes('Permission is hereby granted');
}

async function prepareLicense() {
  try {
    const info = await stat(LICENSE_PATH);
    if (info.isFile() && info.size <= 16384 && validLicense(await readFile(LICENSE_PATH, 'utf8'))) return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const response = await fetchPinned('LICENSE', 30000);
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 16384) throw new Error('License exceeds size limit');
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  const content = Buffer.concat(chunks);
  if (!validLicense(content.toString('utf8'))) throw new Error('Unexpected license content');
  const temp = `${LICENSE_PATH}.${randomUUID()}.partial`;
  try {
    await pipeline(Readable.from([content]), createWriteStream(temp, { flags: 'wx' }));
    await rename(temp, LICENSE_PATH);
  } finally {
    await rm(temp, { force: true });
  }
}

async function main() {
  if (process.env.ZAHLA_BIREFNET_PREPARE !== '1') {
    console.log('[Zahla BiRefNet] Preparation disabled; no download.');
    return;
  }
  await mkdir(TARGET, { recursive: true });
  await prepareLicense();
  let verified = false;
  try {
    verified = await verifyFile(MODEL_PATH);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!verified) {
    console.log('[Zahla BiRefNet] Downloading pinned FP32 artifact...');
    await writeVerifiedResponse(await fetchPinned(MODEL.file, 240000), MODEL_PATH, MODEL);
  }
  if (!(await verifyFile(MODEL_PATH))) throw new Error('Final model verification failed');
  console.log(`[Zahla BiRefNet] Verified ${MODEL.bytes} bytes; SHA-256 OK; experimental only.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('[Zahla BiRefNet] Preparation failed:', error.message);
    process.exitCode = 1;
  });
}
