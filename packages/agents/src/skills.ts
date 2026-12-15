import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { defineTool, toolError, truncateMiddle, type AnyTool } from '@anvil/core';
import { z } from 'zod';

/**
 * Skills (M5, D-023): folders of instructions for a particular job, such as
 * "release a version" or "write a migration". Each has a SKILL.md with a
 * name and a one-line description in its front matter. The system prompt
 * lists the descriptions; the model loads a skill's full text with the skill
 * tool only when it needs it, so twenty skills cost twenty lines of context.
 *
 * Folders: <project>/.anvil/skills/<name>/SKILL.md and ~/.anvil/skills/<name>/SKILL.md.
 * A project skill replaces a personal one of the same name.
 */

export interface Skill {
  name: string;
  description: string;
  /** SKILL.md without its front matter. */
  body: string;
  /** Absolute path of the skill's folder. */
  dir: string;
  source: 'project' | 'user';
}

export interface LoadedSkills {
  skills: Skill[];
  /** Problems worth showing the user, e.g. a SKILL.md without a description. */
  warnings: string[];
}

const MAX_BODY_CHARS = 20_000;
const MAX_FILE_CHARS = 30_000;
const NAME = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** Split "---\nkey: value\n---\nbody" into fields and body. */
export function parseFrontMatter(text: string): { fields: Record<string, string>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { fields: {}, body: text };
  const fields: Record<string, string> = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const field = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (field) fields[field[1]!.toLowerCase()] = unquote(field[2]!.trim());
  }
  return { fields, body: text.slice(match[0].length) };
}

function unquote(value: string): string {
  return /^(["']).*\1$/.test(value) ? value.slice(1, -1) : value;
}

async function skillsIn(
  dir: string,
  source: Skill['source'],
  warnings: string[],
): Promise<Skill[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const skills: Skill[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const folder = join(dir, entry.name);
    let text: string;
    try {
      text = await readFile(join(folder, 'SKILL.md'), 'utf8');
    } catch {
      continue;
    }
    const { fields, body } = parseFrontMatter(text);
    const name = (fields.name ?? entry.name).toLowerCase();
    const description = fields.description?.trim() ?? '';
    if (!NAME.test(name)) {
      warnings.push(
        `Skipped the skill in ${folder}: its name must be lowercase letters, digits, - or _.`,
      );
      continue;
    }
    if (description === '') {
      warnings.push(
        `Skipped the skill "${name}" in ${folder}: SKILL.md needs a description in its front matter.`,
      );
      continue;
    }
    skills.push({ name, description, body: body.trim(), dir: folder, source });
  }
  return skills;
}

/** Load personal skills, then project skills, which win on a name clash. */
export async function loadSkills(projectRoot: string, home: string): Promise<LoadedSkills> {
  const warnings: string[] = [];
  const byName = new Map<string, Skill>();
  for (const skill of await skillsIn(join(home, 'skills'), 'user', warnings)) {
    byName.set(skill.name, skill);
  }
  for (const skill of await skillsIn(join(projectRoot, '.anvil', 'skills'), 'project', warnings)) {
    byName.set(skill.name, skill);
  }
  const skills = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { skills, warnings };
}

/** The system prompt's list of skills. */
export function skillsSection(skills: readonly Skill[]): string | undefined {
  if (skills.length === 0) return undefined;
  return [
    'Skills are instructions for particular jobs. When one fits the task, load it with the skill tool before you start, and follow it.',
    ...skills.map((skill) => `- ${skill.name}: ${skill.description}`),
  ].join('\n');
}

/** Files in a skill's folder other than SKILL.md, relative and forward-slashed. */
async function extraFiles(dir: string, limit = 50): Promise<string[]> {
  const files: string[] = [];
  const walk = async (current: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (files.length >= limit || entry.name.startsWith('.')) continue;
      const path = join(current, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.isFile() && path !== join(dir, 'SKILL.md')) {
        files.push(relative(dir, path).split(sep).join('/'));
      }
    }
  };
  await walk(dir);
  return files.sort();
}

/** Read a file inside a skill's folder; refuses anything that resolves outside it. */
async function readSkillFile(dir: string, file: string): Promise<string | undefined> {
  const root = await realpath(dir);
  let target: string;
  try {
    target = await realpath(resolve(root, file));
  } catch {
    return undefined;
  }
  if (target !== root && !target.startsWith(root + sep)) return undefined;
  if (!(await stat(target)).isFile()) return undefined;
  return readFile(target, 'utf8');
}

/** The tool that loads a skill (or one of its files) into the conversation. */
export function skillTool(skills: readonly Skill[]): AnyTool {
  const byName = new Map(skills.map((skill) => [skill.name, skill]));
  const names = skills.map((skill) => skill.name).join(', ');
  return defineTool({
    name: 'skill',
    description: `Load the instructions of a skill listed under "Skills" in the system prompt, then follow them. Available: ${names}. A skill can name extra files; load one with file.`,
    input: z.object({
      name: z.string().min(1).describe('The skill name'),
      file: z.string().optional().describe('A file inside the skill, e.g. reference.md'),
    }),
    kind: 'meta',
    tier: 'core',
    example: { name: skills[0]?.name ?? 'release' },
    argAliases: { skill: 'name', skill_name: 'name', path: 'file' },
    nameAliases: ['use_skill', 'load_skill', 'skills'],
    async prepare(input) {
      const skill = byName.get(input.name.trim().toLowerCase());
      if (!skill) return toolError(`There is no skill "${input.name}". Available: ${names}.`);
      if (input.file !== undefined && input.file.trim() !== '' && input.file !== 'SKILL.md') {
        const text = await readSkillFile(skill.dir, input.file.trim());
        if (text === undefined) {
          const files = await extraFiles(skill.dir);
          return toolError(
            `The skill "${skill.name}" has no file ${input.file}.${files.length > 0 ? ` Its files: ${files.join(', ')}.` : ''}`,
          );
        }
        return {
          content: `${input.file} from the skill "${skill.name}":\n\n${truncateMiddle(text, MAX_FILE_CHARS)}`,
          summary: `${skill.name}/${input.file}`,
        };
      }
      const files = await extraFiles(skill.dir);
      const more =
        files.length > 0
          ? `\n\nFiles in this skill (load with the file parameter): ${files.join(', ')}.`
          : '';
      return {
        content: `Skill "${skill.name}":\n\n${truncateMiddle(skill.body, MAX_BODY_CHARS)}${more}`,
        summary: `loaded ${skill.name}`,
      };
    },
  });
}
