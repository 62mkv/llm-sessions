# LLM Sessions Viewer - Architecture & Components

## Application Flow

```
┌─────────────────────────────────────────────────────────────┐
│                     LLM Sessions Viewer                      │
│                        (React App)                           │
└──────────────────────┬──────────────────────────────────────┘
                       │
        ┌──────────────┼──────────────┐
        │              │              │
        ▼              ▼              ▼
   ┌─────────┐  ┌────────────┐  ┌──────────┐
   │SearchBar│  │SessionList │  │SessionDtl│
   └────┬────┘  └────┬───────┘  └──────────┘
        │            │
        └────┬───────┘
             │
        ┌────▼────────────────┐
        │  Zustand Store      │
        │  (useSessionStore)  │
        └────┬────────────────┘
             │
        ┌────▼──────────────┐
        │  Local State:     │
        │ • sessions[]      │
        │ • filteredSessions│
        │ • stats          │
        │ • loading        │
        │ • error          │
        └───────────────────┘
```

## Component Hierarchy

```
App
├── Header
│   └── Title & Description
├── Main Content
│   ├── ErrorBanner
│   │   └── Error message display
│   ├── Controls
│   │   ├── SearchBar
│   │   │   └── Text input + search logic
│   │   └── View Toggle
│   │       ├── Sessions view
│   │       └── Statistics view
│   └── Grid Layout (3 columns)
│       ├── Left Panel (2 columns)
│       │   ├── SessionList (Sessions view)
│       │   │   └── SessionCard[] (clickable)
│       │   │       ├── Harness badge
│       │   │       ├── Preview text
│       │   │       ├── Message count
│       │   │       └── Metadata
│       │   └── Statistics (Stats view)
│       │       ├── StatCard[] (overview)
│       │       ├── Sessions by Harness
│       │       └── Tags cloud
│       └── Right Panel (1 column)
│           ├── SessionDetail
│           │   ├── Metadata display
│           │   ├── Message list
│           │   │   └── Message[] (with copy button)
│           │   └── Token info
│           └── ImportExport
│               ├── Import button
│               ├── Export button
│               └── Clear button
```

## State Management (Zustand Store)

```
useSessionStore {
  
  // State
  sessions: Session[]           // All imported sessions
  filteredSessions: Session[]   // Current search results
  stats: SessionStats | null    // Computed statistics
  loading: boolean              // Loading indicator
  error: string | null          // Error messages

  // Core Actions
  setSessions(sessions)         // Load sessions
  addSession(session)           // Add single session
  updateSession(session)        // Modify session
  deleteSession(id)             // Remove session

  // Search & Filter
  search(query: SearchQuery)    // Apply filters
  clearFilters()                // Reset to all

  // Error Handling
  setError(message)             // Set error
  setLoading(bool)              // Set loading state

  // Computed Stats
  SessionStats {
    totalSessions: number
    sessionsByHarness: Record<string, number>
    totalMessages: number
    avgMessagesPerSession: number
    oldestSession: number
    newestSession: number
    uniqueTags: string[]
  }
}
```

## Data Flow

```
User Action                 Component          Store              Computed
───────────                 ─────────          ─────              ────────

[Import File]  ──────▶  ImportExport ──▶ setSessions() ──▶  updateStats()
                                              │                  │
                                              ▼                  ▼
                                    sessions[] updated    stats calculated

[Search Text]  ──────▶  SearchBar ──────▶  search() ──────▶  filteredSessions[]
                                              │                  updated
                                              ▼
                                    Apply text filter

[Filter Query] ──────▶  SearchBar ──────▶  search() ──────▶  Apply filters
                                              │
                                              ▼
                        SessionList   filteredSessions[]
                        (re-renders)        updated

[Click Item]   ──────▶  SessionList ──────▶  Component state
                                              │
                                              ▼
                        SessionDetail  displays full session
```

## Component Features Matrix

```
Component          | Search | Filter | Display | Edit | Export
───────────────────┼────────┼────────┼─────────┼──────┼────────
SearchBar          |   ✓    |   ✓    |    -    |  -   |   -
SessionList        |   -    |   -    |    ✓    |  -   |   -
SessionDetail      |   -    |   -    |    ✓    |  -   |   ✓
Statistics         |   -    |   -    |    ✓    |  -   |   -
ImportExport       |   -    |   -    |    -    |  -   |   ✓
ErrorBanner        |   -    |   -    |    ✓    |  -   |   -
```

