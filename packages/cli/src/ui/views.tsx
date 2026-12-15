import { Box, Text, useAnimation } from 'ink';
import type { FileDiff } from '@anvil/core';
import type { Entry } from './controller.js';
import {
  clipLines,
  describeCall,
  describeResult,
  diffHeader,
  diffLines,
  formatTokens,
  type DiffLine,
} from './format.js';

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export function Spinner({ label }: { label: string }) {
  const { frame } = useAnimation({ interval: 80 });
  return (
    <Text>
      <Text color="cyan">{SPINNER[frame % SPINNER.length]}</Text> <Text dimColor>{label}</Text>
    </Text>
  );
}

// --- Markdown (just enough for model replies) ---

function InlineMd({ text }: { text: string }) {
  const parts = text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/g);
  return (
    <Text>
      {parts.map((part, i) => {
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
          return (
            <Text key={i} color="cyan">
              {part.slice(1, -1)}
            </Text>
          );
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4)
          return (
            <Text key={i} bold>
              {part.slice(2, -2)}
            </Text>
          );
        return part;
      })}
    </Text>
  );
}

export function Markdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const out: React.ReactNode[] = [];
  let inFence = false;
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) {
      out.push(
        <Text key={i} color="cyan">
          {'  '}
          {line}
        </Text>,
      );
      return;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      out.push(
        <Text key={i} bold>
          {heading[1]}
        </Text>,
      );
      return;
    }
    const bullet = /^(\s*)[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      out.push(
        <Text key={i}>
          {bullet[1]}• <InlineMd text={bullet[2]!} />
        </Text>,
      );
      return;
    }
    out.push(<InlineMd key={i} text={line} />);
  });
  return <Box flexDirection="column">{out}</Box>;
}

// --- Diffs ---

function DiffLineView({ line }: { line: DiffLine }) {
  switch (line.kind) {
    case 'add':
      return <Text color="green">{line.text}</Text>;
    case 'del':
      return <Text color="red">{line.text}</Text>;
    case 'hunk':
      return (
        <Text color="cyan" dimColor>
          {line.text}
        </Text>
      );
    default:
      return <Text dimColor>{line.text}</Text>;
  }
}

export function DiffView({ diff, maxLines }: { diff: FileDiff; maxLines: number }) {
  const { head, tail, omitted } = clipLines(diffLines(diff), maxLines);
  return (
    <Box flexDirection="column">
      <Text bold>{diffHeader(diff)}</Text>
      {head.map((line, i) => (
        <DiffLineView key={`h${i}`} line={line} />
      ))}
      {omitted > 0 && <Text dimColor>{`  … ${omitted} more lines (Ctrl+O for full output)`}</Text>}
      {tail.map((line, i) => (
        <DiffLineView key={`t${i}`} line={line} />
      ))}
    </Box>
  );
}

// --- Transcript entries ---

const STATUS_ICON = {
  pending: { icon: '○', color: 'gray' },
  running: { icon: '◐', color: 'yellow' },
  ok: { icon: '●', color: 'green' },
  error: { icon: '✗', color: 'red' },
  denied: { icon: '⊘', color: 'red' },
  skipped: { icon: '○', color: 'gray' },
} as const;

function lastLines(text: string, n: number): string[] {
  return text.replace(/\s+$/, '').split('\n').slice(-n);
}

