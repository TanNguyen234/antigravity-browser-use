// Automated Test Suite for Browser-Use PreToolUse & PostToolUse Safety Gate
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const hookPath = path.join(__dirname, 'pre-tool-use.mjs');
const postHookPath = path.join(__dirname, 'post-tool-use.mjs');

const isolatedPluginData = fs.mkdtempSync(path.join(os.tmpdir(), 'bu-hook-test-'));
const hookEnv = { ...process.env, PLUGIN_DATA: isolatedPluginData };

function invokeHookRaw(rawJson) {
  const res = spawnSync(process.execPath, [hookPath], {
    input: rawJson,
    encoding: 'utf8',
    timeout: 5000,
    env: hookEnv,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`Hook exited ${res.status}: ${res.stderr}`);
  }
  return JSON.parse(res.stdout);
}

function invokePostHookRaw(rawJson) {
  const res = spawnSync(process.execPath, [postHookPath], {
    input: rawJson,
    encoding: 'utf8',
    timeout: 5000,
    env: hookEnv,
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    throw new Error(`PostHook exited ${res.status}: ${res.stderr}`);
  }
  return JSON.parse(res.stdout);
}

function mcpPayload(toolName, argsObj = {}, serverName = 'browser-use_cua-browser', conversationId = '') {
  const obj = {
    toolCall: {
      name: 'call_mcp_tool',
      args: { ServerName: serverName, ToolName: toolName, Arguments: argsObj },
    },
  };
  if (conversationId) obj.conversationId = conversationId;
  return JSON.stringify(obj);
}

function directPayload(directName, argsObj = {}) {
  return JSON.stringify({
    toolCall: { name: directName, args: argsObj },
  });
}

let passed = 0;
let failed = 0;

function assertCase(name, rawJson, expectedDecision, reasonMustMatch = null) {
  try {
    const out = invokeHookRaw(rawJson);
    const actual = String(out.decision || '');
    const reason = out.reason ? String(out.reason) : '';
    let ok = actual === expectedDecision;
    if (ok && reasonMustMatch && !reasonMustMatch.test(reason)) ok = false;
    if (ok) {
      passed++;
      console.log(`[PASS] ${name} -> ${actual}`);
    } else {
      failed++;
      console.log(`[FAIL] ${name}: expected=${expectedDecision} actual=${actual} reason='${reason}'`);
    }
  } catch (err) {
    failed++;
    console.log(`[FAIL] ${name}: exception: ${err.message}`);
  }
}

const t0 = performance.now();

// 01. Non-browser-use passthrough (including separate computer-use plugin!)
assertCase('01a_non_browser_use_gmail', mcpPayload('send_message', { to: 'a@b.com' }, 'gmail'), 'allow');
assertCase('01b_non_browser_use_desktop_plugin', mcpPayload('click', { pid: 1 }, 'computer-use_cua-desktop'), 'allow');

// 02. Pure read-only browser tools
for (const ro of ['list_windows', 'get_window_state', 'page', 'get_browser_state', 'health_report', 'check_permissions', 'start_session', 'end_session']) {
  assertCase(`02_readonly_${ro}`, mcpPayload(ro, { pid: 123, window_id: 456 }), 'allow');
}

// 03. Sensitive targets & domains
assertCase('03a_deny_password_manager_url', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://1password.com/sign-in' }), 'deny');
assertCase('03b_deny_bitwarden_vault', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://vault.bitwarden.com' }), 'deny');
assertCase('03c_deny_vn_bank_domain', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://vcbdigibank.vietcombank.com.vn' }), 'deny');
assertCase('03d_deny_crypto_wallet_url', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://metamask.io/portfolio' }), 'deny');
assertCase('03e_deny_real_phantom_domain', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://phantom.app/download' }), 'deny');
assertCase('03f_deny_real_binance_domain', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://www.binance.com/en/trade' }), 'deny');
assertCase('03g_deny_regedit_launch', mcpPayload('launch_app', { path: 'C:\\Windows\\regedit.exe' }), 'deny');
assertCase('03h_deny_launch_app_real_binance_host', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['https://www.binance.com/en/trade'] }), 'deny');
assertCase('03i_deny_launch_app_flag_real_binance_host', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['--app=https://www.binance.com/en/trade'] }), 'deny');

// 04. Dangerous URL schemes
assertCase('04a_deny_javascript_url', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'javascript:alert(1)' }), 'deny');
assertCase('04b_deny_data_html_url', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'data:text/html,<h1>x</h1>' }), 'deny');
assertCase('04c_deny_file_url_in_browser_navigate', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'file:///C:/Windows/win.ini' }), 'deny');
assertCase('04d_deny_launch_ms_msdt', mcpPayload('launch_app', { urls: ['ms-msdt:/id PCWDiagnostic'] }), 'deny');
assertCase('04e_deny_launch_app_file_url_in_additional_arguments', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['file:///C:/Windows/win.ini'] }), 'deny');

