<div align="center">
  <img src="assets/logo.svg" alt="Logo antigravity-browser-use" width="96" height="96" />
  <h1>antigravity-browser-use</h1>
  <p>
    <strong>Plugin tự động hóa Google Chrome thật qua CDP &amp; MCP Wrapper nén token cho <code>cua-driver</code></strong>
  </p>
  <p>
    <a href="README.md">English</a> ·
    <a href="README.vi.md"><strong>Tiếng Việt</strong></a> ·
    <a href="https://github.com/TanNguyen234/antigravity-computer-use">Plugin đi kèm: Computer Use</a>
  </p>
  <p>
    <a href="https://github.com/TanNguyen234/antigravity-browser-use/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TanNguyen234/antigravity-browser-use/ci.yml?branch=main&label=CI" alt="Trạng thái CI" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Giấy phép MIT" /></a>
    <img src="https://img.shields.io/badge/MCP-stdio-06B6D4.svg" alt="MCP stdio" />
    <img src="https://img.shields.io/badge/tools-63%20%E2%86%92%2021%20browser-6366F1.svg" alt="63 xuống 21 tool browser" />
    <img src="https://img.shields.io/badge/snapshots-~80%25%20ít%20token%20hơn-10B981.svg" alt="Tiết kiệm ~80% token" />
    <img src="https://img.shields.io/badge/dependencies-0%20npm-0EA5E9.svg" alt="0 dependency npm" />
  </p>
  <p>
    <img src="assets/banner.png" alt="Banner giới thiệu antigravity-browser-use" width="100%" />
  </p>
</div>

---

Đa số công cụ tự động hóa trình duyệt hiện nay phải mở một trình duyệt trắng tinh (mất hết cookie/đăng nhập và dễ đụng tường chặn bot), đòi hỏi cài Python nặng nề, hoặc trả về cây DOM khổng lồ ngốn hàng nghìn token mỗi bước.

