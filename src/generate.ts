import fs = require('node:fs');

export type Rgb = [number, number, number];

export interface PatternSpec {
  width: number;
  height: number;
  fps: number;
  seconds: number;
  color: Rgb;
}

export interface ToneSpec {
  seconds: number;
  /** Hz; 0 writes silence. */
  frequency: number;
  sampleRate?: number;
}

export function parseColor(color: string | Rgb): Rgb {
  if (Array.isArray(color)) {
    if (color.length !== 3 || color.some((c) => !Number.isInteger(c) || c < 0 || c > 255)) {
      throw new TypeError(`playwright-fake-media: colour must be three integers 0-255, got ${JSON.stringify(color)}`);
    }
    return [color[0], color[1], color[2]];
  }
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) throw new TypeError(`playwright-fake-media: colour must look like #rrggbb, got ${JSON.stringify(color)}`);
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

// BT.601 limited range, which is how Chromium decodes I420 frames by default.
export function rgbToYuv([r, g, b]: Rgb): Rgb {
  const y = 16 + (65.481 * r + 128.553 * g + 24.966 * b) / 255;
  const u = 128 + (-37.797 * r - 74.203 * g + 112 * b) / 255;
  const v = 128 + (112 * r - 93.786 * g - 18.214 * b) / 255;
  return [Math.round(y), Math.round(u), Math.round(v)];
}

/** Writes a solid-colour Y4M with a white square sliding along the bottom, so frames differ. */
export function writePatternY4m(file: string, spec: PatternSpec): void {
  const { width, height, fps } = spec;
  if (width % 2 || height % 2) throw new RangeError('playwright-fake-media: width and height must be even');
  const frames = Math.max(1, Math.round(spec.seconds * fps));
  const [y, u, v] = rgbToYuv(spec.color);
  const [wy, wu, wv] = rgbToYuv([255, 255, 255]);
  const lumaSize = width * height;
  const chromaSize = lumaSize / 4;
  const background = Buffer.alloc(lumaSize + 2 * chromaSize);
  background.fill(y, 0, lumaSize);
  background.fill(u, lumaSize, lumaSize + chromaSize);
  background.fill(v, lumaSize + chromaSize);

  const side = Math.max(2, Math.floor(height / 8) & ~1);
  const top = height - side;
  const fd = fs.openSync(file, 'w');
  try {
    fs.writeSync(fd, `YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420jpeg\n`);
    const frame = Buffer.alloc(background.length);
    for (let i = 0; i < frames; i++) {
      background.copy(frame);
      const left = frames > 1 ? Math.floor(((width - side) * i) / (frames - 1)) & ~1 : 0;
      for (let row = top; row < height; row++) frame.fill(wy, row * width + left, row * width + left + side);
      for (let row = top / 2; row < height / 2; row++) {
        const start = row * (width / 2) + left / 2;
        frame.fill(wu, lumaSize + start, lumaSize + start + side / 2);
        frame.fill(wv, lumaSize + chromaSize + start, lumaSize + chromaSize + start + side / 2);
      }
      fs.writeSync(fd, 'FRAME\n');
      fs.writeSync(fd, frame);
    }
  } finally {
    fs.closeSync(fd);
  }
}

/** Writes a mono 16-bit PCM WAV of a sine tone at half scale. */
export function writeToneWav(file: string, spec: ToneSpec): void {
  const rate = spec.sampleRate ?? 48000;
  const samples = Math.max(1, Math.round(spec.seconds * rate));
  const data = Buffer.alloc(samples * 2);
  if (spec.frequency > 0) {
    for (let i = 0; i < samples; i++) {
      data.writeInt16LE(Math.round(16383 * Math.sin((2 * Math.PI * spec.frequency * i) / rate)), i * 2);
    }
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, data]));
}
