import assert from 'node:assert/strict';
import test from 'node:test';
import plugin from './with-android-release-signing.js';

const { applyReleaseSigning } = plugin;

const SAMPLE_GRADLE = `android {
    defaultConfig {
        applicationId 'com.vitacore.mobile'
        versionCode 1
        versionName "0.1.0"
    }
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
            minifyEnabled true
        }
    }
}
`;

test('applyReleaseSigning adds release signingConfig, version overrides, and preserves debug', () => {
  const out = applyReleaseSigning(SAMPLE_GRADLE);
  assert.match(out, /\/\/ vitacore-release-signing/);
  assert.match(out, /versionCode\(\(System\.getenv\('VITACORE_VERSION_CODE'\) \?: '1'\)\.toInteger\(\)\)/);
  assert.match(out, /versionName\(System\.getenv\('VITACORE_VERSION_NAME'\) \?: "0\.1\.0"\)/);
  assert.match(out, /\) as boolean/);
  assert.doesNotMatch(out, /\bBoolean\(/);
  assert.match(out, /VITACORE_REQUIRE_RELEASE_SIGNING/);
  assert.match(out, /signingConfig hasReleaseSigning \? signingConfigs\.release : signingConfigs\.debug/);
  assert.match(out, /debug \{\s*signingConfig signingConfigs\.debug\s*\}/);
});

test('applyReleaseSigning is idempotent when run twice', () => {
  const once = applyReleaseSigning(SAMPLE_GRADLE);
  const twice = applyReleaseSigning(once);
  assert.equal(twice, once);
});
