import {
  SandboxError,
  toolError,
  type AccessMode,
  type ToolContext,
  type ToolResult,
} from '@anvil/core';

/** Resolve a model-supplied path, turning sandbox violations into tool errors. */
export async function resolvePath(
  ctx: ToolContext,
  path: string,
  mode: AccessMode,
): Promise<{ ok: true; abs: string; rel: string } | { ok: false; error: ToolResult }> {
  try {
    const abs = await ctx.sandbox.resolve(path, mode);
    return { ok: true, abs, rel: ctx.sandbox.relative(abs) };
  } catch (error) {
    if (error instanceof SandboxError) return { ok: false, error: toolError(error.message) };
    throw error;
  }
}

export function plural(n: number, word: string): string {
  if (n === 1) return `${n} ${word}`;
  return `${n} ${word}${/(s|x|z|ch|sh)$/.test(word) ? 'es' : 's'}`;
}
