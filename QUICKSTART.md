# LLM Sessions Viewer - Quick Start Guide

## 🚀 Project Overview

**LLM Sessions Viewer** is a web application for searching, reading, summarizing, and collecting statistics from LLM sessions across multiple harnesses:
- Claude Code
- OpenAI Codex CLI
- GitHub Copilot
- Pi
- And more!

## 📦 What's Included

✅ **React + TypeScript** - Type-safe UI components  
✅ **Vite** - Fast build and dev server  
✅ **Tailwind CSS** - Utility-first styling  
✅ **Zustand** - Lightweight state management  
✅ **Lucide Icons** - Beautiful SVG icons  
✅ **Sample Sessions** - Pre-loaded example data for testing  

## 🎯 Key Features

### 1. **Search & Filter**
- Full-text search across session titles and content
- Filter by LLM harness type
- Filter by tags and date range

### 2. **Multi-Harness Support**
- Display sessions from Claude Code, OpenAI Codex CLI, GitHub Copilot, Pi, OpenCode, and other harnesses.
- Color-coded badges for each harness type
- Track model and temperature settings

### 3. **Session Details**
- View complete conversation history
- See message timestamps and token counts
- Copy messages to clipboard
- View metadata and tags

### 4. **Statistics Dashboard**
- Total sessions and messages count
- Average messages per session
- Distribution by harness type
- Unique tags overview
- Date range analysis

### 5. **Import/Export**
- Load sessions from JSON files
- Export entire session collection to JSON
- Clear all data

## 🛠️ Installation & Setup

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

The app will be available at `http://localhost:5173`

## 📝 Session File Format

Sessions should be JSON files with this structure:

```json
{
  "id": "session-123456789-unique",
  "title": "Your Session Title",
  "harness": "claude-code",
  "created": 1702500000000,
  "updated": 1702501000000,
  "messages": [
    {
      "id": "msg-1",
      "role": "user",
      "content": "Your question or prompt",
      "timestamp": 1702500000000,
      "tokens": {
        "input": 10,
        "output": 50
      }
    },
    {
      "id": "msg-2",
      "role": "assistant",
      "content": "AI response here",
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
    "tags": ["react", "javascript"],
    "notes": "Optional notes about the session"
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

## 🧪 Testing with Sample Data

A `sample-sessions.json` file is included with 3 example sessions covering:
1. React Hooks explanation (Claude Code)
2. TypeScript API types (GitHub Copilot)
3. Performance debugging (Other)

**To load samples:**
1. Click the "Import" button
2. Select `sample-sessions.json`
3. Explore the sessions, search, and view statistics

## 📁 Project Structure

```
llm-sessions/
├── src/
│   ├── components/        # React components
│   │   ├── App.tsx       # Main application wrapper
│   │   ├── SearchBar.tsx # Search functionality
│   │   ├── SessionList.tsx # Sessions list display
│   │   ├── SessionDetail.tsx # Detailed view
│   │   ├── Statistics.tsx # Statistics dashboard
│   │   ├── ImportExport.tsx # Data management
│   │   └── ErrorBanner.tsx # Error notifications
│   ├── store/
│   │   └── sessions.ts   # Zustand session store
│   ├── types/
│   │   └── index.ts      # TypeScript type definitions
│   ├── utils/
│   │   └── helpers.ts    # Utility functions
│   ├── main.tsx          # React entry point
│   └── index.css         # Tailwind CSS imports
├── index.html            # HTML entry point
├── vite.config.ts        # Vite configuration
├── tailwind.config.js    # Tailwind CSS config
├── postcss.config.js     # PostCSS config
├── tsconfig.json         # TypeScript configuration
├── package.json          # Dependencies and scripts
└── README.md             # Detailed documentation
```

## 🎨 Component Overview

### SearchBar
- Full-text search input
- Real-time filtering
- Clear filters button

### SessionList
- Displays all sessions (filtered)
- Shows harness badge, preview, message count
- Clickable rows to select sessions
- Empty state when no sessions loaded

### SessionDetail
- Full conversation history
- Message roles (user/assistant) with icons
- Timestamps and token counts
- Copy-to-clipboard functionality
- Session metadata display

### Statistics
- Overview cards (total sessions, messages, avg)
- Pie-like breakdown by harness
- Tag cloud display
- Date range information

### ImportExport
- Load JSON files from disk
- Export current collection
- Clear all data with confirmation
- Session count display

## 🔧 Available Scripts

```bash
npm run dev          # Start dev server
npm run build        # Build for production
npm run preview      # Preview production build
npm run type-check   # Check TypeScript types
npm run lint         # Run ESLint
npm run format       # Format code with Prettier
```

## 🚀 Next Steps / Future Enhancements

Potential features to add:
- **Session Summarization** - Auto-generate summaries using AI
- **Advanced Analytics** - Charts, word clouds, topic extraction
- **Local Storage** - Persist sessions in browser
- **Collaboration** - Share sessions via URL
- **Session Editing** - Edit/delete individual messages
- **Full-text Search** - Advanced search with operators
- **Dark Mode** - Theme toggle
- **Export Formats** - Markdown, CSV, PDF export
- **Session Tagging UI** - Add tags directly in app
- **Keyboard Shortcuts** - Command palette

## 📚 Technologies Used

- **React 18** - UI framework
- **TypeScript 5** - Type safety
- **Zustand 4** - State management
- **Tailwind CSS 3** - Styling
- **Vite 5** - Build tool
- **Lucide React** - Icon library

## 📄 License

MIT

## 💡 Tips

1. **Large Collections** - The app works best with 100-500 sessions. Very large collections may need pagination.
2. **Search Performance** - Text search works on the client-side. For 1000+ sessions, consider backend search.
3. **Data Privacy** - All session data stays in your browser (no server uploads).
4. **Export Regularly** - Use Export to backup your sessions locally.

## 🤝 Contributing

This is a personal project. Feel free to fork and extend it for your use case!

---

**Happy session reviewing! 🎉**
