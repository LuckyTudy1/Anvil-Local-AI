import type { AnyTool } from '@anvil/core';
import { askUserTool } from './ask_user.js';
import { editFileTool } from './edit_file.js';
import { gitTool } from './git.js';
import { globTool } from './glob.js';
import { grepTool } from './grep.js';
import { listDirTool } from './list_dir.js';
import { readFileTool } from './read_file.js';
import { runCommandTool } from './run_command.js';
import {
  detectTestCommand,
  ranNoTests,
  runTestsTool,
  summarizeTestOutput,
  type TestCommand,
} from './run_tests.js';
import { formatTodos, parseTodos, updateTodosTool } from './todos.js';
import { writeFileTool } from './write_file.js';

export {
  askUserTool,
  editFileTool,
  gitTool,
  globTool,
  grepTool,
  listDirTool,
  readFileTool,
  runCommandTool,
  runTestsTool,
  updateTodosTool,
  writeFileTool,
};
export { formatTodos, parseTodos };
export { detectTestCommand, ranNoTests, summarizeTestOutput, type TestCommand };
export {
  findMatch,
  closestRegion,
  reindent,
  similarity,
  type Match,
  type MatchOutcome,
} from './edit/match.js';
export { runShell, type CommandResult } from './run_command.js';
export {
  checkContainerRuntime,
  containerFor,
  containerPath,
  dockerRunArgs,
  prepareContainer,
  type ContainerCheck,
  type ContainerSettings,
  type ContainerTarget,
} from './container.js';
export {
  HttpTransport,
  McpClient,
  McpError,
  StdioTransport,
  MCP_PROTOCOL_VERSION,
  type JsonRpcMessage,
  type McpCallResult,
  type McpToolInfo,
  type McpTransport,
} from './mcp/client.js';
export {
  expandEnv,
  McpManager,
  mcpResultText,
  mcpTool,
  mcpToolName,
  type McpServerStatus,
} from './mcp/manager.js';
export { fileDiff, diffStat } from './util/diff.js';
export { truncateMiddle, findElision } from './util/text.js';
export { walk, ALWAYS_SKIP, type WalkEntry } from './util/walk.js';

/** Every built-in tool, in the order they are presented to models. */
export function builtinTools(): AnyTool[] {
  return [
    listDirTool,
    readFileTool,
    globTool,
    grepTool,
    editFileTool,
    writeFileTool,
    runCommandTool,
    runTestsTool,
    askUserTool,
    updateTodosTool,
    gitTool,
  ];
}
