/**
 * Standard RIFF/WAVE PCM audio utility.
 *
 * Implements construction, validation, and header parsing for standard RIFF/WAVE
 * uncompressed PCM audio files without external media or FFmpeg dependencies.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface PcmFormatOptions {
  /** Sampling frequency in Hz (e.g. 24000 for Gemini Live audio output). */
  sampleRate: number;
  /** Number of interleaved audio channels (default: 1 for mono). */
  channels?: number;
  /** Bit resolution per sample (default: 16 for 16-bit linear PCM). */
  bitDepth?: number;
}

export interface ValidatedPcmFormat {
  sampleRate: number;
  channels: number;
  bitDepth: number;
  bytesPerSample: number;
  blockAlign: number;
  byteRate: number;
}

export interface WavMetadata {
  sampleRate: number;
  channels: number;
  bitDepth: number;
  byteRate: number;
  blockAlign: number;
  dataSize: number;
  fileSize: number;
  durationSeconds: number;
}

/**
 * Validates PCM format configuration parameters against RIFF/WAVE PCM standards.
 *
 * Defaults:
 * - channels: 1 (mono) - Gemini Live API default output format.
 * - bitDepth: 16 (16-bit LE signed integers) - Gemini Live API default output format.
 *
 * @throws {Error} if format parameters are non-positive, non-integer, or unsupported.
 */
export function validatePcmFormat(format: PcmFormatOptions): ValidatedPcmFormat {
  const { sampleRate, channels = 1, bitDepth = 16 } = format;

  if (!Number.isInteger(sampleRate) || sampleRate <= 0) {
    throw new Error(
      `Invalid PCM sample rate: ${sampleRate}. Expected a positive integer (e.g. 24000).`
    );
  }

  if (!Number.isInteger(channels) || channels <= 0) {
    throw new Error(
      `Invalid PCM channel count: ${channels}. Expected a positive integer (e.g. 1 for mono).`
    );
  }

  if (bitDepth !== 16 && bitDepth !== 8 && bitDepth !== 24 && bitDepth !== 32) {
    throw new Error(
      `Unsupported PCM bit depth: ${bitDepth}. Supported values are 8, 16, 24, or 32 bits.`
    );
  }

  const bytesPerSample = bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;

  return {
    sampleRate,
    channels,
    bitDepth,
    bytesPerSample,
    blockAlign,
    byteRate,
  };
}

/**
 * Parses the audio sampling rate from an RFC-compliant MIME type string.
 * Example: 'audio/pcm;rate=24000' -> 24000
 *
 * @param mimeType - MIME string returned from Gemini Live inlineData.
 * @returns {number} The parsed positive integer sample rate in Hz.
 * @throws {Error} if the sample rate parameter is missing or invalid.
 */
export function parseSampleRateFromMime(mimeType: string): number {
  if (!mimeType || typeof mimeType !== 'string') {
    throw new Error(`Invalid MIME type provided: "${mimeType}". Expected a non-empty string.`);
  }

  const rateMatch = mimeType.match(/(?:rate|sampling_rate)=(\d+)/i);
  if (!rateMatch || !rateMatch[1]) {
    throw new Error(
      `Could not parse sample rate parameter from MIME type "${mimeType}". Expected format like "audio/pcm;rate=24000".`
    );
  }

  const rate = parseInt(rateMatch[1], 10);
  if (!Number.isInteger(rate) || rate <= 0) {
    throw new Error(
      `Invalid sample rate parsed from MIME type "${mimeType}": ${rateMatch[1]}. Expected positive integer.`
    );
  }

  return rate;
}

/**
 * Builds a canonical 44-byte RIFF/WAVE header for uncompressed linear PCM audio.
 */