function ToolView({
  entry,
  verbose,
}: {
  entry: Extract<Entry, { kind: 'tool' }>;
  verbose: boolean;
}) {
  const { icon, color } = STATUS_ICON[entry.status];
  const result = entry.result;
  const finished = result !== undefined;
  const showErrorTail = finished && entry.status === 'error' && entry.call.name === 'run_command';
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>
        <Text color={color}>{icon}</Text> <Text bold>{describeCall(entry.call)}</Text>
      </Text>
      {!finished && entry.output !== '' && (
        <Box flexDirection="column" marginLeft={2}>
          {lastLines(entry.output, 5).map((line, i) => (
            <Text key={i} dimColor wrap="truncate-end">
              {line}
            </Text>
          ))}
        </Box>
      )}
      {result && (
        <Box flexDirection="column" marginLeft={2}>
          <Text color={entry.status === 'ok' ? undefined : color} dimColor={entry.status === 'ok'}>
            ⎿{' '}
            {describeResult(
              result,
              entry.status === 'pending' || entry.status === 'running' ? 'ok' : entry.status,
            )}
          </Text>
          {verbose && !result.diffs?.length && (
            <Box flexDirection="column" marginLeft={2}>
              {clipLines(result.content.split('\n'), 200).head.map((line, i) => (
                <Text key={i} dimColor>
                  {line}
                </Text>
              ))}
            </Box>
          )}
          {!verbose && result.display !== undefined && (
            <Box flexDirection="column" marginLeft={2}>
              {result.display.split('\n').map((line, i) => (
                <Text key={i} dimColor={line.startsWith('[x]')} wrap="truncate-end">
                  {line}
                </Text>
              ))}
            </Box>
          )}
          {!verbose && showErrorTail && (
            <Box flexDirection="column" marginLeft={2}>
              {lastLines(result.content, 8).map((line, i) => (
                <Text key={i} dimColor wrap="truncate-end">
                  {line}
                </Text>
              ))}
            </Box>
          )}
          {result.diffs?.map((diff) => (
            <Box key={diff.path} marginLeft={2}>
              <DiffView diff={diff} maxLines={verbose ? 2000 : 30} />
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}

export function EntryView({
  entry,
  verbose,
  showReasoning,
}: {
  entry: Entry;
  verbose: boolean;
  showReasoning: boolean;
}) {
  switch (entry.kind) {
    case 'user':
      return entry.guidance ? (
        <Box marginTop={1}>
          <Text dimColor italic>
            ↳ guidance: {entry.text}
          </Text>
        </Box>
      ) : (
        <Box marginTop={1}>
          <Text bold color="blue">
            ›{' '}
          </Text>
          <Text bold>{entry.text}</Text>
        </Box>
      );
    case 'assistant':
      return (
        <Box marginTop={1}>
          <Markdown text={entry.text} />
        </Box>
      );
    case 'reasoning': {
      if (!showReasoning) return null;
      const lines = entry.text.trim().split('\n');
      if (!entry.final || verbose) {
        const shown = verbose ? lines : lines.slice(-3);
        return (
          <Box flexDirection="column" marginTop={1}>
            {shown.map((line, i) => (
              <Text key={i} dimColor italic wrap="truncate-end">
                {line}
              </Text>
            ))}
          </Box>
        );
      }
      return (
        <Box marginTop={1}>
          <Text dimColor italic>
            ✻ thought for {lines.length} line{lines.length === 1 ? '' : 's'}
          </Text>
        </Box>
      );
    }
    case 'tool':
      return <ToolView entry={entry} verbose={verbose} />;
    case 'notice': {
      const color = entry.level === 'error' ? 'red' : entry.level === 'warn' ? 'yellow' : undefined;
      return (
        <Box marginTop={1}>
          <Text color={color} dimColor={entry.level === 'info'}>
            {entry.text}
          </Text>
        </Box>
      );
    }
    case 'help':
      return (
        <Box flexDirection="column" marginTop={1}>
          {entry.lines.map((line, i) => (
            <Text key={i} dimColor={i > 0 || entry.lines.length === 1}>
              {line}
            </Text>
          ))}
        </Box>
      );
  }
}

// --- Status bar ---

export function StatusBar(props: {
  model: string;
  contextTokens: number;
  contextWindow: number;
  estimated: boolean;
  running: boolean;
  step: number;
  verbose: boolean;
  mode?: 'act' | 'plan';
}) {
  const pct =
    props.contextWindow > 0 ? Math.round((props.contextTokens / props.contextWindow) * 100) : 0;
  const ctxColor = pct >= 85 ? 'red' : pct >= 65 ? 'yellow' : undefined;
  return (
    <Box justifyContent="space-between">
      <Text dimColor>
        {props.mode === 'plan' ? (
          <Text color="cyan" bold>
            {'plan mode · '}
          </Text>
        ) : (
          ''
        )}
        {props.model} · <Text color={ctxColor}>{`ctx ${props.estimated ? '~' : ''}${pct}%`}</Text>
        {` (${formatTokens(props.contextTokens)}/${formatTokens(props.contextWindow)})`}
        {props.running && props.step > 0 ? ` · step ${props.step}` : ''}
        {props.verbose ? ' · full output' : ''}
      </Text>
      <Text dimColor>
        {props.running ? 'Esc to interrupt · type to guide' : '/help · Ctrl+O output'}
      </Text>
    </Box>
  );
}
