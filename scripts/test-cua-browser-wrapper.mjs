// Automated Test Suite for cua-browser-wrapper.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wrapperPath = path.join(__dirname, 'cua-browser-wrapper.mjs');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cua-browser-wrapper-test-'));
const mockCuaPath = path.join(tmpDir, 'mock-cua.mjs');
const mockOverlayPath = path.join(tmpDir, 'mock-overlay.mjs');
const overlayLogPath = path.join(tmpDir, 'overlay-log.jsonl');

fs.writeFileSync(mockCuaPath, `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  const req = JSON.parse(line);
  if (req.method === 'initialize') {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2025-03-26', serverInfo: { name: 'mock-cua', version: '0.70.2' } } }) + '\\n');
    return;
  }
  if (req.method === 'tools/list') {
    const longDesc = 'Attach the browser tools to a browser. ' + 'Very verbose macOS Spaces paragraph. '.repeat(35);
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: req.id,
      result: {
        tools: [
          { name: 'list_windows', description: 'List open windows.', inputSchema: { type: 'object', properties: {} } },
          { name: 'launch_app', description: 'Launch app.', inputSchema: { type: 'object', properties: {} } },
          { name: 'get_window_state', description: 'Read window state.', inputSchema: { type: 'object', properties: {} } },
          { name: 'page', description: 'Read page text.', inputSchema: { type: 'object', properties: {} } },
          { name: 'get_browser_state', description: 'Read browser state.', inputSchema: { type: 'object', properties: {} } },
          { name: 'browser_prepare', description: longDesc, inputSchema: { type: 'object', properties: { pid: { type: 'integer' } } } },
          { name: 'browser_navigate', description: 'Navigate.', inputSchema: { type: 'object', properties: {} } },
          { name: 'browser_click', description: 'Click browser ref.', inputSchema: { type: 'object', properties: {} } },
          { name: 'end_session', description: 'End session.', inputSchema: { type: 'object', properties: {} } },
          { name: 'click', description: 'Desktop click.', inputSchema: { type: 'object', properties: {} } },
          { name: 'hotkey', description: 'Desktop hotkey.', inputSchema: { type: 'object', properties: {} } },
          { name: 'run_steps', description: 'Desktop batch.', inputSchema: { type: 'object', properties: {} } },
          { name: 'run_script', description: 'Desktop script.', inputSchema: { type: 'object', properties: {} } },
          { name: 'start_recording', description: 'Start video recording.', inputSchema: { type: 'object', properties: {} } },
          { name: 'install_ffmpeg', description: 'Install ffmpeg.', inputSchema: { type: 'object', properties: {} } },
        ],
      },
    }) + '\\n');
    return;
  }
  if (req.method === 'tools/call') {
    const { name, arguments: a } = req.params;
    if (name === 'list_windows') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{
            type: 'text',
            text: JSON.stringify({
              windows: [
                { window_id: 590762, pid: 8100, app_name: 'chrome.exe', title: 'Google Chrome' },
              ],
            }),
          }],
        },
      }) + '\\n');
    } else if (name === 'browser_prepare') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ prepared_pid: 8100, target_id: 't1', status: 'ready' }) }],
        },
      }) + '\\n');
    } else if (name === 'browser_navigate' && a && a.url === 'https://quoted.example') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: JSON.stringify({ window_id: 601234, pid: 9123, target_id: 'tab-fb' }) }],
        },
      }) + '\\n');
    } else if (name === 'browser_navigate' && a && a.url === 'https://error.example') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        error: { code: -32000, message: 'Navigation failed' },
      }) + '\\n');
    } else if (name === 'page') {
      if (a && a.test_mode === '16k') {
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            content: [{ type: 'text', text: 'PAGE16_HEAD_' + 'x'.repeat(16000 - 24) + '_PAGE16_TAIL' }],
          },
        }) + '\\n');
      } else if (a && a.test_mode === '28k') {
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            content: [{ type: 'text', text: 'HEAD_MARKER_START_' + 'm'.repeat(28000 - 40) + '_TAIL_MARKER_TRACEBACK' }],
          },
        }) + '\\n');
      } else {
        process.stdout.write(JSON.stringify({
          jsonrpc: '2.0',
          id: req.id,
          result: {
            content: [{ type: 'text', text: 'Line 1   \\n\\n\\n\\nLine 2   ' }],
          },
        }) + '\\n');
      }
    } else if (name === 'get_session') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'Session s1 active' }],
          structuredContent: {
            session: a.session || 's1',
            table_data: 'Row 0: Sharpe=1.185, MaxDD=6.31%\\n'.repeat(80),
            screenshot_data: 'data:image/png;base64,' + 'A'.repeat(2000),
            image_base64: 'iVBORw0KGgo' + 'B'.repeat(2000),
          },
        },
      }) + '\\n');
    } else if (name === 'get_browser_state' && a && a.target_id && a.tab_id && a.scope_ref === 'p16:0') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'semantic subtree snapshot p17' }],
          structuredContent: {
            mode: 'snapshot',
            refs: [{
              actions: ['pointer'],
              frame: 'oopif',
              name: '=== PURGED WALK-FORWARD OOS RESULTS ===\\n' + 'Row_Data_Item '.repeat(60) + 'FINAL_OOS_SHARPE=1.185',
              ref: 'p17:0',
              role: 'statictext',
              visibility: 'in_viewport',
            }],
            snapshot: { id: 'p17', scope: 'subtree', complete: true, selected_nodes: 1, total_nodes: 1 },
            tab_id: a.tab_id,
            target_id: a.target_id,
            page: { title: 'notebook7f1e | Kaggle', url: 'https://www.kaggle.com/code/foxy0505/notebook7f1e/edit?kernelSessionId=998877665544332211&extraPaddingParam=ensureExceedsReserveFooterBudget' },
          },
        },
      }) + '\\n');
    } else if (name === 'get_browser_state' && a && a.target_id && a.tab_id === 'tab-kaggle') {
      const kaggleRefs = [];
      for (let k = 0; k < 250; k++) {
        kaggleRefs.push({
          actions: ['click', 'pointer'],
          frame: 'main',
          name: 'Kaggle Control Button Number ' + k + ' With Extra Label Padding Text',
          ref: 'p8:' + k,
          role: 'button',
          visibility: 'in_viewport',
        });
      }
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'semantic snapshot p8' }],
          structuredContent: {
            mode: 'snapshot',
            refs: kaggleRefs,
            snapshot: { id: 'p8', complete: false, total: 250 },
            continuation: 'cont-kaggle-1',
            tab_id: a.tab_id,
            target_id: a.target_id,
            page: { title: 'notebook7f1e | Kaggle', url: 'https://www.kaggle.com/code/foxy0505/notebook7f1e/edit?kernelSessionId=998877665544332211&extraPaddingParam=ensureExceedsReserveFooterBudget' },
          },
        },
      }) + '\\n');
    } else if (name === 'get_browser_state' && a && a.target_id && a.tab_id === 'tab-kaggle-oopif') {
      const oopifRefs = [];
      for (let k = 0; k < 220; k++) {
        oopifRefs.push({
          actions: ['type', 'pointer'],
          frame: 'oopif',
          name: k % 3 === 0 ? 'import' : (k % 3 === 1 ? '(' : 'for'),
          ref: 'p9:' + k,
          role: 'statictext',
          visibility: 'in_viewport',
        });
      }
      for (let k = 0; k < 180; k++) {
        oopifRefs.push({
          actions: ['pointer'],
          frame: 'oopif',
          name: 'Background oopif comment line ' + k + ' with lots of extra padding words so it fills budget',
          ref: 'p9:' + (220 + k),
          role: 'statictext',
          visibility: 'near_viewport',
        });
      }
      oopifRefs.push(
        { actions: ['click', 'pointer'], frame: 'main', name: 'Run All', ref: 'p9:400', role: 'button', visibility: 'in_viewport' },
        { actions: ['click', 'pointer'], frame: 'main', name: 'Run All', ref: 'p9:401', role: 'statictext', visibility: 'in_viewport' },
        { actions: ['click', 'pointer'], frame: 'main', name: 'Import', ref: 'p9:402', role: 'button', visibility: 'in_viewport' },
        { actions: ['click', 'upload', 'pointer'], frame: 'main', name: 'Chọn tệp', ref: 'p9:500', role: 'button', visibility: 'near_viewport' },
        { actions: ['pointer'], frame: 'main', name: 'Cell 5 finished', ref: 'p9:501', role: 'statictext', visibility: 'in_viewport' },
      );
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'semantic snapshot p9' }],
          structuredContent: {
            mode: 'snapshot',
            refs: oopifRefs,
            snapshot: { id: 'p9', complete: true, total: oopifRefs.length },
            tab_id: a.tab_id,
            target_id: a.target_id,
            page: { title: 'Kaggle Editor | Import', url: 'https://www.kaggle.com/code/edit' },
          },
        },
      }) + '\\n');
    } else if (name === 'get_browser_state' && a && a.target_id && a.tab_id === 'tab-alert') {
      const mixedRefs = [];
      for (let k = 0; k < 210; k++) {
        mixedRefs.push({ actions: ['click'], frame: 'main', name: 'Nav Item ' + k + ' Padding Words', ref: 'p10:' + k, role: 'link', visibility: 'in_viewport' });
      }
      const mixedContent = [
        { actions: [], frame: 'main', name: 'Status Ready', ref: 'p10:c1', role: 'status', visibility: 'in_viewport' },
        { actions: [], frame: 'main', name: 'Import', ref: 'p10:c2', role: 'statictext', visibility: 'in_viewport' },
      ];
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'semantic snapshot p10' }],
          structuredContent: {
            mode: 'snapshot',
            refs: mixedRefs,
            content_refs: mixedContent,
            snapshot: { id: 'p10', complete: true },
            tab_id: a.tab_id,
            target_id: a.target_id,
            page: { title: 'Alert Page', url: 'https://example.test/alert' },
          },
        },
      }) + '\\n');
    } else if (name === 'get_browser_state' && a && a.target_id && a.tab_id) {
      const contentRefs = [];
      for (let i = 0; i < 120; i++) {
        contentRefs.push({
          actions: [],
          frame: 'main',
          name: null,
          ref: 'p1:' + (65 + i),
          role: 'generic',
          states: {},
          value: null,
          visibility: 'in_viewport',
        });
      }
      const actionRefs = [
        { actions: ['click', 'pointer'], frame: 'main', name: 'Avatar for matheuz2008', ref: 'p1:135', role: 'button', states: { focusable: true }, value: null, visibility: 'near_viewport' },
        { actions: ['click'], frame: 'main', name: 'Follow', ref: 'p1:136', role: 'button', states: {}, value: null, visibility: 'in_viewport' },
        { actions: ['click'], frame: 'main', name: 'href=https://cdn.example/app.css', ref: 'p1:137', role: 'link', states: {}, value: null, visibility: 'in_viewport' },
      ];
      for (let j = 0; j < 140; j++) {
        actionRefs.push({
          actions: ['click'],
          frame: 'main',
          name: null,
          ref: 'p1:' + (300 + j),
          role: 'generic',
          states: {},
          value: null,
          visibility: 'offscreen',
        });
      }
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'semantic snapshot p1 received_fmt=' + String(a.snapshot_format || 'NONE') }],
          structuredContent: {
            content_refs: contentRefs,
            mode: 'snapshot',
            outline: [{ ref: 'p1:0', role: 'main', name: 'TikTok Video' }],
            refs: actionRefs,
            snapshot: { id: 'p1', complete: false, total: 263 },
            continuation: 'cont-xyz-999',
            tab_id: a.tab_id,
            target_id: a.target_id,
            title: 'TikTok Video Page',
            url: 'https://www.tiktok.com/@demo/video/1',
          },
        },
      }) + '\\n');
    } else if (name === 'get_browser_state') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'Bound target_id=tgt-1' }],
          structuredContent: {
            window_id: a.window_id || 590762,
            pid: a.pid || 8100,
            target_id: 'tgt-1',
            tabs: [
              { tab_id: 'tab-fb', url: 'https://www.facebook.com', title: 'Facebook', active: true },
              { tab_id: 'tab-yt', url: 'https://www.youtube.com', title: 'YouTube', active: false },
            ],
          },
        },
      }) + '\\n');
    } else if (name === 'browser_click' && a && a.ref === 'p_soft_refusal') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          isError: true,
          content: [{ type: 'text', text: 'refused (browser_input_trust_unavailable): covered' }],
          structuredContent: { effect: 'refused', error: { code: 'browser_input_trust_unavailable' } },
        },
      }) + '\\n');
    } else {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: 'ok' }] } }) + '\\n');
    }
  }
});
`, 'utf8');