export function createWavHeader(dataSize: number, formatOptions: PcmFormatOptions): Buffer {
  if (!Number.isInteger(dataSize) || dataSize <= 0) {
    throw new Error('Cannot create WAV header: PCM data size must be a positive integer.');
  }

  const format = validatePcmFormat(formatOptions);

  if (dataSize % format.blockAlign !== 0) {
    throw new Error(
      `PCM data length (${dataSize} bytes) is misaligned: expected multiple of block alignment (${format.blockAlign} bytes for ${format.channels} channel(s) at ${format.bitDepth}-bit).`
    );
  }

  // RIFF chunks must be word-aligned (even length). If dataSize is odd, 1 pad byte is appended.
  const dataPadding = dataSize % 2 === 1 ? 1 : 0;
  const riffChunkSize = 36 + dataSize + dataPadding;

  // Enforce RIFF 32-bit unsigned integer maximum size (4 GiB - 8 bytes)
  if (riffChunkSize > 0xffffffff) {
    throw new Error(
      `PCM audio size (${dataSize} bytes) exceeds maximum supported 32-bit RIFF file size.`
    );
  }

  const header = Buffer.alloc(44);

  // RIFF Header
  header.write('RIFF', 0, 4, 'ascii');
  header.writeUInt32LE(riffChunkSize, 4);
  header.write('WAVE', 8, 4, 'ascii');

  // "fmt " Subchunk
  header.write('fmt ', 12, 4, 'ascii');
  header.writeUInt32LE(16, 16); // Subchunk1Size = 16 for PCM
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(format.channels, 22);
  header.writeUInt32LE(format.sampleRate, 24);
  header.writeUInt32LE(format.byteRate, 28);
  header.writeUInt16LE(format.blockAlign, 32);
  header.writeUInt16LE(format.bitDepth, 34);

  // "data" Subchunk
  header.write('data', 36, 4, 'ascii');
  header.writeUInt32LE(dataSize, 40);

  return header;
}

/**
 * Wraps raw linear PCM audio data in a standard RIFF/WAVE header.
 *
 * Header Layout (44 bytes for uncompressed PCM):
 * - [0..3]   "RIFF" Chunk ID
 * - [4..7]   Total Chunk Size (36 + dataSize + padByte)
 * - [8..11]  "WAVE" Format
 * - [12..15] "fmt " Subchunk 1 ID
 * - [16..19] Subchunk 1 Size (16 for PCM)
 * - [20..21] Audio Format (1 = WAVE_FORMAT_PCM)
 * - [22..23] Number of Channels (1 = mono, 2 = stereo)
 * - [24..27] Sample Rate (Hz, e.g. 24000)
 * - [28..31] Byte Rate (sampleRate * channels * bytesPerSample)
 * - [32..33] Block Align (channels * bytesPerSample)
 * - [34..35] Bits Per Sample (e.g. 16)
 * - [36..39] "data" Subchunk 2 ID
 * - [40..43] Subchunk 2 Size (pcmData byte length)
 * - [44..]   PCM Audio Data + optional RIFF word alignment padding byte
 *
 * @param pcmData - Raw uncompressed linear PCM audio buffer.
 * @param formatOptions - PCM sampling rate, channel count, and bit depth.
 * @returns {Buffer} Standard RIFF/WAVE file buffer.
 * @throws {Error} if PCM data is empty, misaligned, or format parameters are invalid.
 */
export function createWavBuffer(pcmData: Buffer, formatOptions: PcmFormatOptions): Buffer {
  if (!Buffer.isBuffer(pcmData)) {
    throw new Error('PCM data must be provided as a Node.js Buffer.');
  }

  if (pcmData.length === 0) {
    throw new Error('Cannot create WAV file: PCM data buffer is empty (0 bytes).');
  }

  const header = createWavHeader(pcmData.length, formatOptions);
  const dataSize = pcmData.length;
  const dataPadding = dataSize % 2 === 1 ? 1 : 0;
  const totalLength = 44 + dataSize + dataPadding;
  const wavBuffer = Buffer.alloc(totalLength);

  header.copy(wavBuffer, 0);
  pcmData.copy(wavBuffer, 44);

  if (dataPadding === 1) {
    wavBuffer[44 + dataSize] = 0;
  }

  return wavBuffer;
}

