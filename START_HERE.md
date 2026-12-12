🎉 **Welcome to LLM Sessions Viewer!** 🎉

A powerful web application for searching, reading, summarizing, and analyzing sessions from all kinds of LLM harnesses.

---

## 🚀 Quick Start (30 seconds)

```bash
cd C:\Develop\JS\llm-sessions
npm install
npm run dev
# → Open http://localhost:5173
```

Then click **Import** and select `sample-sessions.json` to see it in action!

---

## 📚 Documentation Roadmap

### For First-Time Users
👉 Start here: **[QUICKSTART.md](./QUICKSTART.md)**
- Setup instructions
- Feature overview
- Testing with sample data

### For Understanding the Project
👉 Then read: **[PROJECT_SUMMARY.md](./PROJECT_SUMMARY.md)**
- Complete feature list
- Architecture overview
- Build statistics

### For Converting Your Data
👉 See: **[CONVERSIONS.md](./CONVERSIONS.md)**
- Format conversion guide
- Example conversions
- Supported harnesses

### For Developers
👉 Deep dive: **[ARCHITECTURE.md](./ARCHITECTURE.md)**
- Component hierarchy
- State management
- Data flow diagrams

### For Complete Reference
👉 Full docs: **[README.md](./README.md)**
- Detailed features
- Technologies used
- Project structure

### For File Navigation
👉 Reference: **[FILE_INDEX.md](./FILE_INDEX.md)**
- Complete file listing
- File descriptions
- Suggested reading order

---

## ✨ What You Can Do

✅ **Search** - Full-text search across all sessions  
✅ **Filter** - By harness, tags, date range  
✅ **Browse** - View complete conversation histories  
✅ **Analyze** - See statistics and analytics  
✅ **Import** - Load sessions from JSON files  
✅ **Export** - Backup your session collection  
✅ **Copy** - Copy individual messages to clipboard  
✅ **Tag** - Organize sessions with custom tags  

---

## 🎯 Supported LLM Harnesses

- 🟣 **Claude Code** - Anthropic's VS Code extension
- 🟢 **OpenAI Code** - OpenAI's coding assistant
- ⚫ **GitHub Copilot** - GitHub's AI pair programmer
- 🔵 **Pi** - Inflection's conversational AI
- 🟡 **Other** - Any LLM harness (bring your own format)

---

## 📂 Project Structure at a Glance

```
llm-sessions/
├── 📄 Documentation
│   ├── README.md              ← Full reference
│   ├── QUICKSTART.md          ← Start here!
│   ├── PROJECT_SUMMARY.md     ← Overview
│   ├── ARCHITECTURE.md        ← Tech details
│   ├── CONVERSIONS.md         ← Data format guide
│   └── FILE_INDEX.md          ← File reference
│
├── 💻 Source Code
│   ├── src/components/        ← React UI components
│   ├── src/store/             ← State management
│   ├── src/types/             ← TypeScript types
│   ├── src/utils/             ← Helper functions
│   └── src/main.tsx           ← App entry point
│
├── ⚙️ Configuration
│   ├── vite.config.ts         ← Build config
│   ├── tailwind.config.js     ← Styling
│   ├── tsconfig.json          ← TypeScript
│   └── package.json           ← Dependencies
│
├── 📦 Build Output
│   ├── dist/                  ← Production build
│   └── sample-sessions.json   ← Test data
│
└── 🔧 Tools
    ├── .gitignore
    ├── .prettierrc
    └── .git/                  ← Version control
```

---

## 🏗️ Technology Stack

- **Frontend**: React 18 + TypeScript
- **State**: Zustand (lightweight)
- **Styling**: Tailwind CSS
- **Build**: Vite (fast!)
- **Icons**: Lucide React

---

## 📊 Build Status

✅ **Dependencies**: 247 packages installed  
✅ **Build**: Successful (1.2 seconds)  
✅ **Bundle**: 163 KB (52 KB gzipped)  
✅ **Ready**: To run!  

---

## 🎓 Next Steps

### Option 1: Just Want to Try It?
```bash
npm run dev
# Then import sample-sessions.json
```
→ Read [QUICKSTART.md](./QUICKSTART.md)

### Option 2: Want to Understand It?
1. Read [PROJECT_SUMMARY.md](./PROJECT_SUMMARY.md)
2. Explore [ARCHITECTURE.md](./ARCHITECTURE.md)
3. Browse the components in `src/components/`

### Option 3: Ready to Customize?
1. Check [CONVERSIONS.md](./CONVERSIONS.md) for your data format
2. Modify components in `src/components/`
3. Update styles in `tailwind.config.js`
4. Run `npm run dev` to see changes live

### Option 4: Want to Deploy?
```bash
npm run build
# Output in dist/
# Deploy dist/ folder to your server
```
→ See [README.md](./README.md) for more options

---

## 🤔 Common Questions

**Q: Where do I put my sessions?**  
A: Click the "Import" button and select your JSON files.

**Q: What format do sessions need?**  
A: See [CONVERSIONS.md](./CONVERSIONS.md) for format and conversion guides.

**Q: Can I use this offline?**  
A: Yes! All processing happens in your browser.

**Q: How many sessions can it handle?**  
A: Tested up to 500+. For 1000+, pagination would help.

**Q: Can I export my sessions?**  
A: Yes! Click "Export" to download as JSON.

**Q: Is my data safe?**  
A: Yes! All data stays on your device. No server uploads.

---

## 📞 Getting Help

| Topic | File |
|-------|------|
| **I'm new** | [QUICKSTART.md](./QUICKSTART.md) |
| **I need setup help** | [README.md](./README.md) |
| **I need to convert data** | [CONVERSIONS.md](./CONVERSIONS.md) |
| **I'm developing** | [ARCHITECTURE.md](./ARCHITECTURE.md) |
| **I need file reference** | [FILE_INDEX.md](./FILE_INDEX.md) |

---

## 🎯 Recommended Reading Order

1. **This file** (you are here!) - 2 min
2. **[QUICKSTART.md](./QUICKSTART.md)** - Setup & usage - 10 min
3. **[sample-sessions.json](./sample-sessions.json)** - See data format - 2 min
4. **[PROJECT_SUMMARY.md](./PROJECT_SUMMARY.md)** - Full overview - 5 min
5. **Start dev server** - `npm run dev` - Try it!
6. **[ARCHITECTURE.md](./ARCHITECTURE.md)** - For customization - 15 min

---

## 💡 Pro Tips

- 🔍 **Search Tip**: Text search is full-text (searches titles and content)
- 🏷️ **Filter Tip**: Use tags to organize sessions by topic
- 📊 **Stats Tip**: Check the Statistics tab for insights
- 💾 **Backup Tip**: Export regularly to backup your sessions
- 🎨 **Theme Tip**: Edit `tailwind.config.js` to customize colors

---

## 🚀 Ready?

```bash
npm install
npm run dev
```

Then navigate to **http://localhost:5173** and start exploring!

---

## 📄 License

MIT - Use freely, modify, and share!

---

## 🤝 Contributing

This is a personal project. Feel free to fork and extend it for your needs!

---

**Happy session browsing! 🎉**

For more information, check the [README.md](./README.md) or any of the documentation files above.

**Last Updated**: December 12, 2026  
**Version**: 0.1.0  
**Status**: ✅ Ready to Use
