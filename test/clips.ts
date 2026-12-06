import path = require('node:path');
import { spawnSync } from 'node:child_process';

export const CLIP_DIR = path.join(__dirname, '..', '.cache', 'clips');

export const HAS_FFMPEG = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;

export interface Clip {
  file: string;
  rgb: [number, number, number];
  tone: number | null;
}

export const CLIPS = {
  orange: { file: path.join(CLIP_DIR, 'orange-880hz.mp4'), rgb: [230, 120, 20], tone: 880 },
  green: { file: path.join(CLIP_DIR, 'green-silent.mp4'), rgb: [30, 170, 60], tone: null },
  purple: { file: path.join(CLIP_DIR, 'purple-330hz.mp4'), rgb: [130, 40, 170], tone: 330 },
} satisfies Record<string, Clip>;

function hex([r, g, b]: number[]): string {
  return '0x' + [r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('');
}

/** Encodes a solid-colour clip, with a tone when `tone` is set, the way a phone recording would arrive. */
export function makeClip(clip: Clip): void {
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${hex(clip.rgb)}:s=320x240:r=25:d=3`];
  if (clip.tone) args.push('-f', 'lavfi', '-i', `sine=f=${clip.tone}:d=3`, '-c:a', 'aac');
  args.push('-c:v', 'mpeg4', '-q:v', '2', '-pix_fmt', 'yuv420p', '-shortest', clip.file);
  const res = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', args, { encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`could not encode ${clip.file}: ${res.stderr}`);
}