/**
 * Streams a raw PCM file on disk into a valid RIFF/WAVE file using bounded 64 KiB buffers
 * so multi-minute recordings never accumulate in memory.
 */
export async function writeWavFromPcmFile(
  pcmFilePath: string,
  targetWavPath: string,
  formatOptions: PcmFormatOptions
): Promise<{ fileSize: number; dataSize: number; durationSeconds: number }> {
  const stat = await fs.promises.stat(pcmFilePath);
  const dataSize = stat.size;
  const header = createWavHeader(dataSize, formatOptions);
  const format = validatePcmFormat(formatOptions);
  const dataPadding = dataSize % 2 === 1 ? 1 : 0;

  await fs.promises.mkdir(path.dirname(targetWavPath), { recursive: true });
  const writeStream = fs.createWriteStream(targetWavPath, { flags: 'wx' });

  try {
    await new Promise<void>((resolve, reject) => {
      writeStream.once('error', reject);
      writeStream.write(header, (headerErr) => {
        if (headerErr) {
          reject(headerErr);
          return;
        }
        const readStream = fs.createReadStream(pcmFilePath, { highWaterMark: 64 * 1024 });
        readStream.once('error', reject);
        readStream.on('end', () => {
          if (dataPadding === 1) {
            writeStream.end(Buffer.from([0]), resolve);
          } else {
            writeStream.end(resolve);
          }
        });
        readStream.pipe(writeStream, { end: false });
      });
    });
  } catch (err) {
    writeStream.destroy();
    try {
      await fs.promises.unlink(targetWavPath);
    } catch {}
    throw err;
  }

  const outStat = await fs.promises.stat(targetWavPath);
  const expectedFileSize = 44 + dataSize + dataPadding;
  if (outStat.size !== expectedFileSize) {
    try {
      await fs.promises.unlink(targetWavPath);
    } catch {}
    throw new Error(`WAV file size mismatch: expected ${expectedFileSize}, got ${outStat.size}.`);
  }

  return {
    fileSize: outStat.size,
    dataSize,
    durationSeconds: Number((dataSize / format.byteRate).toFixed(2)),
  };
}

/**
 * Inspects and validates the binary RIFF/WAVE header of a WAV file buffer.
 *
 * Confirms that declared sizes, chunk IDs, and format parameters are internally
 * consistent and correspond to standard uncompressed PCM audio.
 *
 * @param wavBuffer - Complete WAV file buffer to inspect.
 * @returns {WavMetadata} Parsed metadata including duration, sample rate, and sizes.
 * @throws {Error} if header markers or internal size fields are corrupted or non-PCM.
 */
