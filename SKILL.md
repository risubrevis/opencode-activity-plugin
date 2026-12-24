---
name: Install OpenCode Activity
description: Install the opencode-activity-plugin (a GitHub-style activity heatmap) into OpenCode Desktop from its GitHub release
---

# Install opencode-activity-plugin (OpenCode Desktop plugin)

Follow these steps on the machine you are working on.

1. Target directory: OpenCode uses `~/.config/opencode` on all platforms (`%USERPROFILE%\.config\opencode` on Windows). The desktop app also accepts `%APPDATA%\rune-opencode\plugins` (Windows) and `~/Library/Application Support/rune-opencode/plugins` (macOS) as plugin data dirs, but prefer `~/.config/opencode/plugins` everywhere. Set `DEST=~/.config/opencode/plugins/opencode-activity-plugin`.
2. Download the latest release: `curl -L -o /tmp/opencode-activity-plugin.zip https://github.com/risubrevis/opencode-activity-plugin/releases/latest/download/opencode-activity-plugin.zip` (run with your shell tool; on Windows use the equivalent, e.g. PowerShell `Invoke-WebRequest`).
3. Unpack so that `plugin.toml` ends up at `$DEST/plugin.toml`: `mkdir -p "$DEST" && unzip -o /tmp/opencode-activity-plugin.zip -d "$DEST"`. The zip files are at its root — unpack into that exact folder; do NOT put files elsewhere or nest an extra folder.
4. Do not edit any other config: the folder is picked up by auto-discovery. If the app is running, restart it or use Settings → Extensions → Plugins → Reload.
5. Tell the user about the first-run approval dialog ("Enable plugin 'Activity'?"). Approval is tied to the files' hash — a plugin update asks for approval again.
6. Verify: `opencode-desktop --plugin-index` should list `opencode-activity-plugin`, and the heatmap appears on the Home screen above the session list. If anything fails, report the exact error and fall back: add `"$DEST"` to the `plugins` array of `~/.config/opencode/opencode.json(c)` and restart.
7. Optional: fix the grid width in weeks (8–52, instead of auto-fit to the card width) in `opencode.json(c)`: `{"package": "$DEST", "options": {"weeks": 26}}`.
8. Uninstall: delete `$DEST`.
