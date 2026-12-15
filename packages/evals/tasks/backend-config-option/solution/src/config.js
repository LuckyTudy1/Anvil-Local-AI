/**
 * Read the service configuration from environment variables.
 * @param {Record<string, string | undefined>} env usually process.env
 */
export function loadConfig(env) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a number from 1 to 65535, not ${env.PORT}`);
  }
  const logLevel = (env.LOG_LEVEL ?? 'info').toLowerCase();
  if (!['debug', 'info', 'warn', 'error'].includes(logLevel)) {
    throw new Error(`LOG_LEVEL must be debug, info, warn or error, not ${env.LOG_LEVEL}`);
  }
  return {
    port,
    logLevel,
    debug: env.DEBUG === '1' || env.DEBUG === 'true',
  };
}