fs.writeFileSync(mockOverlayPath, `
import fs from 'node:fs';
import readline from 'node:readline';
const logPath = process.env.TEST_OVERLAY_LOG;
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  fs.appendFileSync(logPath, line.trim() + '\\n', 'utf8');
  const msg = JSON.parse(line);
  if (msg.cmd === 'quit') process.exit(0);
});
`, 'utf8');

const child = spawn(process.execPath, [wrapperPath, 'mcp', '--grant', 'existing-profile'], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: {
    ...process.env,
    AGY_CUA_BIN: mockCuaPath,
    AGY_OVERLAY_BIN: mockOverlayPath,
    AGY_BORDER_ENABLED: 'true',
    AGY_BORDER_COLOR: '#06B6D4',
    AGY_BORDER_LABEL: 'Antigravity · Chrome',
    AGY_BORDER_IDLE_MS: '3500',
    AGY_COMPACT_TOOLS: 'true',
    TEST_OVERLAY_LOG: overlayLogPath,
  },
});

const responses = [];
let buf = '';
child.stdout.on('data', (d) => {
  buf += d.toString('utf8');
  let idx;
  while ((idx = buf.indexOf('\n')) !== -1) {
    const l = buf.slice(0, idx).trim();
    buf = buf.slice(idx + 1);
    if (l) responses.push(JSON.parse(l));
  }
});

