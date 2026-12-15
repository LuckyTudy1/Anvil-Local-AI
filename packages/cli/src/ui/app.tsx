import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Box, Static, Text, useApp, useInput } from 'ink';
import type { ApprovalAnswer, ApprovalRequest } from '@anvil/core';
import type { Entry, UiController } from './controller.js';
import { applyKey, EMPTY, History, type EditorState } from './editor.js';
import { DiffView, EntryView, Spinner, StatusBar } from './views.js';

// --- Input box ---

function renderWithCursor(state: EditorState, active: boolean) {
  const { text, cursor } = state;
  const before = text.slice(0, cursor);
  const at = text[cursor];
  const after = text.slice(cursor + 1);
  if (!active) return <Text>{text}</Text>;
  return (
    <Text>
      {before}
      <Text inverse>{at === undefined || at === '\n' ? ' ' : at}</Text>
      {at === '\n' ? '\n' : ''}
      {after}
    </Text>
  );
}

export function InputBox(props: {
  active: boolean;
  placeholder: string;
  prompt?: string;
  history?: History;
  onSubmit: (text: string) => boolean | void;
  onEof?: () => void;
  /** Bumped by the parent to clear the box (e.g. Ctrl+C). */
  clearSignal?: number;
}) {
  const [state, setState] = useState<EditorState>(EMPTY);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (props.clearSignal) setState(EMPTY);
  }, [props.clearSignal]);

  useInput(
    (input, key) => {
      if (key.escape || (key.ctrl && (input === 'c' || input === 'o'))) return; // handled by App
      const current = stateRef.current;
      const { state: next, action } = applyKey(current, input, key);
      switch (action) {
        case 'submit': {
          const accepted = props.onSubmit(current.text);
          if (accepted !== false || current.text.startsWith('/')) {
            props.history?.push(current.text);
            setState(EMPTY);
          }
          return;
        }
        case 'history-prev': {
          const prev = props.history?.prev(current.text);
          if (prev !== undefined) setState({ text: prev, cursor: prev.length });
          return;
        }
        case 'history-next': {
          const nextText = props.history?.next();
          if (nextText !== undefined) setState({ text: nextText, cursor: nextText.length });
          return;
        }
        case 'eof':
          props.onEof?.();
          return;
        default:
          if (next !== current) setState(next);
      }
    },
    { isActive: props.active },
  );

  const empty = state.text === '';
  return (
    <Box borderStyle="round" borderColor={props.active ? 'blue' : 'gray'} paddingX={1}>
      <Text color="blue" bold>
        {props.prompt ?? '›'}{' '}
      </Text>
      {empty ? (
        <Text>
          {props.active ? <Text inverse> </Text> : null}
          <Text dimColor>{props.placeholder}</Text>
        </Text>
      ) : (
        renderWithCursor(state, props.active)
      )}
    </Box>
  );
}

// --- Approval prompt ---

export function ApprovalPrompt(props: {
  request: ApprovalRequest;
  verbose: boolean;
  onAnswer: (answer: ApprovalAnswer) => void;
}) {
  const [feedback, setFeedback] = useState(false);
  const { request } = props;

  useInput(
    (input, key) => {
      if (key.escape) return props.onAnswer({ kind: 'no' });
      const choice = input.toLowerCase();
      // Only an explicit key approves: an Enter meant for the input box must not.
      if (choice === 'y') props.onAnswer({ kind: 'yes' });
      else if (choice === 'a') props.onAnswer({ kind: 'always' });
      else if (choice === 'n') setFeedback(true);
    },
    { isActive: !feedback },
  );

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="yellow" paddingX={1} marginTop={1}>
      <Text bold color="yellow">
        {request.preview.title}
      </Text>
      {request.preview.command !== undefined && (
        <Text color="cyan">$ {request.preview.command}</Text>
      )}
      {request.preview.diffs?.map((diff) => (
        <DiffView key={diff.path} diff={diff} maxLines={props.verbose ? 2000 : 40} />
      ))}
      <Text dimColor>Needs approval: {request.reason}</Text>
      {feedback ? (
        <InputBox
          active
          prompt="✗"
          placeholder="What should the agent do instead? (Enter with nothing to just stop)"
          onSubmit={(text) => {
            const trimmed = text.trim();
            props.onAnswer(trimmed ? { kind: 'no', feedback: trimmed } : { kind: 'no' });
          }}
        />
      ) : (
        <Text>
          <Text bold color="green">
            y
          </Text>{' '}
          yes ·{' '}
          <Text bold color="green">
            a
          </Text>{' '}
          yes, and don't ask again for <Text italic>{request.permissionKey}</Text> this session ·{' '}
          <Text bold color="red">
            n
          </Text>{' '}
          no, and say what to do instead · <Text bold>Esc</Text> stop
        </Text>
      )}
    </Box>
  );
}

