import fs = require('node:fs');

export { prepareMedia } from '../dist/index';

/** The same BT.601 limited-range formula, written out independently of the source. */
export function rgbToYuvForTest([r, g, b]: number[]): [number, number, number] {
  return [
    Math.round(0.257 * r + 0.504 * g + 0.098 * b + 16),
    Math.round(-0.148 * r - 0.291 * g + 0.439 * b + 128),
    Math.round(0.439 * r - 0.368 * g - 0.071 * b + 128),
  ];
}

export function readY4m(file: string) {
  const buf = fs.readFileSync(file);
  const end = buf.indexOf(0x0a);
  const header = buf.subarray(0, end).toString('ascii');
  const width = Number(/ W(\d+)/.exec(header)![1]);
  const height = Number(/ H(\d+)/.exec(header)![1]);
  const size = (width * height * 3) / 2;
  const frames: Buffer[] = [];
  let at = end + 1;
  while (at < buf.length) {
    const lineEnd = buf.indexOf(0x0a, at);
    if (!buf.subarray(at, lineEnd).toString('ascii').startsWith('FRAME')) throw new Error(`no FRAME marker at ${at}`);
    frames.push(buf.subarray(lineEnd + 1, lineEnd + 1 + size));
    at = lineEnd + 1 + size;
  }
  if (at !== buf.length) throw new Error('truncated last frame');
  return {
    header,
    frames,
    lumaAt: (frame: number, x: number, y: number) => frames[frame][y * width + x],
    chromaAt: (frame: number, cx: number, cy: number) => {
      const q = (width * height) / 4;
      const i = width * height + cy * (width / 2) + cx;
      return [frames[frame][i], frames[frame][i + q]];
    },
  };
}

export function readWav(file: string) {
  const buf = fs.readFileSync(file);
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('not a WAV');
  let at = 12;
  let fmt: { channels: number; sampleRate: number; bits: number } | undefined;
  let data: Buffer | undefined;
  while (at < buf.length) {
    const id = buf.toString('ascii', at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    const body = buf.subarray(at + 8, at + 8 + size);
    if (id === 'fmt ') fmt = { channels: body.readUInt16LE(2), sampleRate: body.readUInt32LE(4), bits: body.readUInt16LE(14) };
    if (id === 'data') data = body;
    at += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('WAV without fmt or data chunk');
  const samples = new Int16Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length));
  let zeroCrossings = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    peak = Math.max(peak, Math.abs(samples[i]));
    if (i && (samples[i - 1] < 0) !== (samples[i] < 0)) zeroCrossings++;
  }
  return { ...fmt, samples, zeroCrossings, peak };
}
