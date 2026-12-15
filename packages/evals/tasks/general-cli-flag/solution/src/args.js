/**
 * Parse command-line arguments.
 * @param {string[]} argv arguments without the node binary and script path
 */
export function parseArgs(argv) {
  const result = { files: [], help: false, verbose: false };
  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') result.help = true;
    else if (arg === '--verbose' || arg === '-v') result.verbose = true;
    else if (arg.startsWith('-')) throw new Error(`Unknown option ${arg}`);
    else result.files.push(arg);
  }
  return result;
}
