const Logger = require('../Logger');
const logger = new Logger();

let getSecrets = null;
try {
  ({ getSecrets } = require('docker-secret'));
} catch (err) {
  // A root-only /run/secrets directory can make docker-secret throw during
  // require. That must not crash the app; explicit env/file config still works.
  logger.log('Docker secrets are not readable; continuing with environment configuration', 'ERROR');
}

const initDockerSecrets = () => {
  if (typeof getSecrets !== 'function') return;

  try {
    const secrets = getSecrets();

    for (const property in secrets) {
      const upperProperty = property.toUpperCase();

      process.env[upperProperty] = secrets[property];

      logger.log(`${upperProperty} was overwritten with docker secret value`);
    }
  } catch (e) {
    logger.log('Failed to initialize docker secrets; continuing with environment configuration', 'ERROR');
  }
};

module.exports = initDockerSecrets;
