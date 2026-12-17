# LLM Sessions Viewer - File Structure & Documentation Index

## 📚 Documentation Files

| File | Purpose |
|------|---------|
| **[README.md](./README.md)** | Main project documentation with features and setup |
| **[PROJECT_SUMMARY.md](./PROJECT_SUMMARY.md)** | Executive summary and project overview |
| **[QUICKSTART.md](./QUICKSTART.md)** | Quick start guide for getting started |
| **[ARCHITECTURE.md](./ARCHITECTURE.md)** | Component hierarchy and system architecture |
| **[CONVERSIONS.md](./CONVERSIONS.md)** | Guide for converting sessions from different harnesses |
| **[FILE_INDEX.md](./FILE_INDEX.md)** | This file - complete file listing and descriptions |

## 🎯 Configuration Files

| File | Purpose |
|------|---------|
| **package.json** | Project dependencies and scripts |
| **vite.config.ts** | Vite build configuration with path aliases |
| **tsconfig.json** | TypeScript compiler options |
| **tsconfig.node.json** | TypeScript config for Node files |
| **tailwind.config.js** | Tailwind CSS configuration |
| **postcss.config.js** | PostCSS configuration for Tailwind |
| **.prettierrc** | Code formatting rules (semi: false, 100 char width) |
| **.gitignore** | Git ignore patterns (node_modules, dist, .env, etc.) |

## 📂 Source Code Structure

### `/src` - Application Source

```
src/
├── main.tsx                # React app entry point
├── index.css               # Tailwind CSS imports
├── components/             # React components
├── store/                  # State management (Zustand)
├── types/                  # TypeScript type definitions
├── utils/                  # Utility helper functions
└── cli/                    # CLI tools (future expansion)
```

### `/src/components` - UI Components

| Component | Lines | Purpose |
|-----------|-------|---------|
| **App.tsx** | 76 | Main application wrapper and layout |
| **SearchBar.tsx** | 32 | Search input with real-time filtering |
| **SessionList.tsx** | 68 | List of sessions with filtering and selection |
| **SessionDetail.tsx** | 134 | Detailed view of single session and messages |
| **Statistics.tsx** | 90 | Analytics dashboard and statistics |
| **ImportExport.tsx** | 92 | Data import/export and management |
| **ErrorBanner.tsx** | 23 | Error message display banner |

### `/src/store` - State Management

| File | Purpose |
|------|---------|
| **sessions.ts** | Zustand store for session management and search logic |

### `/src/types` - Type Definitions

| File | Purpose |
|------|---------|
| **index.ts** | TypeScript interfaces for Session, Message, SearchQuery, etc. |

### `/src/utils` - Helper Functions

| File | Purpose |
|------|---------|
| **helpers.ts** | Formatting, conversion, and utility functions |

### Key Helper Functions

- `generateSessionId()` - Create unique session IDs
- `getHarnessColor(harness)` - Get Tailwind color class for harness badge
- `getHarnessLabel(harness)` - Get display name for harness
- `formatDate(timestamp)` - Format timestamps
- `getSessionSummary(session)` - Get preview text from session
- `loadSessionsFromFiles(files)` - Parse JSON files
- `exportSessionsToJSON(sessions)` - Export to JSON
- `calculateSessionStats(session)` - Compute session statistics

## 📦 Build & Distribution

### `/dist` - Production Build Output

```
dist/
├── index.html              # Compiled HTML
└── assets/
    ├── index-DmjXXdoN.js   # Bundled JavaScript (163 KB → 52 KB gzipped)
    └── index-DopzXb_m.css  # Bundled CSS (13 KB → 3.2 KB gzipped)
```

### `/node_modules` - Dependencies (not in git)

Installed packages:
- **React 18** - UI framework
- **TypeScript 5** - Type safety
- **Zustand 4** - State management
- **Tailwind CSS 3** - Styling
- **Vite 5** - Build tool
- **Lucide React** - Icons
- **ESLint** - Code linting
- **Prettier** - Code formatting
- Plus dev dependencies (247 total packages)

## 🌐 Public Files

| File | Purpose |
|------|---------|
| **index.html** | HTML template for React app |
| **sample-sessions.json** | Example sessions for testing (3 sessions) |

## 📊 Project Metrics

### File Statistics
- **Total Components**: 7 React components
- **Total Source Files**: 10 (.ts/.tsx files)
- **Configuration Files**: 8 files
- **Documentation Files**: 6 markdown files
- **Total Packages**: 247 npm packages

