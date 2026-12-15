import { homedir } from 'node:os';
import { join } from 'node:path';
import { BRAND } from '../brand.js';

/** Global state directory: $ANVIL_HOME, else ~/.anvil. */
export function anvilHome(env: NodeJS.ProcessEnv = process.env): string {
  const override = env[`${BRAND.envPrefix}HOME`];
  return override && override.length > 0 ? override : join(homedir(), BRAND.dirName);
}

export function globalConfigPath(home: string): string {
  return join(home, 'config.toml');
}

export function projectConfigPath(projectRoot: string): string {
  return join(projectRoot, BRAND.dirName, 'config.toml');
}

export function trustStorePath(home: string): string {
  return join(home, 'trusted.json');
}