function sendRpc(obj) {
  child.stdin.write(JSON.stringify(obj) + '\n');
}

async function waitForCount(n) {
  const deadline = Date.now() + 4000;
  while (responses.length < n && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 25));
  }
  assert.ok(responses.length >= n, `Expected ${n} responses, got ${responses.length}`);
}

sendRpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
await waitForCount(1);
assert.equal(responses[0].result.serverInfo.name, 'mock-cua');
console.log('[PASS] 01_initialize_passthrough');

sendRpc({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
await waitForCount(2);
const listedTools = responses[1].result.tools;
const listedNames = listedTools.map((t) => t.name);
for (const expected of ['list_windows', 'page', 'get_browser_state', 'browser_prepare', 'browser_navigate', 'browser_click']) {
  assert.ok(listedNames.includes(expected), `Core browser tool ${expected} must remain in tools/list`);
}
for (const hidden of ['click', 'hotkey', 'run_steps', 'run_script', 'start_recording', 'install_ffmpeg']) {
  assert.ok(!listedNames.includes(hidden), `Desktop/bloat tool ${hidden} must be hidden from browser tools/list`);
}
const bpTool = listedTools.find((t) => t.name === 'browser_prepare');
assert.ok(bpTool.description.length <= 420, `Expected trimmed description <= 420 chars, got ${bpTool.description.length}`);
console.log('[PASS] 02_browser_tools_list_allowlist_and_description_trim');

sendRpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'browser_navigate', arguments: { url: 'https://cold.example' } } });
await waitForCount(3);
console.log('[PASS] 03_cold_browser_navigate_emits_chrome_process_fallback');

