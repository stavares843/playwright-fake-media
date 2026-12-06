import cjs from './index.js';

export const {
  prepareMedia,
  hasFfmpeg,
  hashFile,
  defaultCacheDir,
  chromiumArgs,
  firefoxPrefs,
  withFakeMedia,
  fakeMediaLaunchOptions,
  writePatternY4m,
  writeToneWav,
  parseColor,
} = cjs;
export type { FakeMediaOptions, PatternOptions, PreparedMedia, LaunchOptionsLike, Rgb, PatternSpec, ToneSpec } from './index.js';
export default cjs;
