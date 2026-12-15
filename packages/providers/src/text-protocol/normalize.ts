import type { JsonSchema, ToolSpec } from '@anvil/core';

/**
 * Turn whatever a model produced as a tool name and arguments into the
 * canonical call: real tool name, real argument names, values coerced to the
 * schema's types. Used for both native and text-protocol tool calls, because
 * small models make the same mistakes in both.
 */

/** "readFile", "read-file", "Read_File" → "readfile". */
function canonical(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function resolveToolName(name: string, tools: readonly ToolSpec[]): ToolSpec | undefined {
  const exact = tools.find((t) => t.name === name);
  if (exact) return exact;
  const wanted = canonical(name);
  return tools.find(
    (t) =>
      canonical(t.name) === wanted || (t.nameAliases ?? []).some((a) => canonical(a) === wanted),
  );
}

function properties(spec: ToolSpec): Record<string, JsonSchema> {
  const props = spec.parameters.properties;
  return typeof props === 'object' && props !== null ? (props as Record<string, JsonSchema>) : {};
}

export function resolveArgName(name: string, spec: ToolSpec): string {
  const props = properties(spec);
  if (name in props) return name;
  const alias = spec.argAliases?.[name];
  if (alias !== undefined) return alias;
  const wanted = canonical(name);
  for (const prop of Object.keys(props)) if (canonical(prop) === wanted) return prop;
  for (const [aliasName, target] of Object.entries(spec.argAliases ?? {})) {
    if (canonical(aliasName) === wanted) return target;
  }
  return name;
}

function schemaTypes(schema: JsonSchema | undefined): string[] {
  if (!schema) return [];
  const type = schema.type;
  if (typeof type === 'string') return [type];
  if (Array.isArray(type)) return type.filter((t): t is string => typeof t === 'string');
  const variants = (schema.anyOf ?? schema.oneOf) as JsonSchema[] | undefined;
  return Array.isArray(variants) ? variants.flatMap(schemaTypes) : [];
}

/**
 * Coerce a value toward the schema type. Only lossless, unambiguous
 * conversions are made; anything else is left for validation to reject with a
 * clear message.
 */
export function coerceValue(value: unknown, schema: JsonSchema | undefined): unknown {
  const types = schemaTypes(schema);
  if (types.length === 0 || typeof value !== 'string') return value;
  if (types.includes('string')) return value;
  const text = value.trim();
  if ((types.includes('integer') || types.includes('number')) && /^-?\d+(\.\d+)?$/.test(text)) {
    return Number(text);
  }
  if (types.includes('boolean')) {
    if (/^(true|yes)$/i.test(text)) return true;
    if (/^(false|no)$/i.test(text)) return false;
  }
  if (types.includes('array') || types.includes('object')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      if (types.includes('array')) {
        // A newline- or comma-separated list is the natural way to write an array as text.
        const items = text.includes('\n') ? text.split('\n') : text.split(',');
        return items.map((item) => item.trim()).filter((item) => item.length > 0);
      }
    }
  }
  return value;
}

export function normalizeArguments(
  args: Record<string, unknown>,
  spec: ToolSpec,
): Record<string, unknown> {
  const props = properties(spec);
  const out: Record<string, unknown> = {};
  for (const [rawName, value] of Object.entries(args)) {
    const name = resolveArgName(rawName, spec);
    // A real name beats an alias when the model supplies both.
    if (name in out && rawName !== name) continue;
    out[name] = coerceValue(value, props[name]);
  }
  return out;
}

export type NormalizedCall =
  { ok: true; name: string; arguments: Record<string, unknown> } | { ok: false; error: string };

export function normalizeToolCall(
  name: string,
  args: unknown,
  tools: readonly ToolSpec[],
): NormalizedCall {
  const spec = resolveToolName(name.trim(), tools);
  if (!spec) {
    return {
      ok: false,
      error: `Unknown tool "${name}". Available tools: ${tools.map((t) => t.name).join(', ')}.`,
    };
  }
  if (args === undefined || args === null) return { ok: true, name: spec.name, arguments: {} };
  if (typeof args !== 'object' || Array.isArray(args)) {
    return { ok: false, error: `Arguments for ${spec.name} must be named parameters.` };
  }
  return {
    ok: true,
    name: spec.name,
    arguments: normalizeArguments(args as Record<string, unknown>, spec),
  };
}