sendRpc({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_windows', arguments: {} } });
await waitForCount(4);
console.log('[PASS] 04_list_windows_indexes_pids_silently');

sendRpc({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'browser_prepare', arguments: { mode: 'existing_profile' } } });
await waitForCount(5);
console.log('[PASS] 05_browser_prepare_prepared_pid_resolves_chrome_hwnd');

sendRpc({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'browser_navigate', arguments: { url: 'https://quoted.example' } } });
await waitForCount(6);
sendRpc({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'browser_click', arguments: { target_id: 'tab-fb', tab_id: 'tab-1', ref: 'p1:1' } } });
await waitForCount(7);
console.log('[PASS] 06_quoted_json_extracts_hwnd_and_caches_target_id');

sendRpc({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'get_browser_state', arguments: { pid: 8100, window_id: 590762 } } });
await waitForCount(8);
const browserTexts = (responses[7].result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
assert.ok(browserTexts.includes('[structuredContent]') && browserTexts.includes('tab-fb'), 'Missing mirrored structuredContent tab-fb');
console.log('[PASS] 07_mirrors_structured_content_for_browser_bind');

sendRpc({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'get_browser_state', arguments: { target_id: 'tgt-1', tab_id: 'tab-yt' } } });
await waitForCount(9);
const snapTexts = (responses[8].result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
assert.ok(snapTexts.includes('received_fmt=semantic_v2'), `Expected auto-injected semantic_v2, got: ${snapTexts.slice(0, 140)}`);
assert.ok(snapTexts.includes('cont-xyz-999'), 'Expected continuation token preserved');
assert.ok(snapTexts.includes('Avatar for matheuz2008'), 'Expected real named ref preserved');
assert.ok(!snapTexts.includes('p1:65'), 'Expected empty nameless generic node pruned');
assert.ok(!snapTexts.includes('p1:137'), 'Expected preload CSS link p1:137 pruned');
assert.ok(snapTexts.length < 4000, `Expected compacted snapshot < 4000 chars, got ${snapTexts.length}`);
console.log(`[PASS] 08_auto_semantic_v2_and_compactor (len=${snapTexts.length})`);

sendRpc({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'page', arguments: { action: 'get_text', pid: 8100, window_id: 590762 } } });
await waitForCount(10);
assert.equal(responses[9].result.content[0].text, 'Line 1\n\nLine 2');
console.log('[PASS] 09_page_whitespace_compaction');

