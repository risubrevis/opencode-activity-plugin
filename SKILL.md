---
name: Install OpenCode Activity
description: Install or update the opencode-activity-plugin (a GitHub-style activity heatmap) for OpenCode Desktop, via the OpenCode CLI or its GitHub release
---

# Install or update opencode-activity-plugin (OpenCode Desktop plugin)

Follow these steps on the machine you are working on. They both install and update: re-running them over an existing installation replaces the files and updates the plugin.

1. **Preferred — OpenCode CLI.** If the `opencode` CLI is available, run:
   `opencode plugin add github:risubrevis/opencode-activity-plugin#main`
   This installs the plugin as a Git package with **automatic updates**: OpenCode re-checks on startup and every 24 hours, installs newer versions and reloads them; if a new version fails to load, the previous one keeps running. Then continue with steps 6–7 only. Uninstall later with `opencode plugin remove github:risubrevis/opencode-activity-plugin#main`.
2. **Release archive (no CLI needed).** Target directory: OpenCode uses `~/.config/opencode` on all platforms (`%USERPROFILE%\.config\opencode` on Windows). Prefer `~/.config/opencode/plugins`; set `DEST=~/.config/opencode/plugins/opencode-activity-plugin`.
3. Download the latest release: `curl -L -o /tmp/opencode-activity-plugin.zip https://github.com/risubrevis/opencode-activity-plugin/releases/latest/download/opencode-activity-plugin.zip` (on Windows use the equivalent, e.g. PowerShell `Invoke-WebRequest`).
4. Unpack so that `plugin.toml` ends up at `$DEST/plugin.toml`: `mkdir -p "$DEST" && unzip -o /tmp/opencode-activity-plugin.zip -d "$DEST"`. The zip files are at its root — unpack into that exact folder; do NOT put files elsewhere or nest an extra folder. `unzip -o` overwrites, so the same command also updates an existing installation in place.
5. Do not edit any other config: the folder is picked up by auto-discovery. If the app is running, restart it or use Settings → Extensions → Plugins → Reload.
6. Tell the user about the approval dialog: the app asks "Enable plugin 'Activity'?" on first run, and again after any update (the approval is tied to the files' SHA-256 hash). The same applies to CLI installs after each automatic update.
7. Verify: `opencode-desktop --plugin-index` should list `opencode-activity-plugin`, and the heatmap appears on the Home screen above the session list. If anything fails, report the exact error and fall back: add `"$DEST"` to the `plugins` array of `~/.config/opencode/opencode.json(c)` and restart.
8. Optional: fix the grid width in weeks (8–52, instead of auto-fit to the card width) in `opencode.json(c)`: `{"package": "$DEST", "options": {"weeks": 26}}`.
9. Uninstall: delete `$DEST` (archive install), or `opencode plugin remove github:risubrevis/opencode-activity-plugin#main` (CLI install).
