import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  coderSystemPrompt,
  loadSkills,
  parseFrontMatter,
  skillsSection,
  skillTool,
} from '../src/index.js';
import { ConfigSchema, isToolAction, Sandbox, type ToolContext } from '@anvil/core';

async function tree(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'anvil-skills-'));
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), content);
  }
  return root;
}

const skill = (name: string, description: string, body: string) =>
  `---\nname: ${name}\ndescription: "${description}"\n---\n${body}\n`;

async function ctx(root: string): Promise<ToolContext> {
  const sandbox = await Sandbox.create(root);
  return {
    root,
    sandbox,
    config: ConfigSchema.parse({}),
    session: { filesRead: new Set() },
    signal: new AbortController().signal,
    resultBudgetChars: 10_000,
  };
}

describe('skills', () => {
  it('parses front matter', () => {
    expect(parseFrontMatter("---\nname: a\ndescription: 'b c'\n---\nbody")).toEqual({
      fields: { name: 'a', description: 'b c' },
      body: 'body',
    });
    expect(parseFrontMatter('no front matter').fields).toEqual({});
  });

  it('loads personal and project skills; the project wins a clash', async () => {
    const home = await tree({
      'skills/release/SKILL.md': skill('release', 'Cut a release', 'Personal release steps.'),
      'skills/notes/SKILL.md': skill('notes', 'Write release notes', 'Use past tense.'),
      'skills/broken/SKILL.md': '---\nname: broken\n---\nNo description.',
    });
    const project = await tree({
      '.anvil/skills/release/SKILL.md': skill(
        'release',
        'Release this project',
        'Run pnpm release.',
      ),
      '.anvil/skills/release/checklist.md': '- bump the version',
    });
    const { skills, warnings } = await loadSkills(project, home);
    expect(skills.map((s) => `${s.name}:${s.source}`)).toEqual(['notes:user', 'release:project']);
    expect(warnings).toEqual([
      expect.stringMatching(/Skipped the skill "broken".*needs a description/),
    ]);

    const section = skillsSection(skills)!;
    expect(section).toContain('- release: Release this project');
    expect(coderSystemPrompt({ cwd: project }, { skills: section })).toContain(
      '# Skills\nSkills are instructions for particular jobs.',
    );

    const tool = skillTool(skills);
    const context = await ctx(project);
    const loaded = await tool.prepare({ name: 'Release' }, context);
    expect(isToolAction(loaded)).toBe(false);
    expect(loaded).toMatchObject({
      content:
        'Skill "release":\n\nRun pnpm release.\n\nFiles in this skill (load with the file parameter): checklist.md.',
    });
    expect(await tool.prepare({ name: 'release', file: 'checklist.md' }, context)).toMatchObject({
      content: 'checklist.md from the skill "release":\n\n- bump the version',
    });
    expect(
      await tool.prepare({ name: 'release', file: '../../../package.json' }, context),
    ).toMatchObject({ isError: true });
    expect(await tool.prepare({ name: 'deploy' }, context)).toMatchObject({
      isError: true,
      content: 'There is no skill "deploy". Available: notes, release.',
    });
  });
});