sendRpc({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'browser_click', arguments: { target_id: 'tgt-1', tab_id: 'tab-yt', ref: 'p1:135' } } });
await waitForCount(11);
console.log('[PASS] 10_browser_click_forwards_tab_expected_title');

sendRpc({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'browser_navigate', arguments: { target_id: 'tgt-1', tab_id: 'tab-yt', url: 'https://error.example' } } });
await waitForCount(12);
assert.ok(responses[11].error, 'Expected error response passthrough');
console.log('[PASS] 11_tool_error_passthrough_and_hides_overlay');

// Test 14: sc.page preserved under tight budget & tabIdToTitle updated from sc.page.title
sendRpc({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'get_browser_state', arguments: { target_id: 'tgt-1', tab_id: 'tab-kaggle' } } });
await waitForCount(13);
const kaggleSnapJson = (responses[12].result.content || []).find((c) => c.type === 'text' && c.text.startsWith('[structuredContent]\n')).text.slice('[structuredContent]\n'.length);
const kaggleSc = JSON.parse(kaggleSnapJson);
assert.ok(kaggleSc.page && kaggleSc.page.title === 'notebook7f1e | Kaggle' && kaggleSc.page.url.includes('kaggle.com/code/foxy0505'), 'Expected sc.page title/url preserved even when refs fill budget');
sendRpc({ jsonrpc: '2.0', id: 14, method: 'tools/call', params: { name: 'browser_click', arguments: { target_id: 'tgt-1', tab_id: 'tab-kaggle', ref: 'p8:0' } } });
await waitForCount(14);
console.log('[PASS] 14_sc_page_priority_and_tab_title_sync');

