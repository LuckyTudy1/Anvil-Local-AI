import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { trustStorePath } from './paths.js';

/**
 * Project trust (DESIGN.md §9). An untrusted project's config may only tighten
 * settings; trusting a project lets its config loosen permissions and define
 * providers. Trust is keyed by the project's realpath.
 */

const TrustStore = z.object({ projects: z.array(z.string()) });

async function readStore(home: string): Promise<string[]> {
  try {
    const raw = await readFile(trustStorePath(home), 'utf8');
    const parsed = TrustStore.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.projects : [];
  } catch {
    return [];
  }
}

export async function isProjectTrusted(home: string, projectRoot: string): Promise<boolean> {
  const root = await realpath(projectRoot);
  return (await readStore(home)).includes(root);
}

export async function trustProject(home: string, projectRoot: string): Promise<void> {
  const root = await realpath(projectRoot);
  const projects = await readStore(home);
  if (projects.includes(root)) return;
  projects.push(root);
  const file = trustStorePath(home);
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify({ projects }, null, 2)}\n`, 'utf8');
  await rename(tmp, file);
}
