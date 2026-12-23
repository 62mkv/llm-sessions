# Repository Agent Instructions

- For every completed task, bump the application version, update `CHANGELOG.md`, and commit the task, including documentation-only tasks.
- Follow SemVer: use a patch bump for fixes and documentation-only changes, a minor bump for backward-compatible features, and a major bump for breaking changes.
- Keep the root package versions in `package.json` and `package-lock.json` synchronized. Use `npm version <patch|minor|major> --no-git-tag-version` to apply the bump.
- Add a concise changelog entry under the new version with the completion date; preserve existing history.
- Commit with a clear, descriptive message. Do not push unless requested.
