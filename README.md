# LLM Sessions Viewer

A web application for searching, reading, summarizing, and collecting statistics from LLM sessions across multiple harnesses: Claude Code, OpenAI Codex, GitHub Copilot, Pi, OpenCode, and more.

## Features

- **Search & Filter**: Full-text search across session titles and content; use `user:`, `assistant:`, or `tool:` to search only that section
  Windows project paths are grouped case-insensitively with either slash style; other paths remain case-sensitive.
- **Multi-Harness Support**: View sessions from Claude Code, OpenAI Codex, GitHub Copilot, Pi, OpenCode, and other LLM harnesses
- **Statistics**: Aggregate statistics on sessions, messages, and tokens
- **Activity chart**: The Statistics tab charts filtered sessions or recorded tokens by session start
  date, using daily buckets for up to 21 days and Monday-start weekly buckets for longer ranges.
  Bars fit the available width; hover or focus them for exact values. Tokens include recorded input,
  output, and cache usage, which may be incomplete; sessions without a valid start date are excluded.
- **Read-Only Local Indexing**: Automatically discovers sessions from standard local profile paths
- **Import/Export**: Load sessions from JSON files and export your collection
- **Session View**: Open a dedicated conversation page with complete history, reasoning, tool calls,
  tool inputs/results, timestamps, and statistics. Assistant messages render GitHub Flavored Markdown,
  including tables. Claude user messages collapse recognized system reminders, browser instructions,
  local command metadata and other Claude context; expand each block to read it as Markdown. Other
  user text remains visible. Assistant
  activity without a text reply is grouped and collapsed by default, and tool calls on replies are
  expandable. Moves count user messages; token counts are
  recorded usage and may be incomplete (reasoning can be included in output; Copilot input excludes
  cached tokens). Switch between conversation, files, and tool calls views. The files and tool calls
  tables can be filtered by any displayed column and sorted by each column. File paths come from
  recorded tool arguments and patches; change counts cover successful recorded `apply_patch`, `edit`,
  Claude `Edit`, and Claude `Write` calls when their action is known. Colored labels show all recorded
  created, modified, and deleted actions for each file. Line counts are partial and
  exclude deleted file contents. Files in the summary are counted once per action. Tool statistics
  show call counts and recorded tool-result tokens when available; these do not represent total
  model tokens spent on a tool.
- **Compaction history**: Pi compaction events show the recorded summary, retained parsed messages
  and raw entries when their chain is available, and system message when recorded. This reflects
  recorded data, not necessarily the complete prompt sent to the model. Other harnesses are not yet
  supported.
- **Tags & Metadata**: Organize and filter sessions by custom tags and metadata

## Project Structure

```
src/
├── components/     # React components
├── types/         # TypeScript type definitions
├── store/         # Zustand store for state management
├── utils/         # Helper functions
├── cli/           # CLI tools (future)
├── index.css      # Tailwind CSS styles
└── main.tsx       # Entry point
```

## Getting Started

### Installation

```bash
npm install
```

### Development

```bash
npm run dev
```

The application will open at `http://localhost:5173`

On startup, the Vite server indexes sessions read-only from well-known local paths. The browser
cannot access these profile files directly, so local discovery is available while running the app
through `npm run dev` or `npm run preview`.

Supported default locations include:

- Claude Code CLI and VS Code extension: `~/.claude/projects/**/*.jsonl` (shared session store; uses the recorded AI title when available)
- Claude Desktop: Claude Desktop agent-mode sessions under `%LOCALAPPDATA%\Claude-Data\<profile>\local-agent-mode-sessions\**\.claude\projects\**\*.jsonl`
- OpenAI Codex: `~/.codex/sessions/**/*.jsonl`
- Pi: `~/.pi/agent/sessions/**/*.jsonl`
- OpenCode: `~/.local/share/opencode` (`opencode.db` and legacy `storage/` JSON; honors `XDG_DATA_HOME`)
- GitHub Copilot CLI: `~/.copilot/session-state/**/events.jsonl`
- VS Code, Insiders, VSCodium, Cursor, and Windsurf chat session JSON and JSONL files in their user profiles

Claude subagent transcripts are not indexed as separate sessions.
Claude Desktop sessions appear under every folder selected in their parent session; sessions without
a selected folder use the **Claude Desktop** project. The recorded working directory remains visible.
Indexing never writes to, deletes, or renames a discovered session file. Use **Refresh local** to
rescan those locations.
Search, project, and harness filters remain active when returning from a session or refreshing the
local index.

### Build

```bash
npm run build
```

### Preview

```bash
npm run preview
```

## Versioning

For every completed task, bump the application version, update [CHANGELOG.md](./CHANGELOG.md), and commit the task, including documentation-only changes. Follow SemVer: patch for fixes and documentation-only changes, minor for backward-compatible features, and major for breaking changes. Keep the root versions in `package.json` and `package-lock.json` synchronized. See [AGENTS.md](./AGENTS.md) for the repository's agent instructions.

## Session Format

Sessions should be JSON files with the following structure:

```json
{
  "id": "session-123456789",
  "title": "Session Title",
  "harness": "claude-code",
  "created": 1702500000000,
  "updated": 1702501000000,
  "messages": [
    {
      "id": "msg-1",
      "role": "user",
      "content": "What is the meaning of life?",
      "timestamp": 1702500000000,
      "tokens": {
        "input": 10,
        "output": 50,
        "reasoning": 20
      }
    },
    {
      "id": "msg-2",
      "role": "assistant",
      "content": "The answer is 42.",
      "timestamp": 1702500010000,
      "tokens": {
        "input": 0,
        "output": 50
      }
    }
  ],
  "metadata": {
    "model": "claude-3-sonnet",
    "temperature": 0.7,
    "maxTokens": 2000,
    "tags": ["philosophy", "quick-answer"],
    "notes": "Interesting discussion about philosophy"
  }
}
```

### Supported Harnesses

- `claude-code` - Claude Code CLI and VS Code extension
- `claude-desktop` - Claude Desktop agent-mode sessions
- `codex` - OpenAI Codex CLI
- `github-copilot` - GitHub Copilot
- `pi` - Pi AI
- `opencode` - OpenCode
- `other` - Other harnesses

## Usage

1. **Wait for indexing**: Local sessions are loaded automatically when the app starts
2. **Refresh**: Click "Refresh local" to rescan profile directories
3. **Import Sessions**: Click "Import" to add JSON files containing sessions
4. **Search**: Use the search bar to find sessions by title or content
5. **View a Session**: Click a session card to open its full conversation history, including
   reasoning and expandable tool calls
6. **Statistics**: Switch to the Statistics tab to see aggregate insights
7. **Export**: Export all sessions to a JSON file for backup or sharing

## Technologies

- **React** - UI framework
- **TypeScript** - Type safety
- **Zustand** - State management
- **Tailwind CSS** - Styling
- **Vite** - Build tool
- **Lucide React** - Icons

## License

MIT
