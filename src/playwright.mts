import cjs from './playwright.js';

export const {
  test,
  expect,
  prepareMedia,
  hasFfmpeg,
  defaultCacheDir,
  chromiumArgs,
  firefoxPrefs,
  withFakeMedia,
  fakeMediaLaunchOptions,
} = cjs;
export type {
  FakeMediaUser,
  LaunchFakeMediaUser,
  FakeMediaWorkerFixtures,
  FakeMediaTestFixtures,
  FakeMediaOptions,
  PatternOptions,
  PreparedMedia,
} from './playwright.js';
export default cjs;