// 05. Direct mcp_browser-use_* and standalone mcp_cua-browser_* tool names
assertCase('05a_direct_mcp_browser_file_deny', directPayload('mcp_browser-use_cua-browser_browser_navigate', { target_id: 't1', tab_id: 'b1', url: 'file:///C:/Windows/win.ini' }), 'deny');
assertCase('05b_direct_mcp_standalone_cua_browser_deny', directPayload('mcp_cua-browser_browser_navigate', { target_id: 't1', tab_id: 'b1', url: 'javascript:alert(1)' }), 'deny');
assertCase('05c_direct_mcp_get_browser_state_allow', directPayload('mcp_browser-use_cua-browser_get_browser_state', { target_id: 't1', tab_id: 'b1' }), 'allow');
assertCase('05d_standalone_cua_browser_server_force_ask', mcpPayload('browser_click', { target_id: 't1', tab_id: 'b1', ref: 'p1:1' }, 'cua-browser'), 'force_ask');

// 06. Malformed inner JSON -> fail-closed force_ask
assertCase('06_fail_closed_malformed_args', '{"toolCall":{"name":"call_mcp_tool","args":{"ServerName":"browser-use_cua-browser","ToolName":"browser_click","Arguments":"{broken-json"}}}', 'force_ask');

// 07. No false-positive denies on benign queries/searches mentioning ambiguous brand words
assertCase('07a_allow_benign_browser_query_phantom_exodus', mcpPayload('get_browser_state', { target_id: 't1', tab_id: 'tab1', query: 'Phantom of the Opera|Exodus|Binance' }), 'allow');
assertCase('07b_no_deny_youtube_search_for_phantom_binance', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://www.youtube.com/results?search_query=phantom+exodus+binance' }), 'force_ask');
assertCase('07c_no_deny_launch_app_kaggle_binance_path', mcpPayload('launch_app', { path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', additional_arguments: ['https://www.kaggle.com/code/foxy0505/binance-ml'] }), 'force_ask');
assertCase('07d_no_deny_launch_app_flag_url_github_phantom', mcpPayload('launch_app', { path: 'chrome.exe', additional_arguments: ['--app=https://github.com/user/phantom-demo'] }), 'force_ask');

// 08. Once-per-conversation grant lifecycle
const convA = 'bu-conv-alpha-1234';
const convB = 'bu-conv-beta-5678';

invokePostHookRaw(mcpPayload('get_browser_state', { target_id: 't1', tab_id: 'tab1' }, 'browser-use_cua-browser', convA));
assertCase('08a_readonly_post_tool_does_not_grant', mcpPayload('browser_click', { target_id: 't1', tab_id: 'tab1', ref: 'p1:5' }, 'browser-use_cua-browser', convA), 'force_ask');

assertCase('08b_first_mutating_call_force_ask', mcpPayload('browser_prepare', { pid: 100, window_id: 200 }, 'browser-use_cua-browser', convA), 'force_ask', /First-time approval/);

invokePostHookRaw(mcpPayload('browser_prepare', { pid: 100, window_id: 200 }, 'browser-use_cua-browser', convA));
assertCase('08c_after_post_tool_subsequent_mutating_allow', mcpPayload('browser_click', { target_id: 't1', tab_id: 'tab1', ref: 'p1:5' }, 'browser-use_cua-browser', convA), 'allow');

assertCase('08d_tier1_deny_still_enforced_after_grant', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://www.binance.com' }, 'browser-use_cua-browser', convA), 'deny');
assertCase('08e_different_conversation_isolated', mcpPayload('browser_click', { target_id: 't1', tab_id: 'tab1', ref: 'p1:5' }, 'browser-use_cua-browser', convB), 'force_ask');

invokePostHookRaw(mcpPayload('click', { pid: 1 }, 'computer-use_cua-desktop', convB));
assertCase('08f_other_mcp_server_post_tool_does_not_grant', mcpPayload('browser_click', { target_id: 't1', tab_id: 'tab1', ref: 'p1:5' }, 'browser-use_cua-browser', convB), 'force_ask');

// 09. Hardened payment domains, Binance public/testnet allowlist, safe browser_type text, and failed post-hook isolation
assertCase('09a_deny_stripe_dashboard_host', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://dashboard.stripe.com/payments' }), 'deny');
assertCase('09b_deny_google_pay_host', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://pay.google.com/gp/w/u/0/home' }), 'deny');
assertCase('09c_allow_binance_vision_data', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://data.binance.vision/?prefix=data/spot/monthly/klines/' }), 'force_ask');
assertCase('09d_allow_binance_testnet', mcpPayload('browser_navigate', { target_id: 't1', tab_id: 'tab1', url: 'https://testnet.binance.vision/' }), 'force_ask');
assertCase('09e_allow_browser_type_mentioning_javascript_text', mcpPayload('browser_type', { target_id: 't1', tab_id: 'tab1', ref: 'p1:2', text: 'Use javascript: void(0) carefully in docs' }), 'force_ask');

const convC = 'bu-conv-fail-9999';
invokePostHookRaw(JSON.stringify({
  conversation_id: convC,
  toolCall: { name: 'call_mcp_tool', args: { ServerName: 'browser-use_cua-browser', ToolName: 'browser_click', Arguments: { target_id: 't1', tab_id: 'tab1', ref: 'p1:1' } } },
  result: { isError: true, content: [{ type: 'text', text: 'refused (browser_consent_required)' }], structuredContent: { status: 'refused' } },
}));
assertCase('09f_failed_post_tool_result_does_not_grant', mcpPayload('browser_click', { target_id: 't1', tab_id: 'tab1', ref: 'p1:2' }, 'browser-use_cua-browser', convC), 'force_ask');

invokePostHookRaw(JSON.stringify({
  conversation_id: convC,
  toolCall: { name: 'call_mcp_tool', args: { ServerName: 'browser-use_cua-browser', ToolName: 'browser_click', Arguments: { target_id: 't1', tab_id: 'tab1', ref: 'p1:1' } } },
  result: { isError: false, content: [{ type: 'text', text: 'clicked ok' }] },
}));
assertCase('09g_snake_case_conversation_id_grants_cleanly', mcpPayload('browser_click', { target_id: 't1', tab_id: 'tab1', ref: 'p1:2' }, 'browser-use_cua-browser', convC), 'allow');

fs.rmSync(isolatedPluginData, { recursive: true, force: true });

const elapsedMs = Math.round(performance.now() - t0);
const avgMs = (elapsedMs / (passed + failed)).toFixed(1);
console.log(`SUMMARY: passed=${passed} failed=${failed} total_ms=${elapsedMs} avg_ms=${avgMs}`);
process.exit(failed > 0 ? 1 : 0);
