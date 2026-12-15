/**
 * Every user-visible spelling of the product name derives from here, so a rename
 * is a one-file change (see docs/DECISIONS.md D-002).
 */
export const BRAND = {
  /** Display name. */
  name: 'Anvil',
  /** CLI binary name. */
  bin: 'anvil',
  /** Directory name for global (~/.anvil) and project (.anvil) state. */
  dirName: '.anvil',
  /** Project instructions file read from the project root and global dir. */
  instructionsFile: 'ANVIL.md',
  /** Prefix for environment variables, e.g. ANVIL_MODEL. */
  envPrefix: 'ANVIL_',
} as const;
