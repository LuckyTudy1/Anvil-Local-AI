import type { Config } from '../config/schema.js';
import type { ActionPreview, AnyTool, ToolAction } from '../tool.js';
import { classifyShellCommand } from './shell.js';
import type { PermissionLevel } from '../config/schema.js';

/**
 * Decides whether a prepared tool action may run (DESIGN.md §9).
 *
 * Defaults by tool kind: read and meta are allowed; write, network and
 * anything unknown ask; exec goes through the shell classifier. Config can
 * set any tool to allow/ask/deny, but the shell classifier's hard denials
 * cannot be overridden. "Always" answers in an approval prompt last for the
 * session only.
 */

export interface Decision {
  level: PermissionLevel;
  reason: string;
}

export type ApprovalAnswer =
  | { kind: 'yes' }
  /** Yes, and do not ask again this session for the same permission key. */
  | { kind: 'always' }
  /** No; the optional feedback is passed to the model as the reason. */
  | { kind: 'no'; feedback?: string };

export interface ApprovalRequest {
  toolName: string;
  preview: ActionPreview;
  reason: string;
  permissionKey: string;
}

export type Approver = (request: ApprovalRequest) => Promise<ApprovalAnswer>;

/** Session-wide operating mode. Plan mode is read-only (M3). */
export type AgentMode = 'act' | 'plan';

export class PermissionPolicy {
  private readonly sessionAllows = new Set<string>();
  mode: AgentMode = 'act';

  constructor(private readonly config: Config['permissions']) {}

  permissionKey(tool: AnyTool, action: ToolAction): string {
    return action.permissionKey ?? tool.name;
  }

  decide(tool: AnyTool, action: ToolAction): Decision {
    const key = this.permissionKey(tool, action);
    const configured = this.config.tools[tool.name];

    if (this.mode === 'plan' && tool.kind !== 'read' && tool.kind !== 'meta') {
      return {
        level: 'deny',
        reason: 'plan mode is read-only; present the plan instead of making changes',
      };
    }
    if (configured === 'deny')
      return { level: 'deny', reason: `${tool.name} is disabled in your config` };

    if (tool.kind === 'exec' && action.preview.command !== undefined) {
      const shell = classifyShellCommand(action.preview.command, this.config.shell);
      if (shell.verdict === 'deny') return { level: 'deny', reason: shell.reason };
      if (shell.verdict === 'allow') return { level: 'allow', reason: shell.reason };
      if (configured === 'allow' || this.sessionAllows.has(key)) {
        return { level: 'allow', reason: 'allowed by you' };
      }
      return { level: 'ask', reason: shell.reason };
    }

    if (configured === 'allow' || this.sessionAllows.has(key)) {
      return { level: 'allow', reason: 'allowed by you' };
    }
    if (configured === 'ask')
      return { level: 'ask', reason: action.preview.reason ?? 'needs approval' };
    switch (tool.kind) {
      case 'read':
      case 'meta':
        return { level: 'allow', reason: 'read-only' };
      case 'write':
        return { level: 'ask', reason: action.preview.reason ?? 'changes files' };
      case 'network':
        return { level: 'ask', reason: 'uses the network' };
      case 'exec':
        return { level: 'ask', reason: 'runs a program' };
    }
  }

  /** Remember an "always" answer for the rest of the session. */
  allowForSession(key: string): void {
    this.sessionAllows.add(key);
  }
}
