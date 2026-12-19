const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = '// vitacore-release-signing';

const RELEASE_SIGNING_BLOCK = `        release {
            ${MARKER}
            def storePath = System.getenv('VITACORE_UPLOAD_STORE_FILE') ?: findProperty('VITACORE_UPLOAD_STORE_FILE')
            def storePass = System.getenv('VITACORE_UPLOAD_STORE_PASSWORD') ?: findProperty('VITACORE_UPLOAD_STORE_PASSWORD')
            def keyAliasValue = System.getenv('VITACORE_UPLOAD_KEY_ALIAS') ?: findProperty('VITACORE_UPLOAD_KEY_ALIAS')
            def keyPass = System.getenv('VITACORE_UPLOAD_KEY_PASSWORD') ?: findProperty('VITACORE_UPLOAD_KEY_PASSWORD')
            if (storePath && storePass && keyAliasValue && keyPass) {
                storeFile file(storePath)
                storePassword storePass
                keyAlias keyAliasValue
                keyPassword keyPass
            }
        }`;

function applyReleaseSigning(contents) {
  if (contents.includes(MARKER)) {
    return contents;
  }

  let next = contents;

  // 1. Allow CI/environment override of versionCode and versionName.
  next = next.replace(
    /^(\s*)versionCode\s+(\d+)\s*$/m,
    "$1versionCode((System.getenv('VITACORE_VERSION_CODE') ?: '$2').toInteger())"
  );
  next = next.replace(
    /^(\s*)versionName\s+"([^"]+)"\s*$/m,
    '$1versionName(System.getenv(\'VITACORE_VERSION_NAME\') ?: "$2")'
  );

  // 2. Add release signingConfig right after debug signingConfig block.
  const signingConfigsPattern = /(signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\n\s*\})(\s*\n\s*\})/;
  if (!signingConfigsPattern.test(next)) {
    throw new Error('with-android-release-signing: could not locate signingConfigs.debug block in android/app/build.gradle');
  }
  next = next.replace(signingConfigsPattern, `$1\n${RELEASE_SIGNING_BLOCK}$2`);

  // 3. Switch buildTypes.release to use signingConfigs.release when configured,
  // and fail fast when VITACORE_REQUIRE_RELEASE_SIGNING=true without credentials.
  const buildTypesReleasePattern = /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
  if (!buildTypesReleasePattern.test(next)) {
    throw new Error('with-android-release-signing: could not locate buildTypes.release signingConfig in android/app/build.gradle');
  }
  const releaseReplacement = `$1def hasReleaseSigning = (
                (System.getenv('VITACORE_UPLOAD_STORE_FILE') ?: findProperty('VITACORE_UPLOAD_STORE_FILE')) &&
                (System.getenv('VITACORE_UPLOAD_STORE_PASSWORD') ?: findProperty('VITACORE_UPLOAD_STORE_PASSWORD')) &&
                (System.getenv('VITACORE_UPLOAD_KEY_ALIAS') ?: findProperty('VITACORE_UPLOAD_KEY_ALIAS')) &&
                (System.getenv('VITACORE_UPLOAD_KEY_PASSWORD') ?: findProperty('VITACORE_UPLOAD_KEY_PASSWORD'))
            ) as boolean
            if (System.getenv('VITACORE_REQUIRE_RELEASE_SIGNING') == 'true' && !hasReleaseSigning) {
                throw new GradleException('Release signing credentials are missing (VITACORE_UPLOAD_*)')
            }
            signingConfig hasReleaseSigning ? signingConfigs.release : signingConfigs.debug`;
  next = next.replace(buildTypesReleasePattern, releaseReplacement);

  return next;
}

function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== 'groovy') {
      throw new Error('with-android-release-signing: only Groovy build.gradle is supported');
    }
    modConfig.modResults.contents = applyReleaseSigning(modConfig.modResults.contents);
    return modConfig;
  });
}

module.exports = withAndroidReleaseSigning;
module.exports.applyReleaseSigning = applyReleaseSigning;
