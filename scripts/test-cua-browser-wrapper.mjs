// Automated Test Suite for cua-browser-wrapper.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const wrapperPath = path.join(__dirname, 'cua-browser-wrapper.mjs');

import http from 'node:http';
import crypto from 'node:crypto';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cua-browser-wrapper-test-'));
const mockCuaPath = path.join(tmpDir, 'mock-cua.mjs');
const mockOverlayPath = path.join(tmpDir, 'mock-overlay.mjs');
const overlayLogPath = path.join(tmpDir, 'overlay-log.jsonl');
const mockUploadFile = path.join(tmpDir, 'test-avatar.png');
fs.writeFileSync(mockUploadFile, Buffer.from('fake-png-bytes'));
const mockPortFile = path.join(tmpDir, 'DevToolsActivePort');
const cdpCalls = [];

const mockBrowserPortFile = path.join(tmpDir, 'DevToolsActivePort-browser-ws');
const cdpBrowserCalls = [];

const cdpBrowserServer = http.createServer((req, res) => {
  // Chrome 136+ chrome://inspect/#remote-debugging returns 404 on /json/list
  res.writeHead(404); res.end();
});
cdpBrowserServer.on('upgrade', (req, socket) => {
  socket.on('error', () => {});
  const key = req.headers['sec-websocket-key'];
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const sendJson = (obj) => {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    const hdr = payload.length < 126
      ? Buffer.from([0x81, payload.length])
      : Buffer.from([0x81, 126, (payload.length >> 8) & 255, payload.length & 255]);
    socket.write(Buffer.concat([hdr, payload]));
  };
  let bufWs = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    bufWs = Buffer.concat([bufWs, chunk]);
    while (bufWs.length >= 2) {
      const opcode = bufWs[0] & 0x0f;
      if (opcode === 0x08) { socket.end(); return; }
      const masked = (bufWs[1] & 0x80) !== 0;
      let len = bufWs[1] & 0x7f;
      let offset = 2;
      if (len === 126) { if (bufWs.length < 4) return; len = bufWs.readUInt16BE(2); offset = 4; }
      const maskLen = masked ? 4 : 0;
      if (bufWs.length < offset + maskLen + len) return;
      const mask = masked ? bufWs.subarray(offset, offset + 4) : null;
      const data = Buffer.from(bufWs.subarray(offset + maskLen, offset + maskLen + len));
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      bufWs = bufWs.subarray(offset + maskLen + len);
      const msg = JSON.parse(data.toString('utf8'));
      cdpBrowserCalls.push(msg);
      if (msg.method === 'Target.getTargets') {
        sendJson({
          id: msg.id,
          result: {
            targetInfos: [
              { targetId: 'page-gh', type: 'page', url: 'https://github.com/settings/profile', title: 'Your profile' },
              { targetId: 'page-fb', type: 'page', url: 'https://www.facebook.com', title: 'Facebook' },
            ],
          },
        });
      } else if (msg.method === 'Target.attachToTarget') {
        sendJson({ id: msg.id, result: { sessionId: 'sess-gh-1' } });
      } else if (msg.method === 'Runtime.evaluate') {
        sendJson({
          id: msg.id,
          sessionId: msg.sessionId,
          result: {
            result: {
              value: JSON.stringify([
                { idx: 0, id: 'avatar_upload', accept: '.png,.jpg,.jpeg', inDialog: true, formCount: 1 },
              ]),
            },
          },
        });
      } else if (msg.method === 'DOM.getDocument') {
        sendJson({ id: msg.id, sessionId: msg.sessionId, result: { root: { nodeId: 1 } } });
      } else if (msg.method === 'DOM.querySelectorAll') {
        sendJson({ id: msg.id, sessionId: msg.sessionId, result: { nodeIds: [303] } });
      } else if (msg.method === 'DOM.setFileInputFiles') {
        sendJson({ id: msg.id, sessionId: msg.sessionId, result: {} });
      } else {
        sendJson({ id: msg.id, result: {} });
      }
    }
  });
});
await new Promise((r) => cdpBrowserServer.listen(0, '127.0.0.1', r));
fs.writeFileSync(mockBrowserPortFile, `${cdpBrowserServer.address().port}\n/devtools/browser/test-136\n`, 'utf8');

