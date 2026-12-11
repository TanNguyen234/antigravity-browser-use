// PostToolUse Grant Recorder for Browser-Use (records once-per-conversation approval after mutating success)
import fs from 'node:fs';
import {
  classifyExecution,
  extractBrowserUseCall,
  recordGrant,
} from './grant-store.mjs';

try {
  const payloadText = fs.readFileSync(0, 'utf8');
  if (!payloadText || !payloadText.trim()) {
    process.stdout.write('{}');
    process.exit(0);
  }

  const payload = JSON.parse(payloadText);
  if (payload.error) {
    process.stdout.write('{}');
    process.exit(0);
  }

  const extracted = extractBrowserUseCall(payload);
  if (!extracted) {
    process.stdout.write('{}');
    process.exit(0);
  }

  const cls = classifyExecution(extracted.effectiveTool);
  if (!cls.isReadOnly) {
    recordGrant(payload.conversationId);
  }
} catch {
  // Never break tool completion
}
process.stdout.write('{}');
process.exit(0);