**`antigravity-browser-use`** kết nối thẳng vào **Google Chrome thật bạn đang đăng nhập sẵn** thông qua [`cua-driver`](https://github.com/trycua/cua) (`--grant existing-profile`). Plugin lọc từ **63 xuống đúng 21 tool trình duyệt (giảm 67%)**, tự động bật **`semantic_v2`**, dọn sạch các thẻ `generic` vô danh và link CSS/JS preload (giảm ~**75–85% dung lượng snapshot**), vẽ **viền kính Win32 bám từng tab Chrome** (tự ẩn ngay khi bạn chuyển tab), và đặt **cổng bảo mật `PreToolUse` 3 tầng** — với **100% mã nguồn sạch, không chứa file `.exe` trong Git**.

> Cần tự động hóa **ứng dụng Windows gốc** (Explorer, Office, Zalo, Calculator, UWP/Win32)? Hãy dùng plugin đi kèm tách biệt: **[`TanNguyen234/antigravity-computer-use`](https://github.com/TanNguyen234/antigravity-computer-use)**.

---

## So sánh với các công cụ phổ biến

| Tính năng | `antigravity-browser-use` | Playwright MCP | Chrome DevTools MCP | `browser-use` (Python) | `cua-driver` gốc |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Gắn vào Chrome thật đang đăng nhập** | Có (`--grant existing-profile`, Chrome 144+) | Mặc định tách profile | Có (`--autoConnect`) | Qua cấu hình CDP | Có (tự cấu hình) |
| **Số MCP Tool phơi bày** | **21 tool chọn lọc** | 70+ tool | Thiên về DevTools | Agent loop / REPL | 63 tool lẫn lộn |
| **Đọc nhanh ~1–3s không cần gắn CDP** | **Có** (`page(get_text)`) | Không | Không | Không | Tự gọi thủ công |
| **Tự động `semantic_v2` + lọc rác DOM** | **Có** (giảm ~75–85% dung lượng) | Accessibility tree | DOM / DevTools | DOM state | JSON thô |
| **Viền kính bám đúng từng Tab Chrome** | **Có** (tự ẩn khi chuyển tab) | Không | Không | Không | Không |
| **Cổng bảo mật URL & Domain 3 tầng** | **Có** (`PreToolUse` hook) | Không | Không | Tự cấu hình | Không |
| **Dependency cài đặt** | **Node 18+ (0 npm deps)** + `cua-driver` | Node + trình duyệt Playwright | Node + Puppeteer | Python + `uv` + Chromium | `cua-driver` |

---

## Kiến trúc & Bộ định tuyến 4 Làn (4-Lane Router)

```mermaid
flowchart TB
    Task["Tác vụ Web"] --> Router{"Bộ định tuyến 4 Làn"}
    Router -- "Tài liệu tĩnh / SaaS API" --> L0["Lane 0: search_web / context7 / gmail / gh"]
    Router -- "Chỉ cần đọc text / chụp màn hình" --> L1A["Lane 1A: page(get_text) (~1-3s, bỏ qua browser_prepare)"]
    Router -- "Tương tác SPA trên Chrome thật" --> Gate["PreToolUse / PostToolUse Gate<br/>(Chặn URL độc hại & domain ngân hàng/crypto)"]
    Gate --> Wrapper["cua-browser-wrapper.mjs<br/>(21 tool, auto semantic_v2, nén ~80%)"]
    Wrapper --> CDP["cua-driver mcp --grant existing-profile<br/>(Giữ nguyên Cookie Chrome, dùng chung 1 Tab)"]
    Wrapper -. "Windows (bám từng tab)" .-> Overlay["agy-border-overlay.cs<br/>(Tự ẩn khi chuyển sang tab khác)"]
    Router -- "Preview localhost / fallback" --> L2["Lane 2: Built-in browser Subagent<br/>(Tránh trang tự phát video)"]
```

---

## Cài đặt nhanh trong 60 giây

### Yêu cầu trước khi cài
1. **Node.js 18+** (`node --version`)
2. **Google Chrome 144+** (hỗ trợ tự kết nối `DevToolsActivePort` cho `existing_profile`)
3. Đã cài **`cua-driver`**:
   - **Windows (PowerShell)**:
     ```powershell
     irm https://cua.ai/driver/install.ps1 | iex
     ```
   - **macOS / Linux**:
     ```bash
     /bin/bash -c "$(curl -fsSL https://cua.ai/driver/install.sh)"
     ```

### Cách 1 — Cài làm Plugin cho Antigravity (Khuyên dùng)

Chạy script cài đặt tự động trong PowerShell (tự copy vào `~/.gemini/config/plugins/browser-use` và biên dịch trước viền kính vào cache):

```powershell
git clone https://github.com/TanNguyen234/antigravity-browser-use.git
cd antigravity-browser-use
./scripts/install.ps1
```

Sau đó mở mục **Customizations → Plugins** trong Antigravity để bật **Browser Use (Real Chrome CDP)**.

### Cách 2 — Dùng làm MCP Server cho Claude Code, Cursor, Codex

Trỏ cấu hình MCP tới `scripts/cua-browser-wrapper.mjs` (không cần `npm install`):

```json
{
  "mcpServers": {
    "cua-browser": {
      "command": "node",
      "args": [
        "/DUONG_DAN_TUYET_DOI/antigravity-browser-use/scripts/cua-browser-wrapper.mjs",
        "mcp",
        "--grant",
        "existing-profile"
      ],
      "env": {
        "AGY_BORDER_ENABLED": "true",
        "AGY_COMPACT_TOOLS": "true",
        "AGY_SC_MAX_CHARS": "12000",
        "AGY_PAGE_MAX_CHARS": "24000"
      }
    }
  }
}
```

Hoặc thêm nhanh bằng Claude Code CLI:

```bash
claude mcp add cua-browser -- node /DUONG_DAN_TUYET_DOI/antigravity-browser-use/scripts/cua-browser-wrapper.mjs mcp --grant existing-profile
```

---

## Cơ chế nén token tự động

Khi agent gọi `get_browser_state({target_id, tab_id})`, `cua-browser-wrapper.mjs` tự động thực hiện:
1. Gắn `snapshot_format: "semantic_v2"` nếu chưa truyền.
2. Đẩy toàn bộ metadata quan trọng (`page`, `target_id`, `tab_id`, `tabs`, `snapshot`, `continuation`, `next_call`, `outline`) lên đầu để không bao giờ bị cắt mất URL/tiêu đề trang hay token phân trang, đồng thời giữ tiêu đề viền bám tab luôn đồng bộ khi SPA đổi route.
3. Loại bỏ các thẻ `generic`/`none` không tên, token cú pháp bên trong editor OOPIF (`statictext` chỉ có `type`/`pointer`), thẻ `statictext` con trùng nhãn với `button`/`menuitem`/`tab`/`link` cha, node rỗng ngoài màn hình, và link preload CSS/JS/font.
4. Ưu tiên nút `upload` file và control tương tác ở `main` frame trước, định dạng thành chuỗi gọn `ref|role|name|actions|vis|val|frame`, và tự động nới giới hạn ký tự khi zoom vào `scope_ref`.
5. Dọn khoảng trắng dư thừa và cắt theo đầu+đuôi (`AGY_PAGE_MAX_CHARS=24000`) trong kết quả `page(get_text)` để giữ lại log/traceback ở cuối trang.

---

## Mô hình Bảo mật 3 Tầng

Mọi lệnh đều đi qua `scripts/pre-tool-use.mjs` trước khi gửi tới Chrome:

| Tầng | Quyết định | Phạm vi kiểm soát |
| :--- | :--- | :--- |
| **Tầng 1** | `deny` *(Chặn vĩnh viễn)* | Scheme URL nguy hiểm (`javascript:`, `vbscript:`, `data:text/html`, `ms-msdt:`, `search-ms:`, và `file://` trong `browser_navigate` lẫn `launch_app.additional_arguments`), trình quản lý mật khẩu (`1Password`, `Bitwarden`, `KeePassXC`, `LastPass`, `Vaultwarden`), và tên miền ngân hàng/ví crypto (`Vietcombank`, `PayPal`, `Binance`, `MetaMask`, `Phantom`, `Ledger`...). Kiểm tra theo hostname URL (kể cả URL trong `launch_app.additional_arguments`) nên các truy vấn tìm kiếm hay đường dẫn repo/notebook bình thường không bị chặn nhầm. |
| **Tầng 2** | `allow` *(Tự động cho phép)* | Các thao tác chỉ đọc: `list_windows`, `get_window_state`, `page`, `get_browser_state`, `start/get/list/end_session`, `health_report`, `check_permissions`. |
| **Tầng 3** | `force_ask` *(Hỏi 1 lần/chat)* | Thao tác tương tác đầu tiên (`browser_prepare`, `browser_navigate`, `browser_click`, `browser_type`, `browser_select`, `browser_pointer`, `browser_dialog`, `browser_set_input_files`, `browser_download`) hỏi xác nhận 1 lần cho mỗi cuộc trò chuyện. Các bước an toàn tiếp theo trong cùng đoạn chat sẽ tự chạy trong 24 giờ, còn Tầng 1 luôn bị chặn cứng. |

---

## Biến môi trường cấu hình (`mcp_config.json`)

| Biến | Mặc định | Mô tả |
| :--- | :--- | :--- |
| `AGY_CUA_BIN` | Tự dò tìm | Chỉ định đường dẫn tới `cua-driver` (mặc định tự tìm trong `PATH` và thư mục cài đặt chuẩn). |
| `AGY_COMPACT_TOOLS` | `true` | Giới hạn `tools/list` còn đúng 21 tool browser (`63 → 21`) và cắt gọn mô tả dài. |
| `AGY_SC_MAX_CHARS` | `12000` | Giới hạn ký tự cho snapshot `[structuredContent]` đã nén và dữ liệu mirror khác. |
| `AGY_PAGE_MAX_CHARS` | `24000` | Giới hạn ký tự cho kết quả `page(get_text)` (tự giữ 40% đầu + 60% cuối khi vượt ngưỡng). |
| `AGY_BORDER_ENABLED` | `true` | Bật/tắt viền kính Win32 bám theo tab (`false` để tắt). |
| `AGY_BORDER_COLOR` | `#06B6D4` | Màu bắt đầu của viền gradient (hex). |
| `AGY_BORDER_COLOR_END` | `#6366F1` | Màu kết thúc của viền gradient (hex). |
| `AGY_BORDER_BADGE` | `true` | Hiện nhãn trạng thái nhỏ gọn (`bottom-right`, `bottom-left`, `top-right`). |
| `AGY_BORDER_LABEL` | `Antigravity · Chrome` | Chữ hiển thị trên nhãn viền. |
| `AGY_BORDER_IDLE_MS` | `30000` | Tự ẩn viền sau khoảng thời gian chờ (ms). |

---

## Chạy kiểm thử

```bash
npm test
# hoặc chạy trực tiếp:
node scripts/test-cua-browser-wrapper.mjs
node scripts/test-pre-tool-use.mjs
```

---

## Hệ sinh thái đi kèm

- **[`antigravity-computer-use`](https://github.com/TanNguyen234/antigravity-computer-use)** — Plugin chuyên biệt cho ứng dụng Windows Desktop (`36` tool desktop, UIA chạy nền, batching `run_steps` / QuickJS `run_script`, gõ tiếng Việt IME an toàn).
- **[`trycua/cua`](https://github.com/trycua/cua)** — Bộ Cua Driver mã nguồn mở làm nền tảng điều khiển Chrome CDP và hệ điều hành.