export function parseWavHeader(wavBuffer: Buffer): WavMetadata {
  if (!Buffer.isBuffer(wavBuffer)) {
    throw new Error('Input must be a valid Node.js Buffer.');
  }

  if (wavBuffer.length < 44) {
    throw new Error(
      `Corrupted WAV file: Buffer length (${wavBuffer.length} bytes) is smaller than canonical 44-byte header.`
    );
  }

  const riffMarker = wavBuffer.toString('ascii', 0, 4);
  if (riffMarker !== 'RIFF') {
    throw new Error(`Invalid WAV header: expected "RIFF" marker at offset 0, got "${riffMarker}".`);
  }

  const riffChunkSize = wavBuffer.readUInt32LE(4);
  const waveMarker = wavBuffer.toString('ascii', 8, 12);
  if (waveMarker !== 'WAVE') {
    throw new Error(`Invalid WAV header: expected "WAVE" format at offset 8, got "${waveMarker}".`);
  }

  const fmtMarker = wavBuffer.toString('ascii', 12, 16);
  if (fmtMarker !== 'fmt ') {
    throw new Error(`Invalid WAV header: expected "fmt " chunk at offset 12, got "${fmtMarker}".`);
  }

  const subchunk1Size = wavBuffer.readUInt32LE(16);
  if (subchunk1Size < 16) {
    throw new Error(
      `Invalid WAV format: Subchunk1Size is ${subchunk1Size}, expected >= 16 for PCM.`
    );
  }

  const audioFormat = wavBuffer.readUInt16LE(20);
  if (audioFormat !== 1) {
    throw new Error(
      `Unsupported audio format tag: ${audioFormat}. Expected 1 for uncompressed PCM.`
    );
  }

  const channels = wavBuffer.readUInt16LE(22);
  const sampleRate = wavBuffer.readUInt32LE(24);
  const byteRate = wavBuffer.readUInt32LE(28);
  const blockAlign = wavBuffer.readUInt16LE(32);
  const bitDepth = wavBuffer.readUInt16LE(34);

  // Search for the "data" chunk (in standard 44-byte headers it is at offset 36)
  let dataOffset = 20 + subchunk1Size;
  let dataMarker = wavBuffer.toString('ascii', dataOffset, dataOffset + 4);

  // Advance through any extension chunks until "data" is located
  while (dataMarker !== 'data' && dataOffset + 8 < wavBuffer.length) {
    const chunkSize = wavBuffer.readUInt32LE(dataOffset + 4);
    dataOffset += 8 + chunkSize + (chunkSize % 2);
    if (dataOffset + 4 <= wavBuffer.length) {
      dataMarker = wavBuffer.toString('ascii', dataOffset, dataOffset + 4);
    }
  }

  if (dataMarker !== 'data') {
    throw new Error('Invalid WAV header: "data" subchunk could not be found.');
  }

  const dataSize = wavBuffer.readUInt32LE(dataOffset + 4);
  const expectedBlockAlign = channels * (bitDepth / 8);
  const expectedByteRate = sampleRate * expectedBlockAlign;

  if (blockAlign !== expectedBlockAlign) {
    throw new Error(
      `Inconsistent WAV header: BlockAlign (${blockAlign}) does not match channels * bytesPerSample (${expectedBlockAlign}).`
    );
  }

  if (byteRate !== expectedByteRate) {
    throw new Error(
      `Inconsistent WAV header: ByteRate (${byteRate}) does not match sampleRate * blockAlign (${expectedByteRate}).`
    );
  }

  const expectedRiffSize = 36 + dataSize + (dataSize % 2);
  if (riffChunkSize !== expectedRiffSize && riffChunkSize !== wavBuffer.length - 8) {
    throw new Error(
      `Inconsistent WAV header: RIFF chunk size (${riffChunkSize}) does not match expected size (${expectedRiffSize}).`
    );
  }

  const durationSeconds = Number((dataSize / byteRate).toFixed(2));

  return {
    sampleRate,
    channels,
    bitDepth,
    byteRate,
    blockAlign,
    dataSize,
    fileSize: wavBuffer.length,
    durationSeconds,
  };
}

export interface SaveWavFileOptions {
  /** Directory where the WAV file will be written (created recursively if missing). */
  outputDir: string;
  /** Audio MIME type (e.g. 'audio/pcm;rate=24000') from which sample rate is parsed. */
  mimeType: string;
  /** Optional filename prefix (default: 'greeting'). */
  filenamePrefix?: string;
  /** Channel count (default: 1 for mono). */
  channels?: number;
  /** Bit depth (default: 16-bit LE signed integers). */
  bitDepth?: number;
}

export interface SaveWavResult {
  /** Absolute file path of the written WAV file. */
  filePath: string;
  /** Parsed header metadata verified by re-reading the file from disk. */
  metadata: WavMetadata;
  /** Byte size of the file on disk. */
  fileSize: number;
}

