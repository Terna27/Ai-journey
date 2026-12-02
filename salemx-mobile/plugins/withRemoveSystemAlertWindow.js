const { AndroidConfig, createRunOncePlugin, withAndroidManifest } = require('@expo/config-plugins');

const PERMISSION = 'android.permission.SYSTEM_ALERT_WINDOW';

function withRemoveSystemAlertWindow(config) {
  if (Array.isArray(config.android?.permissions)) {
    config.android.permissions = config.android.permissions.filter(
      (p) => p !== PERMISSION && p !== 'SYSTEM_ALERT_WINDOW'
    );
  }

  return withAndroidManifest(config, (modConfig) => {
    AndroidConfig.Permissions.removePermissions(modConfig.modResults, [PERMISSION]);
    return modConfig;
  });
}

module.exports = createRunOncePlugin(
  withRemoveSystemAlertWindow,
  'withRemoveSystemAlertWindow',
  '1.0.0'
);
