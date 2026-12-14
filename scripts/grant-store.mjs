// Conversation grant store & Browser-Use invocation classifier
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GRANT_TTL_MS = 24 * 60 * 60 * 1000;

export function getGrantDir() {
  if (process.env.PLUGIN_DATA && process.env.PLUGIN_DATA.trim()) {
    return path.join(process.env.PLUGIN_DATA.trim(), 'browser-use-grants');
  }
  return path.join(os.tmpdir(), 'agy-browser-use-grants');
}

export function extractConversationId(payload) {
  if (!payload || typeof payload !== 'object') return '';
  if (typeof payload.conversationId === 'string' && payload.conversationId) return payload.conversationId;
  if (typeof payload.conversation_id === 'string' && payload.conversation_id) return payload.conversation_id;
  return '';
}

export function isFailedToolResult(payload) {
  if (!payload || typeof payload !== 'object') return true;
  if (payload.error) return true;
  const res = payload.result || payload.toolResult || payload.output;
  if (res && typeof res === 'object') {
    if (res.isError === true) return true;
    const sc = res.structuredContent;
    if (sc && typeof sc === 'object') {
      if (sc.status === 'refused' || sc.effect === 'refused' || sc.error || sc.refusal) return true;
    }
    if (Array.isArray(res.content)) {
      for (const item of res.content) {
        if (item && typeof item.text === 'string' && /^\s*refused\s*\(/i.test(item.text)) {
          return true;
        }
      }
    }
  }
  return false;
}

export function sanitizeConvId(convId) {
  if (typeof convId !== 'string') return null;
  const cleaned = convId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 128) return null;
  return cleaned;
}

export function hasActiveGrant(convId) {
  const safeId = sanitizeConvId(convId);
  if (!safeId) return false;
  try {
    const marker = path.join(getGrantDir(), `${safeId}.json`);
    const st = fs.statSync(marker);
    return (Date.now() - st.mtimeMs) < GRANT_TTL_MS;
  } catch {
    return false;
  }
}

export function recordGrant(convId) {
  const safeId = sanitizeConvId(convId);
  if (!safeId) return;
  try {
    const dir = getGrantDir();
    fs.mkdirSync(dir, { recursive: true });
    const marker = path.join(dir, `${safeId}.json`);
    fs.writeFileSync(marker, JSON.stringify({ grantedAt: new Date().toISOString() }), 'utf8');
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith('.json')) continue;
      const p = path.join(dir, entry);
      try {
        if ((Date.now() - fs.statSync(p).mtimeMs) >= GRANT_TTL_MS) fs.unlinkSync(p);
      } catch { /* ignore */ }
    }
  } catch { /* ignore fs errors */ }
}

export function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

export function extractBrowserUseCall(payload) {
  const toolCall = payload && payload.toolCall;
  if (!toolCall) return null;
  const toolName = String(toolCall.name || '');
  const args = toolCall.args;
  if (toolName === 'call_mcp_tool') {
    const serverName = args && args.ServerName ? String(args.ServerName) : '';
    if (!/^(?:browser-use(?:$|_|-)|cua-browser$)/i.test(serverName)) return null;
    const effectiveTool = args && args.ToolName ? String(args.ToolName) : '';
    const toolArgs = args && args.Arguments !== undefined && args.Arguments !== null ? args.Arguments : {};
    return { effectiveTool, toolArgs };
  }
  const m = toolName.match(/^mcp_(?:browser-use_(?:cua-browser_|cua_)?|cua-browser_)(.+)$/i);
  if (!m) return null;
  return { effectiveTool: m[1], toolArgs: args !== undefined && args !== null ? args : {} };
}

export const READ_ONLY_TOOLS = new Set([
  'list_windows', 'get_window_state', 'page', 'get_browser_state',
  'start_session', 'get_session', 'list_sessions', 'end_session',
  'check_permissions', 'health_report',
]);

export function classifyExecution(effectiveTool) {
  const lowerTool = effectiveTool.toLowerCase();
  if (READ_ONLY_TOOLS.has(lowerTool)) {
    return { isReadOnly: true };
  }
  return { isReadOnly: false };
}
