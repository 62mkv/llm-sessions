# Session Conversion Guide

This document explains how to export sessions from different LLM harnesses and convert them to the LLM Sessions Viewer format.

## Supported Harnesses

### Claude Code (CLI and VS Code Extension)
Claude Code stores session transcripts in JSONL files under:
```
~/.claude/projects/<project>/*.jsonl
```

The CLI and VS Code extension use this shared project store; there is no separate
VS Code-only session directory to import. The viewer discovers these files directly.

### Claude Desktop
Claude Desktop stores agent-mode conversation transcripts in nested JSONL files under:
```
%LOCALAPPDATA%\Claude-Data\<profile>\local-agent-mode-sessions\
```
The viewer reads conversation transcripts with the existing Claude JSONL format parser and skips
the accompanying `audit.jsonl` logs to avoid duplicate sessions. This is read-only and does not
modify Claude Desktop data.

### GitHub Copilot
Copilot stores session data in:
```
~/.config/GitHub Copilot/logs/
```

**Format**: Log files with JSON
**Conversion**: Requires parsing from logs

### OpenAI Codex CLI
Session JSONL files are stored in:
```
~/.codex/sessions/
```

The viewer reads these files directly.

### Pi
Pi sessions are typically accessed via web interface.
**Export**: Use browser DevTools or API export

## Conversion Scripts

### Generic JSON Converter

If your harness exports JSON with messages, use this template:

```javascript
// converter.js
const fs = require('fs');

function convertSessionFormat(input) {
  return {
    id: input.id || `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    title: input.title || input.name || 'Untitled Session',
    harness: input.harness || 'other',
    created: input.created || input.timestamp || Date.now(),
    updated: input.updated || Date.now(),
    messages: (input.messages || []).map((msg, i) => ({
      id: msg.id || `msg-${i}`,
      role: msg.role || 'user',
      content: msg.content || msg.text || msg.message || '',
      timestamp: msg.timestamp || Date.now(),
      tokens: msg.tokens || { input: 0, output: 0 }
    })),
    metadata: {
      model: input.model || 'unknown',
      temperature: input.temperature,
      maxTokens: input.maxTokens,
      tags: input.tags || [],
      notes: input.notes || ''
    }
  };
}

// Usage
const rawSession = JSON.parse(fs.readFileSync('input.json', 'utf-8'));
const converted = convertSessionFormat(rawSession);
console.log(JSON.stringify(converted, null, 2));
```

### Batch Conversion

```bash
#!/bin/bash
# convert-all.sh

mkdir -p converted

for file in raw-sessions/*.json; do
  node converter.js < "$file" > "converted/$(basename "$file")"
done

# Combine all into one file
echo "[" > combined.json
first=true
for file in converted/*.json; do
  if [ "$first" = true ]; then
    first=false
  else
    echo "," >> combined.json
  fi
  cat "$file" >> combined.json
done
echo "]" >> combined.json
```

## Field Mapping by Harness

### Claude Code Sessions
```
Claude Field          → LLM Sessions Field
id                    → id
title                 → title
messages[]            → messages[]
  role                → role
  text                → content
  created_at          → timestamp
tokens                → tokens
model                 → metadata.model
temperature           → metadata.temperature
```

### GitHub Copilot
```
Copilot Field         → LLM Sessions Field
sessionId             → id
name                  → title
entries[]             → messages[]
  role                → role
  code/message        → content
  timestamp           → timestamp
selectedModel         → metadata.model
```

### OpenAI Completion Format
```
OpenAI Field          → LLM Sessions Field
id                    → id
(derived)             → title (from first message preview)
messages[]            → messages[]
  role                → role
  content             → content
  (derived)           → timestamp
usage                 → tokens
                        input: completion_tokens_details.input_tokens
                        output: completion_tokens_details.output_tokens
```

## Example Conversions

### From Claude JSON
```json
Input:
{
  "sessionId": "sess-123",
  "title": "React Question",
  "messages": [
    {"role": "user", "text": "How does hooks work?", "createdAt": 1702500000000},
    {"role": "assistant", "text": "Hooks are...", "createdAt": 1702500010000}
  ],
  "model": "claude-3-sonnet"
}

Output (after conversion):
{
  "id": "sess-123",
  "title": "React Question",
  "harness": "claude-code",
  "created": 1702500000000,
  "updated": 1702500010000,
  "messages": [
    {
      "id": "msg-0",
      "role": "user",
      "content": "How does hooks work?",
      "timestamp": 1702500000000
    },
    {
      "id": "msg-1",
      "role": "assistant",
      "content": "Hooks are...",
      "timestamp": 1702500010000
    }
  ],
  "metadata": {
    "model": "claude-3-sonnet"
  }
}
```

### From OpenAI Completion Response
```json
Input:
{
  "id": "chatcmpl-123",
  "messages": [
    {"role": "user", "content": "Explain TypeScript"},
    {"role": "assistant", "content": "TypeScript is..."}
  ],
  "usage": {"prompt_tokens": 20, "completion_tokens": 100}
}

Output (after conversion):
{
  "id": "chatcmpl-123",
  "title": "Explain TypeScript",
  "harness": "other",
  "created": [current timestamp],
  "updated": [current timestamp],
  "messages": [
    {
      "id": "msg-0",
      "role": "user",
      "content": "Explain TypeScript",
      "timestamp": [current timestamp],
      "tokens": {"input": 20, "output": 0}
    },
    {
      "id": "msg-1",
      "role": "assistant",
      "content": "TypeScript is...",
      "timestamp": [current timestamp],
      "tokens": {"input": 0, "output": 100}
    }
  ],
  "metadata": {
    "model": "gpt-4"
  }
}
```

## Tips for Conversion

1. **Missing IDs** - Generate using `session-${Date.now()}-${Math.random()}`
2. **Timestamps** - Use `Date.now()` if not available
3. **Role Normalization** - Ensure roles are either 'user' or 'assistant'
4. **Content Type** - If content is an object, stringify it
5. **Tokens** - If unavailable, use `{input: 0, output: 0}`
6. **Validation** - Run through schema validator before importing

## Validation Schema

Before importing, validate your JSON:

```javascript
const schema = {
  id: 'string',
  title: 'string',
  harness: 'string',
  created: 'number',
  updated: 'number',
  messages: [{
    id: 'string',
    role: 'string', // 'user' or 'assistant'
    content: 'string',
    timestamp: 'number',
    tokens: {
      input: 'number',
      output: 'number',
      reasoning: 'number',
      cacheRead: 'number',
      cacheWrite: 'number'
    }
  }],
  metadata: {
    model: 'string',
    temperature: 'number',
    maxTokens: 'number',
    tags: ['string'],
    notes: 'string'
  }
};
```

## Troubleshooting

**Issue**: "Invalid JSON" error
- Check file encoding (UTF-8)
- Validate with JSONLint.com

**Issue**: Sessions not appearing
- Verify harness is in supported list
- Check message array isn't empty
- Ensure timestamp is a valid number

**Issue**: Tokens missing
- This is optional - leave as `{input: 0, output: 0}`
- Some harnesses don't track tokens

---

For more help, see the main [README.md](./README.md) or [QUICKSTART.md](./QUICKSTART.md)