### Code Statistics
- **React Code**: ~700 lines
- **TypeScript Code**: ~200 lines
- **Styling**: Tailwind utilities (13 KB bundled)
- **Bundle Size**: 163 KB uncompressed, 52 KB gzipped

### Performance Metrics
- **Build Time**: ~1 second
- **Modules Transformed**: 1,271
- **Gzip Compression**: 32% of original size

## 🔗 Quick Navigation

### For Getting Started
1. → [QUICKSTART.md](./QUICKSTART.md)
2. → [README.md](./README.md)
3. → Run `npm install && npm run dev`

### For Understanding Architecture
1. → [ARCHITECTURE.md](./ARCHITECTURE.md)
2. → [src/types/index.ts](./src/types/index.ts)
3. → [src/store/sessions.ts](./src/store/sessions.ts)

### For Converting Sessions
1. → [CONVERSIONS.md](./CONVERSIONS.md)
2. → Check sample-sessions.json format
3. → Use provided converter scripts

### For Development
1. → [src/components/](./src/components/)
2. → [src/utils/helpers.ts](./src/utils/helpers.ts)
3. → [package.json](./package.json) - See available scripts

### For Customization
1. → [tailwind.config.js](./tailwind.config.js) - Colors and theme
2. → [src/index.css](./src/index.css) - Global styles
3. → [src/utils/helpers.ts](./src/utils/helpers.ts) - Utility functions

## 🚀 npm Scripts

```bash
npm run dev              # Start dev server (port 5173)
npm run build            # Build for production
npm run preview          # Preview production build
npm run type-check       # Check TypeScript types
npm run lint             # Run ESLint
npm run format           # Format code with Prettier
npm run index-sessions   # CLI tool (future)
```

## 📋 Session File Format Reference

Located in: `sample-sessions.json`

**Example includes:**
1. Claude Code session - React Hooks explanation
2. GitHub Copilot session - TypeScript types
3. Other session - Performance debugging

Each demonstrates:
- Multi-turn conversations
- Token tracking
- Metadata and tags
- Different harness types

## 🏗️ Supported Harnesses

Defined in: `src/types/index.ts`

```
type SessionHarness = 
  | 'claude-code'      (purple badge)
  | 'claude-desktop'   (orange badge)
  | 'codex'            (green badge)
  | 'github-copilot'   (gray badge)
  | 'pi'               (blue badge)
  | 'opencode'         (teal badge)
  | 'other'            (yellow badge)
```

## 🔄 Git History

```
Commit          | Message
────────────────┼─────────────────────────────────────────
d46d3e2         | Add architecture and component documentation
e8b8099         | Add project summary document
c656a0f         | Add comprehensive documentation and guides
11501f0         | Fix build configuration for ES modules
885425f         | Initial commit: LLM Sessions Viewer project
```

## 💾 Key Files by Feature

### Search Feature
- `src/components/SearchBar.tsx`
- `src/store/sessions.ts` (search method)

### Session Display
- `src/components/SessionList.tsx`
- `src/components/SessionDetail.tsx`

### Statistics
- `src/components/Statistics.tsx`
- `src/store/sessions.ts` (stats calculation)

### Import/Export
- `src/components/ImportExport.tsx`
- `src/utils/helpers.ts`

### Type Safety
- `src/types/index.ts`
- `tsconfig.json`

### Styling
- `src/index.css`
- `tailwind.config.js`
- `postcss.config.js`

## 🎓 Suggested Reading Order

1. **Quick Overview** → PROJECT_SUMMARY.md (5 min)
2. **Setup & Usage** → QUICKSTART.md (10 min)
3. **Architecture** → ARCHITECTURE.md (15 min)
4. **Features** → README.md (10 min)
5. **Data Format** → CONVERSIONS.md (15 min)
6. **Code Exploration**:
   - Start: `src/main.tsx` → `src/components/App.tsx`
   - Then: `src/store/sessions.ts` (state logic)
   - Then: Individual components in `src/components/`
   - Finally: `src/utils/helpers.ts` (utilities)

## 📞 Support

For questions about:
- **Setup** → See QUICKSTART.md
- **Features** → See README.md
- **Architecture** → See ARCHITECTURE.md
- **Converting Data** → See CONVERSIONS.md
- **Code Details** → See inline comments and type definitions

---

**Last Updated**: 2026-12-12  
**Project Status**: ✅ Ready for Development  
**Version**: 0.1.0