## Search Query Structure

```typescript
interface SearchQuery {
  text?: string              // Full-text search
  harness?: SessionHarness   // Filter by: claude-code, claude-desktop, codex, github-copilot, pi, opencode, other
  tags?: string[]            // Filter by: ["tag1", "tag2"]
  dateFrom?: number          // Filter: created after timestamp
  dateTo?: number            // Filter: created before timestamp
  sortBy?: 'created' | 'updated' | 'relevance'  // Sort field
  sortOrder?: 'asc' | 'desc' // Sort direction
}
```

## Session Type Hierarchy

```
Session
├── id: string (unique identifier)
├── title: string (display name)
├── harness: SessionHarness (claude-code | claude-desktop | codex | github-copilot | pi | opencode | other)
├── created: number (timestamp)
├── updated: number (timestamp)
├── messages: Message[]
│   ├── id: string
│   ├── role: 'user' | 'assistant'
│   ├── content: string
│   ├── timestamp: number
│   └── tokens?: { input?: number, output?: number }
└── metadata?: {
    ├── model?: string
    ├── temperature?: number
    ├── maxTokens?: number
    ├── tags?: string[]
    └── notes?: string
}
```

## File Organization by Feature

```
Search Feature:
├── src/components/SearchBar.tsx
├── src/store/sessions.ts (search method)
└── src/utils/helpers.ts (search helpers)

Display Feature:
├── src/components/SessionList.tsx
├── src/components/SessionDetail.tsx
└── src/utils/helpers.ts (formatDate, getSummary)

Statistics Feature:
├── src/components/Statistics.tsx
├── src/store/sessions.ts (stats calculation)
└── src/utils/helpers.ts (calculation helpers)

Import/Export Feature:
├── src/components/ImportExport.tsx
└── src/utils/helpers.ts (loadSessionsFromFiles, exportSessionsToJSON)

Styling:
├── src/index.css (Tailwind imports)
├── tailwind.config.js
└── postcss.config.js

Type Definitions:
├── src/types/index.ts
└── tsconfig.json
```

## Browser Storage & Persistence

```
Current Implementation:
├── SessionStore (Zustand) - In-memory only
│   └── Lost on page refresh
└── Local state (component level)

Future Enhancement Options:
├── Browser LocalStorage
│   └── Persists across sessions
├── IndexedDB
│   └── Larger capacity
└── Server Backend
    └── Cloud sync
```

## Error Handling Flow

```
Error Event              Handler              Display
───────────              ───────              ───────
                                                │
  Import fails  ──▶  handleImport() ──▶  setError() ──▶  ErrorBanner
                      catch block            │
                                      Store.error
                                             │
  Export fails  ──▶  handleExport() ──▶  setError() ──▶  Displays message
                      catch block            │
                                      Clears after 2s

  File parse    ──▶  loadSessions() ──▶  setError() ──▶  User sees error
  error               catch block            │            Can retry
```

## Component Props & Dependencies

```
App
├─ No props
└─ Uses: useSessionStore

SearchBar
├─ No props
└─ Uses: useSessionStore (search, clearFilters)

SessionList
├─ Props: onSelectSession, selectedId
└─ Uses: useSessionStore (filteredSessions)

SessionDetail
├─ Props: session, onClose
└─ Uses: Local state (copiedId)

Statistics
├─ No props
└─ Uses: useSessionStore (stats)

ImportExport
├─ No props
└─ Uses: useSessionStore (sessions, setSessions)

ErrorBanner
├─ No props
└─ Uses: useSessionStore (error, setError)
```

## Styling Approach

```
Technology: Tailwind CSS (Utility-first)

Color System:
├── Primary: Purple (purple-600, purple-100, purple-800)
├── Secondary: Green, Blue, Gray, Yellow
├── Neutral: Gray scale (gray-50 to gray-900)
└── Status: Green (success), Red (error), Yellow (warning)

Responsive: Mobile-first (lg: grid-cols-3 breakpoint)

Accessibility:
├── Focus states (focus:ring-2 focus:ring-purple-500)
├── Hover states (hover:bg-gray-50)
├── Semantic HTML
└── ARIA-friendly icons
```

---

This architecture provides a clean, maintainable structure that's easy to extend with new features or harnesses.