/**
 * Validates, encapsulates, and saves raw linear PCM audio chunks into a standard RIFF/WAVE file.
 *
 * Implements:
 * 1. Chunk validation (non-empty Buffer verification).
 * 2. PCM frame alignment validation.
 * 3. Atomic/exclusive file write (`flag: 'wx'`) to prevent overwriting existing files.
 * 4. Post-save header re-read verification, ensuring the file on disk is valid RIFF/WAVE.
 * 5. Automatic cleanup on verification failure to prevent corrupt files from lingering.
 *
 * @throws {Error} on empty audio, frame misalignment, write failure, or header verification failure.
 */
export async function savePcmChunksToWavFile(
  chunks: Buffer[],
  options: SaveWavFileOptions
): Promise<SaveWavResult> {
  if (!Array.isArray(chunks) || chunks.length === 0) {
    throw new Error('Save mode was requested, but no audio chunks were retained.');
  }

  let totalBytes = 0;
  for (const chunk of chunks) {
    if (!Buffer.isBuffer(chunk)) {
      throw new Error('All audio chunks must be valid Buffer instances.');
    }
    totalBytes += chunk.length;
  }

  if (totalBytes === 0) {
    throw new Error('Save mode was requested, but retained audio chunks are empty (0 bytes).');
  }

  const fullPcmData = Buffer.concat(chunks, totalBytes);
  const sampleRate = parseSampleRateFromMime(options.mimeType);
  const channels = options.channels ?? 1;
  const bitDepth = options.bitDepth ?? 16;
  const blockAlign = channels * (bitDepth / 8);

  // Validate complete frame alignment
  if (fullPcmData.length % blockAlign !== 0) {
    throw new Error(
      `PCM audio alignment failure: Concatenated audio length (${fullPcmData.length} bytes) is not aligned to frame size (${blockAlign} bytes).`
    );
  }

  const wavBuffer = createWavBuffer(fullPcmData, {
    sampleRate,
    channels,
    bitDepth,
  });

  try {
    await fs.promises.mkdir(options.outputDir, { recursive: true });
  } catch (mkdirErr) {
    throw new Error(
      `Failed to create audio output directory at "${options.outputDir}": ${
        mkdirErr instanceof Error ? mkdirErr.message : String(mkdirErr)
      }`
    );
  }

  const timestamp = Date.now();
  const randomId = crypto.randomBytes(4).toString('hex');
  const prefix = options.filenamePrefix ?? 'greeting';
  const filename = `${prefix}-${timestamp}-${randomId}.wav`;
  const targetFilePath = path.resolve(options.outputDir, filename);

  try {
    // Write exclusively without overwriting existing files
    await fs.promises.writeFile(targetFilePath, wavBuffer, { flag: 'wx' });
  } catch (writeErr) {
    throw new Error(
      `Failed to write WAV file to "${targetFilePath}": ${
        writeErr instanceof Error ? writeErr.message : String(writeErr)
      }`
    );
  }

  // Re-read file from disk and verify header integrity against actual file contents
  try {
    const fileContent = await fs.promises.readFile(targetFilePath);
    const meta = parseWavHeader(fileContent);

    if (meta.sampleRate !== sampleRate) {
      throw new Error(
        `Header verification mismatch: declared sampleRate (${meta.sampleRate}) !== parsed sampleRate (${sampleRate}).`
      );
    }
    if (meta.dataSize !== fullPcmData.length) {
      throw new Error(
        `Header verification mismatch: declared dataSize (${meta.dataSize}) !== PCM data length (${fullPcmData.length}).`
      );
    }
    if (meta.fileSize !== fileContent.length) {
      throw new Error(
        `Header verification mismatch: declared fileSize (${meta.fileSize}) !== file byte size (${fileContent.length}).`
      );
    }

    return {
      filePath: targetFilePath,
      metadata: meta,
      fileSize: fileContent.length,
    };
  } catch (verifyErr) {
    // Clean up file if post-save verification failed
    try {
      await fs.promises.unlink(targetFilePath);
    } catch {}
    throw new Error(
      `Post-save WAV header verification failed: ${
        verifyErr instanceof Error ? verifyErr.message : String(verifyErr)
      }`
    );
  }
}

