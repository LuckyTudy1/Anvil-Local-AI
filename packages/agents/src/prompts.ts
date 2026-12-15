import { PROMPTS } from './prompts.generated.js';

export type PromptId = keyof typeof PROMPTS;

/** The version of a prompt, recorded with sessions and eval results. */
export function promptVersion(id: PromptId): number {
  return PROMPTS[id].version;
}

/**
 * Render a prompt, substituting `{{name}}` placeholders. A placeholder with no
 * value is an error, not an empty string: a silently blank "{{cwd}}" in a
 * system prompt is the kind of bug that only shows up as worse model output.
 */
export function renderPrompt(id: PromptId, vars: Record<string, string> = {}): string {
  return PROMPTS[id].text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    const value = vars[name];
    if (value === undefined) throw new Error(`Prompt "${id}" needs a value for {{${name}}}.`);
    return value;
  });
}
