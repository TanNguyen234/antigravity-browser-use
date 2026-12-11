# Contributing

Contributions, bug reports, and safety-gate / snapshot-compaction test cases are welcome!

## Local Development

Requirements:
- Node.js 18+ (zero external npm dependencies)
- Optional on Windows: `.NET Framework 4.x` `csc.exe` (included with Windows 10/11) and `cua-driver` (`irm https://cua.ai/driver/install.ps1 | iex`)

Run all automated tests before opening a pull request:

```bash
npm test
```

Or run each suite directly:

```bash
node scripts/test-cua-browser-wrapper.mjs
node scripts/test-pre-tool-use.mjs
```

## Guidelines

1. Keep `plugin.json` strictly within supported Antigravity top-level fields.
2. Never commit `.exe` binaries, Chrome profile files, local credentials, or user-specific filesystem paths.
3. Add regression test cases in `scripts/test-cua-browser-wrapper.mjs` or `scripts/test-pre-tool-use.mjs` for any wrapper or safety-gate change.
