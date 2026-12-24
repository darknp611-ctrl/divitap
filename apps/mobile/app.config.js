const { version } = require('./package.json');

/**
 * app.json holds the settings; the version comes from package.json, so there is one number to change.
 * The release workflow passes the Play Store build number in DIVITAP_VERSION_CODE.
 */
module.exports = ({ config }) => {
  const code = process.env.DIVITAP_VERSION_CODE;
  if (code && !/^[1-9]\d*$/.test(code)) throw new Error('DIVITAP_VERSION_CODE must be a whole number');
  return { ...config, version, android: { ...config.android, versionCode: code ? Number(code) : config.android.versionCode } };
};
