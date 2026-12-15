import { BRAND, errorMessage, trustProject, type LoadedConfig } from '@anvil/core';
import { createProvider, detectLocalServers, isLocalUrl, resolveProfile } from '@anvil/providers';
import { prepareContainer } from '@anvil/tools';
import { fmt, out } from '../term.js';

/** `anvil models`: every model on every reachable local server. */
export async function runModels(loaded: LoadedConfig): Promise<number> {
  const servers = await detectLocalServers(loaded.config.providers);
  if (servers.length === 0) {
    out('No local model servers are running. Run `anvil doctor` for setup help.');
    return 1;
  }
  for (const server of servers) {
    out(fmt.bold(`${server.providerId}`) + fmt.dim(`  ${server.baseUrl}`));
    if (server.models.length === 0) out(fmt.dim('  (no models installed)'));
    for (const model of server.models) {
      out(`  ${model.id}${model.details ? fmt.dim(`  ${model.details}`) : ''}`);
    }
  }
  return 0;
}

/** `anvil doctor`: what config was loaded, what is reachable, what profile applies. */
export async function runDoctor(loaded: LoadedConfig, cwd: string): Promise<number> {
  const { config } = loaded;
  out(fmt.bold(`${BRAND.name} doctor`));
  out(`  node            ${process.version}`);
  out(
    `  project         ${cwd} ${loaded.projectTrusted ? fmt.green('(trusted)') : fmt.dim('(not trusted)')}`,
  );
  out(
    `  config files    ${loaded.sources.length > 0 ? loaded.sources.join(', ') : fmt.dim('none (using defaults)')}`,
  );
  for (const warning of loaded.warnings) out(fmt.yellow(`  warning         ${warning}`));

  out(fmt.bold('\nProviders'));
  let problems = 0;
  for (const [id, provider] of Object.entries(config.providers)) {
    const where = `${provider.type} ${provider.base_url}`;
    if (!isLocalUrl(provider.base_url)) {
      out(`  ${id.padEnd(14)}  ${where} ${fmt.dim('(remote; not probed)')}`);
      continue;
    }
    try {
      const models = await createProvider(id, provider).listModels(AbortSignal.timeout(2000));
      out(`  ${id.padEnd(14)}  ${where} ${fmt.green(`up, ${models.length} model(s)`)}`);
    } catch (error) {
      const code = (error as { cause?: { code?: unknown } }).cause?.code;
      const reason = typeof code === 'string' ? code : errorMessage(error);
      out(`  ${id.padEnd(14)}  ${where} ${fmt.dim(`down (${reason})`)}`);
    }
  }

  out(fmt.bold('\nModel'));
  const { provider, name } = config.model;
  out(`  provider        ${provider ?? fmt.dim('auto-detect')}`);
  out(`  name            ${name ?? fmt.dim('auto-detect')}`);
  if (name !== undefined) {
    const profile = resolveProfile(name, { overrides: config.profiles });
    out(`  profile         ${JSON.stringify(profile)}`);
  } else {
    const servers = await detectLocalServers(config.providers);
    if (servers.length === 0) {
      problems++;
      out(fmt.red('  No model server is running and no model is configured.'));
    }
  }

  out(fmt.bold('\nCommand sandbox'));
  const { sandbox } = config;
  if (sandbox.mode === 'off') {
    out(`  mode            off ${fmt.dim('(commands run directly on this machine)')}`);
  } else {
    const check = await prepareContainer(sandbox, (line) => out(fmt.dim(`  ${line}`)));
    if (!check.ok) problems++;
    out(`  mode            docker, ${sandbox.network ? 'network on' : 'no network'}`);
    out(`  image           ${check.ok ? fmt.green(check.message) : fmt.red(check.message)}`);
  }
  return problems > 0 ? 1 : 0;
}

/** `anvil trust`: let this project's config loosen settings. */
export async function runTrust(loaded: LoadedConfig, cwd: string): Promise<number> {
  await trustProject(loaded.home, cwd);
  out(`Trusted ${cwd}. Its .anvil/config.toml can now relax permissions and define providers.`);
  return 0;
}
