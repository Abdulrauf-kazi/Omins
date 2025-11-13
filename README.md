# Omnis CLI

A universal wrapper that launches AI CLIs (Gemini, Claude, Grok, ChatGPT/OpenX) with a single command.

- Cross-platform: Linux, macOS, Windows
- Pass-through args and interactive stdin/stdout
- Friendly errors and optional auto-install of missing CLIs
- Config-driven with aliases in `config.json`

## Install

Global install from a local folder:

```bash
npm install -g .
```

Or from npm (after publishing):

```bash
npm install -g omnis-cli
```

Postinstall attempts to ensure the underlying CLIs are installed. If auto-install fails (e.g., due to permissions), follow the printed suggestions and install manually.

## Usage

You can invoke via the `omnis` entry point or directly via the provided aliases:

```bash
omnis gemini
omnis claude "hello world"
omnis grok --model=grok-2-mini
omnis chatgpt -m gpt-4o-mini "summarize this"

# Aliases exposed as binaries as well
gemini
claude
grok
chatgpt
openx  # alias of chatgpt
```

All arguments after the target name are forwarded to the underlying CLI.

### Help

```bash
omnis --help
```

## Configuration

Targets and aliases are defined in `config.json`. Example shipped config:

```json
{
  "targets": {
    "gemini": {
      "command": "gemini",
      "friendlyName": "Gemini CLI",
      "install": { "npm": "@google/generative-ai-cli" }
    },
    "claude": {
      "command": "claude",
      "friendlyName": "Claude CLI",
      "install": { "npm": "claude-dev" }
    },
    "grok": {
      "command": "grok",
      "friendlyName": "Grok CLI",
      "install": { "npm": "grok-cli" }
    },
    "chatgpt": {
      "command": "chatgpt",
      "friendlyName": "ChatGPT CLI",
      "install": { "npm": "chatgpt-cli" }
    },
    "openx": { "aliasOf": "chatgpt", "friendlyName": "OpenX (alias of ChatGPT)" }
  }
}
```

You can add new CLIs by extending this file. Each target supports:
- `command`: the executable to spawn
- `friendlyName`: display name for messages
- `install.npm`: npm package to install globally
- `aliasOf`: make this key forward to another target

## Environment variables

- `OMNIS_AUTO_INSTALL` (default true): set to `0` to prevent omnis from attempting automatic npm global installs when a target is missing.

## Notes

- Ensure API keys are set for your target CLIs (e.g., `OPENAI_API_KEY`, `CLAUDE_API_KEY`, `GEMINI_API_KEY`, etc.).
- On Windows, global npm installs may require an elevated shell or a Node-managed prefix. If auto-install fails, install manually as instructed.

## Troubleshooting

### EEXIST on global install

If `npm install -g .` fails with `EEXIST ... bin/omnis`, remove the stale shim and reinstall:

```bash
GLOBAL_PREFIX="$(npm prefix -g 2>/dev/null)" || true
GLOBAL_BIN="$GLOBAL_PREFIX/bin"
rm -f "$GLOBAL_BIN/omnis" 2>/dev/null || true
npm uninstall -g omnis-cli 2>/dev/null || true
npm link
```

Or force reinstall (be cautious):

```bash
npm install -g --force .
```

### PATH does not find `omnis`

Ensure your global npm bin is in PATH:

```bash
echo $(npm prefix -g)/bin
echo "$PATH" | tr ':' '\n'
```

As a direct fallback, you can always run:

```bash
node ./bin/omnis.js --help
```

## License

MIT