// --- App ---

export interface AppProps {
  controller: UiController;
  showReasoning: boolean;
}

export function App({ controller, showReasoning }: AppProps) {
  const state = useSyncExternalStore(controller.subscribe, controller.getState);
  const { exit } = useApp();
  const history = useRef(new History()).current;
  const [clearSignal, setClearSignal] = useState(0);
  const lastCtrlC = useRef(0);

  useEffect(() => {
    if (state.exiting) exit();
  }, [state.exiting, exit]);

  useInput((input, key) => {
    if (key.ctrl && input === 'o') {
      controller.toggleVerbose();
      return;
    }
    if (key.shift && key.tab && !state.approval) {
      controller.toggleMode();
      return;
    }
    if (key.escape && state.running && !state.approval) {
      controller.interrupt();
      return;
    }
    if (key.ctrl && input === 'c') {
      if (state.running) {
        controller.interrupt();
        return;
      }
      const now = Date.now();
      if (now - lastCtrlC.current < 1500) {
        controller.exit();
        return;
      }
      lastCtrlC.current = now;
      setClearSignal((n) => n + 1);
    }
  });

  const renderEntry = (entry: Entry) => (
    <EntryView key={entry.id} entry={entry} verbose={state.verbose} showReasoning={showReasoning} />
  );

  const waitingForModel =
    state.running &&
    !state.approval &&
    !state.question &&
    !state.live.some((e) => (e.kind === 'assistant' || e.kind === 'reasoning') && !e.final) &&
    !state.live.some((e) => e.kind === 'tool' && e.status === 'running');

  return (
    <Box flexDirection="column">
      <Static items={state.done}>{renderEntry}</Static>
      {state.live.map(renderEntry)}
      {waitingForModel && (
        <Box marginTop={1}>
          <Spinner label={state.live.some((e) => e.kind === 'tool') ? 'working…' : 'thinking…'} />
        </Box>
      )}
      {state.question !== undefined && (
        <Box marginTop={1}>
          <Text color="magenta" bold>
            ? {state.question}
          </Text>
        </Box>
      )}
      {state.approval ? (
        <ApprovalPrompt
          request={state.approval}
          verbose={state.verbose}
          onAnswer={(answer) => controller.answerApproval(answer)}
        />
      ) : (
        <Box marginTop={1} flexDirection="column">
          <InputBox
            active={!state.exiting}
            history={history}
            clearSignal={clearSignal}
            placeholder={
              state.question !== undefined
                ? 'Type your answer'
                : state.running
                  ? 'Add guidance for the agent (Esc interrupts)'
                  : 'Ask Anvil to do something, or /help'
            }
            onSubmit={(text) => controller.submit(text)}
            onEof={() => controller.exit()}
          />
        </Box>
      )}
      <StatusBar
        model={controller.model}
        contextTokens={state.contextTokens}
        contextWindow={controller.contextWindow}
        estimated={state.contextEstimated}
        running={state.running}
        step={state.step}
        verbose={state.verbose}
        mode={state.mode}
      />
    </Box>
  );
}
