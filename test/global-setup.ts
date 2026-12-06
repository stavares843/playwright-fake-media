import fs = require('node:fs');
import { CLIPS, CLIP_DIR, HAS_FFMPEG, makeClip } from './clips';

export default function globalSetup(): void {
  if (!HAS_FFMPEG) {
    console.warn('ffmpeg not found: the file conversion tests are skipped, the generated pattern is tested instead');
    return;
  }
  fs.mkdirSync(CLIP_DIR, { recursive: true });
  for (const clip of Object.values(CLIPS)) if (!fs.existsSync(clip.file)) makeClip(clip);
}
