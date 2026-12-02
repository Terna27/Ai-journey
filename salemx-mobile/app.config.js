module.exports = ({ config }) => {
  const isDevArm64 =
    process.env.APP_VARIANT === 'development' ||
    process.env.EAS_BUILD_PROFILE === 'development-arm64';

  if (!isDevArm64) {
    return config;
  }

  return {
    ...config,
    name: 'Salem-X Dev',
    scheme: 'salemx-dev',
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.salemx.music.dev',
    },
    android: {
      ...config.android,
      package: 'com.salemx.music.dev',
    },
  };
};
