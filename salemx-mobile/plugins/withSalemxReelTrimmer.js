const { withDangerousMod, withAppBuildGradle, withMainApplication, createRunOncePlugin } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const withMedia3Dependency = (config) => {
  return withAppBuildGradle(config, (modConfig) => {
    if (!modConfig.modResults.contents.includes('androidx.media3:media3-transformer')) {
      modConfig.modResults.contents = modConfig.modResults.contents.replace(
        /dependencies\s*\{/,
        `dependencies {\n    implementation("androidx.media3:media3-transformer:1.6.1")`
      );
    }
    return modConfig;
  });
};

const withSalemxPackage = (config) => {
  return withMainApplication(config, (modConfig) => {
    if (!modConfig.modResults.contents.includes('SalemxReelTrimPackage')) {
      modConfig.modResults.contents = modConfig.modResults.contents.replace(
        /PackageList\(this\)\.packages\.apply\s*\{/,
        `PackageList(this).packages.apply {\n          add(SalemxReelTrimPackage())`
      );
    }
    return modConfig;
  });
};

const withSalemxTrimmerSource = (config) => {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const androidPackage = modConfig.android?.package || 'com.salemx.music';
      const packageSegments = androidPackage.split('.').filter(Boolean);
      const targetDir = path.join(
        projectRoot,
        'android',
        'app',
        'src',
        'main',
        'java',
        ...packageSegments
      );
      const targetFile = path.join(targetDir, 'SalemxReelTrimmer.kt');
      const sourceFile = path.join(projectRoot, 'plugins', 'SalemxReelTrimmer.kt');

      if (fs.existsSync(sourceFile)) {
        fs.mkdirSync(targetDir, { recursive: true });
        const sourceContents = fs.readFileSync(sourceFile, 'utf8');
        const updatedContents = sourceContents.replace(
          /^package\s+[^\r\n]+/m,
          `package ${androidPackage}`
        );
        fs.writeFileSync(targetFile, updatedContents, 'utf8');
      }
      return modConfig;
    },
  ]);
};

function withSalemxReelTrimmer(config) {
  config = withMedia3Dependency(config);
  config = withSalemxPackage(config);
  config = withSalemxTrimmerSource(config);
  return config;
}

module.exports = createRunOncePlugin(withSalemxReelTrimmer, 'withSalemxReelTrimmer', '1.0.0');