// Test 15: scope_ref subtree zoom expands name limit beyond 120 chars
sendRpc({ jsonrpc: '2.0', id: 15, method: 'tools/call', params: { name: 'get_browser_state', arguments: { target_id: 'tgt-1', tab_id: 'tab-kaggle', scope_ref: 'p16:0' } } });
await waitForCount(15);
const zoomTexts = (responses[14].result.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
assert.ok(zoomTexts.includes('FINAL_OOS_SHARPE=1.185'), 'Expected scope_ref zoom to preserve long stdout > 120 chars');
console.log('[PASS] 15_scope_ref_subtree_preserves_long_text');

// Test 16: sanitizeStructuredContent keeps long plain-text *data* fields while omitting real base64
sendRpc({ jsonrpc: '2.0', id: 16, method: 'tools/call', params: { name: 'get_session', arguments: { session: 's1' } } });
await waitForCount(16);
const sessionScText = (responses[15].result.content || []).find((c) => c.type === 'text' && c.text.startsWith('[structuredContent]\n')).text.slice('[structuredContent]\n'.length);
const sessionSc = JSON.parse(sessionScText);
assert.ok(typeof sessionSc.table_data === 'string' && sessionSc.table_data.includes('Sharpe=1.185'), 'Expected plain-text table_data preserved');
assert.equal(sessionSc.screenshot_data, '[omitted base64]');
assert.equal(sessionSc.image_base64, '[omitted base64]');
console.log('[PASS] 16_sanitize_base64_only_not_plain_data_fields');

// Test 17: page(get_text) honors AGY_PAGE_MAX_CHARS=24000 and truncates middle (head + tail)
sendRpc({ jsonrpc: '2.0', id: 17, method: 'tools/call', params: { name: 'page', arguments: { action: 'get_text', pid: 8100, window_id: 590762, test_mode: '16k' } } });
await waitForCount(17);
const page16Text = responses[16].result.content[0].text;
assert.ok(page16Text.includes('PAGE16_TAIL') && !page16Text.includes('[truncated'), 'Expected 16k page output not to truncate at 12k');
sendRpc({ jsonrpc: '2.0', id: 18, method: 'tools/call', params: { name: 'page', arguments: { action: 'get_text', pid: 8100, window_id: 590762, test_mode: '28k' } } });
await waitForCount(18);
const page28Text = responses[17].result.content[0].text;
assert.ok(page28Text.includes('HEAD_MARKER_START_') && page28Text.includes('_TAIL_MARKER_TRACEBACK'), 'Expected 28k page output to preserve head + tail');
console.log('[PASS] 17_page_get_text_24k_and_head_tail_truncation');

// Test 18: OOPIF editor token pruning, duplicate child statictext dedupe, upload+main priority, refs_fmt includes |frame
sendRpc({ jsonrpc: '2.0', id: 19, method: 'tools/call', params: { name: 'get_browser_state', arguments: { target_id: 'tgt-1', tab_id: 'tab-kaggle-oopif' } } });
await waitForCount(19);
const oopifScJson = (responses[18].result.content || []).find((c) => c.type === 'text' && c.text.startsWith('[structuredContent]\n')).text.slice('[structuredContent]\n'.length);
const oopifSc = JSON.parse(oopifScJson);
assert.equal(oopifSc.refs_fmt, 'ref|role|name|actions|vis|val|frame');
assert.ok(oopifSc.refs_pruned_noise >= 221, `Expected >=221 pruned refs (220 editor tokens + 1 dup statictext), got ${oopifSc.refs_pruned_noise}`);
assert.ok(oopifSc.refs.some((r) => r.startsWith('p9:400|button|Run All|')), 'Expected parent button|Run All kept');
assert.ok(!oopifSc.refs.some((r) => r.startsWith('p9:401|statictext|Run All|')), 'Expected duplicate child statictext|Run All pruned');
assert.ok(oopifSc.refs.some((r) => r.startsWith('p9:501|statictext|Cell 5 finished|')), 'Expected standalone statictext kept');
const uploadIdx = oopifSc.refs.findIndex((r) => r.startsWith('p9:500|button|Chọn tệp|'));
const importIdx = oopifSc.refs.findIndex((r) => r.startsWith('p9:402|button|Import|'));
const firstOopifIdx = oopifSc.refs.findIndex((r) => r.includes('|f:oopif'));
assert.ok(uploadIdx === 0, `Expected upload control prioritized first, got index ${uploadIdx}`);
assert.ok(importIdx > 0 && (firstOopifIdx === -1 || importIdx < firstOopifIdx), 'Expected main interactive Import button before background f:oopif text');
console.log('[PASS] 18_oopif_editor_pruning_dedupe_and_interactive_priority');

sendRpc({ jsonrpc: '2.0', id: 20, method: 'tools/call', params: { name: 'browser_click', arguments: { target_id: 'tgt-1', tab_id: 'tab-kaggle', ref: 'p_soft_refusal' } } });
await waitForCount(20);
console.log('[PASS] 19_soft_refusal_keeps_border_alive');

sendRpc({ jsonrpc: '2.0', id: 21, method: 'tools/call', params: { name: 'browser_navigate', arguments: { target_id: 'tgt-1', tab_id: 'tab-kaggle', url: 'https://quoted.example' } } });
await waitForCount(21);
console.log('[PASS] 20_navigate_clears_stale_title_and_sets_grace');

sendRpc({ jsonrpc: '2.0', id: 22, method: 'tools/call', params: { name: 'get_browser_state', arguments: { target_id: 'tgt-1', tab_id: 'tab-alert' } } });
await waitForCount(22);
const alertScJson = (responses[21].result.content || []).find((c) => c.type === 'text' && c.text.startsWith('[structuredContent]\n')).text.slice('[structuredContent]\n'.length);
const alertSc = JSON.parse(alertScJson);
assert.ok(alertSc.content_refs && alertSc.content_refs.some((r) => r.includes('p10:c1|status|Status Ready')), 'Expected status role preserved in content_refs');
console.log('[PASS] 21_high_signal_content_roles_preserved');

sendRpc({ jsonrpc: '2.0', id: 23, method: 'tools/call', params: { name: 'end_session', arguments: {} } });
await waitForCount(23);
console.log('[PASS] 12_end_session_emits_hide');

child.stdin.end();
const exitCode = await new Promise((resolve) => child.on('exit', resolve));
assert.equal(exitCode, 0, `Expected wrapper exit 0, got ${exitCode}`);

const overlayEvents = fs.readFileSync(overlayLogPath, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.hwnd === 0 && e.processName === 'chrome' && e.label === 'Antigravity · Chrome'), 'Missing cold Chrome fallback show event');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.hwnd === 590762 && e.label === 'Antigravity · Chrome'), 'Missing Chrome show event for 590762');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.hwnd === 601234 && e.label === 'Antigravity · Chrome'), 'Missing quoted-JSON show event for 601234');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.isBrowser === true && e.expectedTitle === 'YouTube'), 'Missing tab-scoped expectedTitle=YouTube overlay event');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.isBrowser === true && e.expectedTitle === 'notebook7f1e | Kaggle'), 'Missing tab-scoped expectedTitle=notebook7f1e | Kaggle overlay event from sc.page.title');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.clearExpectedTitle === true && e.expectedTitle === ''), 'Expected browser_navigate to emit clearExpectedTitle=true with empty expectedTitle');
assert.ok(overlayEvents.some((e) => e.cmd === 'show' && e.titleGraceMs === 3000), 'Expected click/navigate to emit titleGraceMs=3000');
const hideCount = overlayEvents.filter((e) => e.cmd === 'hide').length;
assert.ok(hideCount === 2, `Expected exactly 2 hide events (hard error + end_session, NOT soft refusal), got ${hideCount}`);
assert.ok(overlayEvents.some((e) => e.cmd === 'quit'), 'Missing quit event on EOF');
console.log('[PASS] 13_overlay_tab_title_and_error_hide_verified');

fs.rmSync(tmpDir, { recursive: true, force: true });
console.log('SUMMARY: passed=21 failed=0');