// Tiny loopback mock CDP HTTP + RFC6455 WebSocket server (zero npm deps)
const cdpServer = http.createServer((req, res) => {
  if (req.url === '/json/list') {
    const port = cdpServer.address().port;
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify([
      { id: 't-gh', type: 'page', url: 'https://github.com/settings/profile', title: 'Your profile', webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/t-gh` },
      { id: 't-fb', type: 'page', url: 'https://www.facebook.com', title: 'Facebook', webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/t-fb` },
    ]));
    return;
  }
  res.writeHead(404); res.end();
});
cdpServer.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  const sendJson = (obj) => {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8');
    const hdr = payload.length < 126
      ? Buffer.from([0x81, payload.length])
      : Buffer.from([0x81, 126, (payload.length >> 8) & 255, payload.length & 255]);
    socket.write(Buffer.concat([hdr, payload]));
  };
  let bufWs = Buffer.alloc(0);
  socket.on('data', (chunk) => {
    bufWs = Buffer.concat([bufWs, chunk]);
    while (bufWs.length >= 2) {
      const opcode = bufWs[0] & 0x0f;
      if (opcode === 0x08) { socket.end(); return; }
      const masked = (bufWs[1] & 0x80) !== 0;
      let len = bufWs[1] & 0x7f;
      let offset = 2;
      if (len === 126) { if (bufWs.length < 4) return; len = bufWs.readUInt16BE(2); offset = 4; }
      const maskLen = masked ? 4 : 0;
      if (bufWs.length < offset + maskLen + len) return;
      const mask = masked ? bufWs.subarray(offset, offset + 4) : null;
      const data = Buffer.from(bufWs.subarray(offset + maskLen, offset + maskLen + len));
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      bufWs = bufWs.subarray(offset + maskLen + len);
      const msg = JSON.parse(data.toString('utf8'));
      cdpCalls.push(msg);
      if (msg.method === 'Runtime.evaluate') {
        sendJson({
          id: msg.id,
          result: {
            result: {
              value: JSON.stringify([
                { idx: 0, id: 'other_file', accept: '.pdf', inDialog: false, formCount: 1 },
                { idx: 1, id: 'avatar_upload', accept: '.png,.jpg,.jpeg', inDialog: true, formCount: 1 },
              ]),
            },
          },
        });
      } else if (msg.method === 'DOM.getDocument') {
        sendJson({ id: msg.id, result: { root: { nodeId: 1 } } });
      } else if (msg.method === 'DOM.querySelectorAll') {
        sendJson({ id: msg.id, result: { nodeIds: [101, 202] } });
      } else if (msg.method === 'DOM.setFileInputFiles') {
        sendJson({ id: msg.id, result: {} });
      } else {
        sendJson({ id: msg.id, result: {} });
      }
    }
  });
});
await new Promise((r) => cdpServer.listen(0, '127.0.0.1', r));
fs.writeFileSync(mockPortFile, `${cdpServer.address().port}\n/devtools/browser/test\n`, 'utf8');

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
    } else if (name === 'get_browser_state' && a && a.target_id && a.tab_id === 'tab-query-opts') {
      const optRefs = [
        { actions: ['click', 'pointer'], frame: 'main', name: 'Add a link', ref: 'p11:0', role: 'menuitem', visibility: 'in_viewport' },
        { actions: ['type', 'pointer'], frame: 'main', name: 'Headline', ref: 'p11:1', role: 'textbox', visibility: 'in_viewport', value: 'AI Engineer (Intern/Fresher) | Hybrid RAG, Multi-Agent & Edge Computer Vision (OCR/ONNX) | PyTorch · LangGraph · FastAPI · Qdrant · MCP Tooling' },
        { actions: ['click', 'pointer'], frame: 'main', name: 'Save', ref: 'p11:2', role: 'button', visibility: 'in_viewport' },
      ];
      for (let i = 0; i < 30; i++) {
        optRefs.push({ actions: ['click'], frame: 'main', name: 'Language Option ' + i, ref: 'p11:opt' + i, role: 'option', visibility: 'in_viewport' });
      }
      optRefs.push({ actions: ['click'], frame: 'main', name: 'Link Option Match', ref: 'p11:opt_match', role: 'option', visibility: 'in_viewport' });
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'semantic snapshot p11' }],
          structuredContent: {
            mode: 'snapshot',
            refs: optRefs,
            snapshot: { id: 'p11', complete: true, scope: 'query' },
            tab_id: a.tab_id,
            target_id: a.target_id,
            page: { title: 'LinkedIn Test', url: 'https://www.linkedin.com/in/test/' },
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
    } else if (name === 'get_browser_state' && a && a.pid === 8100 && a.window_id === 590762 && a.mode_test === 'approved') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'bound target tgt-approved' }],
          structuredContent: {
            mode: 'bind',
            target_id: 'tgt-approved',
            binding_quality: 'exact',
            mutation_allowed: true,
            endpoint_access_class: 'existing_profile_approved',
            tabs: [
              { tab_id: 'tab-fb', url: 'https://www.facebook.com', title: 'Facebook', active: true },
              { tab_id: 'tab-gh', url: 'https://github.com/settings/profile', title: 'Your profile', active: false },
            ],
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
          content: [{ type: 'text', text: 'refused (browser_input_trust_unavailable): the ref trusted input point does not hit the ref element (another element covers it), so a trusted event would land elsewhere; nothing was sent.\\nNext: Trusted browser input is not available right now. Read the page again with get_browser_state and retry once, or act through the accessibility tree. Foreground delivery only if the user allows the window to come forward.' }],
          structuredContent: { effect: 'refused', error: { code: 'browser_input_trust_unavailable' }, hint: 'long boilerplate' },
        },
      }) + '\\n');
    } else if (name === 'browser_set_input_files' && a && a.ref === 'p_hidden_upload') {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: req.id,
        result: {
          content: [{ type: 'text', text: 'refused (browser_action_unavailable): the semantic ref is not a file-upload control' }],
          structuredContent: { status: 'refused', refusal: { code: 'browser_action_unavailable', message: 'the semantic ref is not a file-upload control' } },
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
    AGY_CDP_PORT_FILE: mockPortFile,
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

sendRpc({ jsonrpc: '2.0', id: 23, method: 'tools/call', params: { name: 'get_browser_state', arguments: { target_id: 'tgt-1', tab_id: 'tab-query-opts', query: 'Add a link|Headline|Save' } } });
await waitForCount(23);
const qScJson = (responses[22].result.content || []).find((c) => c.type === 'text' && c.text.startsWith('[structuredContent]\n')).text.slice('[structuredContent]\n'.length);
const qSc = JSON.parse(qScJson);
assert.ok(!qSc.refs.some((r) => r.includes('Language Option 0')), 'Expected unrelated <option> nodes pruned during query mode');
assert.ok(qSc.refs.some((r) => r.includes('Link Option Match')), 'Expected matching <option> node preserved during query mode');
assert.ok(qSc.refs.some((r) => r.includes('MCP Tooling')), 'Expected textbox value NOT truncated at 80 chars during query mode');
console.log('[PASS] 22_query_prunes_unrelated_options_and_expands_textbox_valMax');

const softRefusalText = (responses[19].result.content || []).map((c) => c.text).join('\n');
assert.ok(softRefusalText.includes('dom_event') && softRefusalText.length < 280, `Expected compact dom_event hint <280 chars, got ${softRefusalText.length}: ${softRefusalText}`);
console.log('[PASS] 23_compact_trust_unavailable_hint');

// Bind with approved existing_profile grant (tab-fb active, tab-gh inactive)
sendRpc({ jsonrpc: '2.0', id: 24, method: 'tools/call', params: { name: 'get_browser_state', arguments: { pid: 8100, window_id: 590762, mode_test: 'approved' } } });
await waitForCount(24);
// Acting on inactive tab-gh then calling page(get_text) must warn about wrong-tab read!
sendRpc({ jsonrpc: '2.0', id: 25, method: 'tools/call', params: { name: 'browser_click', arguments: { target_id: 'tgt-approved', tab_id: 'tab-gh', ref: 'p1:9' } } });
await waitForCount(25);
sendRpc({ jsonrpc: '2.0', id: 26, method: 'tools/call', params: { name: 'page', arguments: { action: 'get_text', pid: 8100, window_id: 590762 } } });
await waitForCount(26);
const warnPageText = responses[25].result.content[0].text;
assert.ok(warnPageText.includes('VISIBLE active tab') && warnPageText.includes('Facebook'), `Expected wrong-tab warning in page(get_text), got: ${warnPageText.slice(0, 180)}`);
console.log('[PASS] 24_page_get_text_warns_on_background_tab_mismatch');

// Hidden <input type="file"> fallback via CDP DOM.setFileInputFiles
sendRpc({ jsonrpc: '2.0', id: 27, method: 'tools/call', params: { name: 'browser_set_input_files', arguments: { target_id: 'tgt-approved', tab_id: 'tab-gh', ref: 'p_hidden_upload', files: [mockUploadFile] } } });
await waitForCount(27);
const uploadResText = (responses[26].result.content || []).map((c) => c.text).join('\n');
assert.ok(!responses[26].result.isError, `Expected hidden file-input fallback to succeed, got error: ${uploadResText}`);
const setFileCall = cdpCalls.find((c) => c.method === 'DOM.setFileInputFiles');
assert.ok(setFileCall && setFileCall.params.nodeId === 202 && setFileCall.params.files[0] === mockUploadFile, `Expected DOM.setFileInputFiles on dialog/image node 202, got ${JSON.stringify(setFileCall)}`);
console.log('[PASS] 25_hidden_file_input_cdp_fallback');

sendRpc({ jsonrpc: '2.0', id: 28, method: 'tools/call', params: { name: 'end_session', arguments: {} } });
await waitForCount(28);
console.log('[PASS] 12_end_session_emits_hide');

child.stdin.end();
const exitCode = await new Promise((resolve) => child.on('exit', resolve));
assert.equal(exitCode, 0, `Expected wrapper exit 0, got ${exitCode}`);
cdpServer.close();

// Test 26: Chrome 136+ browser-level WebSocket fallback (/json/list returns 404)
{
  const child2 = spawn(process.execPath, [wrapperPath, 'mcp', '--grant', 'existing-profile'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      AGY_CUA_BIN: mockCuaPath,
      AGY_OVERLAY_BIN: mockOverlayPath,
      AGY_BORDER_ENABLED: 'false',
      AGY_COMPACT_TOOLS: 'true',
      AGY_CDP_PORT_FILE: mockBrowserPortFile,
      TEST_OVERLAY_LOG: overlayLogPath,
    },
  });
  const res2 = [];
  let buf2 = '';
  child2.stdout.on('data', (d) => {
    buf2 += d.toString('utf8');
    let idx;
    while ((idx = buf2.indexOf('\n')) !== -1) {
      const l = buf2.slice(0, idx).trim();
      buf2 = buf2.slice(idx + 1);
      if (l) res2.push(JSON.parse(l));
    }
  });
  const send2 = (o) => child2.stdin.write(JSON.stringify(o) + '\n');
  const wait2 = async (n) => {
    const dl = Date.now() + 4000;
    while (res2.length < n && Date.now() < dl) await new Promise((r) => setTimeout(r, 25));
    assert.ok(res2.length >= n, `Test 26 expected ${n} responses, got ${res2.length}`);
  };
  send2({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_browser_state', arguments: { pid: 8100, window_id: 590762, mode_test: 'approved' } } });
  await wait2(1);
  send2({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'browser_set_input_files', arguments: { target_id: 'tgt-approved', tab_id: 'tab-gh', ref: 'p_hidden_upload', files: [mockUploadFile] } } });
  await wait2(2);
  const t26Txt = (res2[1].result.content || []).map((c) => c.text).join('\n');
  assert.ok(!res2[1].result.isError && t26Txt.includes('cdp_hidden_file_input_fallback'), `Expected Chrome 136+ browser-WS fallback success, got: ${t26Txt}`);
  const sf2 = cdpBrowserCalls.find((c) => c.method === 'DOM.setFileInputFiles');
  assert.ok(sf2 && sf2.sessionId === 'sess-gh-1' && sf2.params.nodeId === 303 && sf2.params.files[0] === mockUploadFile, `Expected flattened sessionId DOM.setFileInputFiles on 303, got ${JSON.stringify(sf2)}`);
  send2({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'end_session', arguments: {} } });
  await wait2(3);
  child2.stdin.end();
  await new Promise((r) => child2.on('exit', r));
  console.log('[PASS] 26_hidden_file_input_cdp_browser_ws_fallback');
}
cdpBrowserServer.close();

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
console.log('SUMMARY: passed=26 failed=0');
