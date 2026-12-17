# 🎉 LLM Sessions Viewer - Project Summary

## Overview

**LLM Sessions Viewer** is a modern web application built to search, read, summarize, and collect statistics from LLM sessions across multiple AI harnesses and platforms.

**Inspired by**: [claude-sessions](https://www.npmjs.com/package/claude-sessions) on npm, but extended to support all kinds of LLM harnesses.

## ✨ Key Features

### Search & Discovery
- 🔍 Full-text search across session titles and content
- 🏷️ Filter by harness type (Claude Code, OpenAI Codex, GitHub Copilot, Pi, OpenCode, etc.)
- 🏷️ Tag-based filtering and organization
- 📅 Date range filtering

### Multi-Harness Support
- **Claude Code** - CLI and VS Code extension
- **OpenAI Codex CLI** - OpenAI's coding agent
- **GitHub Copilot** - GitHub's AI pair programmer
- **Pi** - Inflection's conversational AI
- **Other** - Extensible for future harnesses

### Session Management
- 📖 View complete conversation history
- 💬 Message-by-message breakdown with timestamps
- 🔢 Token count tracking (input/output)
- 📋 Copy messages to clipboard
- 📝 Session metadata (model, temperature, tags, notes)

### Statistics & Analytics
- 📊 Aggregate statistics dashboard
- 📈 Session count by harness
- 💭 Total message count and averages
- 🏷️ Unique tag cloud
- 📅 Date range analysis

### Data Management
- 📥 Import sessions from JSON files
- 📤 Export entire collection to JSON
- 🗑️ Clear all data with confirmation

## 🏗️ Architecture

### Frontend Stack
- **React 18** - Component-based UI
- **TypeScript** - Type-safe code
- **Tailwind CSS** - Utility-first styling
- **Zustand** - Lightweight state management
- **Vite** - Fast build tool
- **Lucide React** - Beautiful icons

### State Management (Zustand)
```typescript
useSessionStore:
├── sessions: Session[]
├── filteredSessions: Session[]
├── stats: SessionStats | null
├── loading: boolean
├── error: string | null
├── setSessions(sessions)
├── search(query: SearchQuery)
├── addSession(session)
├── updateSession(session)
├── deleteSession(id)
└── clearFilters()
```

### Core Data Types
```typescript
interface Session {
  id: string
  title: string
  harness: SessionHarness
  created: number
  updated: number
  messages: Message[]
  metadata?: {
    model?: string
    temperature?: number
    maxTokens?: number
    tags?: string[]
    notes?: string
  }
}

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: number
  tokens?: { input?: number; output?: number }
}
```

## 📁 Project Structure

```
llm-sessions/
├── src/
│   ├── components/           # React UI components
│   │   ├── App.tsx          # Main app wrapper
│   │   ├── SearchBar.tsx    # Search input
│   │   ├── SessionList.tsx  # Session grid/list
│   │   ├── SessionDetail.tsx # Detailed view
│   │   ├── Statistics.tsx   # Analytics dashboard
│   │   ├── ImportExport.tsx # Data management
│   │   └── ErrorBanner.tsx  # Error display
│   ├── store/
│   │   └── sessions.ts      # Zustand store
│   ├── types/
│   │   └── index.ts         # TypeScript types
│   ├── utils/
│   │   └── helpers.ts       # Utility functions
│   ├── main.tsx             # React entry
│   └── index.css            # Tailwind imports
├── dist/                     # Production build
├── index.html               # HTML template
├── vite.config.ts           # Vite config
├── tailwind.config.js       # Tailwind config
├── postcss.config.js        # PostCSS config
├── tsconfig.json            # TypeScript config
├── package.json             # Dependencies
├── README.md                # Full documentation
├── QUICKSTART.md            # Quick start guide
├── CONVERSIONS.md           # Format conversion guide
└── sample-sessions.json     # Example data
```

## 🚀 Getting Started

### Installation
```bash
cd C:\Develop\JS\llm-sessions
npm install
```

### Development
```bash
npm run dev
# Open http://localhost:5173
```

### Production Build
```bash
npm run build
npm run preview
```

### Try Sample Sessions
1. Start dev server: `npm run dev`
2. Click "Import" button
3. Select `sample-sessions.json`
4. Explore 3 example sessions

## 📊 Build Output

✅ **Build Status**: Successful  
✅ **Bundle Size**: ~163 KB (52 KB gzipped)  
✅ **Modules**: 1,271 transformed  
✅ **Assets**:
- `index.html` - 0.48 KB
- CSS - 13.04 KB (3.18 KB gzipped)
- JS - 163.41 KB (52.45 KB gzipped)

## 🔄 Git History

```
c656a0f Add comprehensive documentation and guides
11501f0 Fix build configuration for ES modules
885425f Initial commit: LLM Sessions Viewer project structure
```

## 📚 Documentation

- **[README.md](./README.md)** - Complete feature documentation
- **[QUICKSTART.md](./QUICKSTART.md)** - Setup and usage guide
- **[CONVERSIONS.md](./CONVERSIONS.md)** - Format conversion for different harnesses

## 🎯 Supported Session Harnesses

| Harness | Support | Icon | Color |
|---------|---------|------|-------|
| Claude Code | ✅ | 🟣 | Purple |
| OpenAI Codex CLI | ✅ | 🟢 | Green |
| GitHub Copilot | ✅ | ⚫ | Gray |
| Pi | ✅ | 🔵 | Blue |
| Other | ✅ | 🟡 | Yellow |

## 💾 Session File Format

Sessions are stored as JSON with this schema:

```json
{
  "id": "session-123456789-abc",
  "title": "Session Title",
  "harness": "claude-code",
  "created": 1702500000000,
  "updated": 1702501000000,
  "messages": [
    {
      "id": "msg-1",
      "role": "user",
      "content": "Question or prompt",
      "timestamp": 1702500000000,
      "tokens": { "input": 10, "output": 0 }
    }
  ],
  "metadata": {
    "model": "claude-3-sonnet",
    "temperature": 0.7,
    "maxTokens": 2000,
    "tags": ["topic1", "topic2"],
    "notes": "Optional notes"
  }
}
```

## 🛠️ Available Scripts

```bash
npm run dev              # Start dev server
npm run build            # Build for production
npm run preview          # Preview production build
npm run type-check       # Check TypeScript
npm run lint             # Run ESLint
npm run format           # Format with Prettier
```

## 🚀 Future Enhancements

Potential features for future versions:

- [ ] **Session Summarization** - Auto-generate summaries using AI
- [ ] **Advanced Analytics** - Charts, word clouds, topic extraction
- [ ] **Local Storage** - Persist sessions in browser
- [ ] **Collaboration** - Share sessions via URL
- [ ] **Session Editing** - Edit/delete individual messages
- [ ] **Full-text Search** - Advanced search operators
- [ ] **Dark Mode** - Theme toggle
- [ ] **Export Formats** - Markdown, CSV, PDF
- [ ] **Session Tagging UI** - Add tags directly
- [ ] **Keyboard Shortcuts** - Command palette
- [ ] **Pagination** - For large collections
- [ ] **Backend API** - For remote sessions

## 🤝 Integration with claude-sessions

This project extends the concept of `claude-sessions` by:

1. **Multi-harness support** - Not limited to Claude
2. **Web UI** - Easier to browse and search
3. **Statistics** - Aggregate analytics
4. **Flexible import** - Support any JSON format
5. **Tag system** - Organize sessions better
6. **Token tracking** - Monitor usage

## 📝 License

MIT

## 🎓 Learning Resources

- [React Documentation](https://react.dev)
- [TypeScript Handbook](https://www.typescriptlang.org/docs)
- [Tailwind CSS](https://tailwindcss.com/docs)
- [Zustand Docs](https://github.com/pmndrs/zustand)
- [Vite Guide](https://vitejs.dev/guide/)

## 🤔 FAQ

**Q: Can I use this offline?**  
A: Yes! All processing happens in your browser. No server needed.

**Q: Is my data secure?**  
A: Yes. All session data stays on your device. Nothing is sent to any server.

**Q: Can I import sessions from X harness?**  
A: If you can export as JSON, yes! See [CONVERSIONS.md](./CONVERSIONS.md).

**Q: How many sessions can it handle?**  
A: Tested up to 500+ sessions. For 1000+, consider pagination.

**Q: Can I export sessions?**  
A: Yes, click "Export" to download as JSON.

---

**Happy session browsing! 🎉**

For more information, see the [README.md](./README.md) or [QUICKSTART.md](./QUICKSTART.md).
