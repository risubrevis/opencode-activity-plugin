# Activity

GitHub-style activity heatmap of your OpenCode sessions, rendered on the OpenCode Desktop Home screen (`home.main` slot, above the session list). Targets the OpenCode Desktop plugin contract `1.22` (experimental API).

![Activity heatmap on the OpenCode Desktop Home screen](assets/screenshot_0.png)

## Features

- Activity heatmap of your sessions on the Home screen.
- Hover a day to see its session count; click it for a per-day breakdown grouped by project, with token and spend totals per day, per project and per session (spend shows only when model pricing is configured). A chat's totals cover its whole life and include the subagent sessions it spawned — the same spend OpenCode reports for that chat — and the open breakdown keeps refreshing itself while chats run. Chats that fail to load show `–` and stay out of the totals.
- Light and dark palettes (hue-140 green scale).
- Adaptive width: the grid always ends at the current week against the card's right edge — the number of visible weeks adapts between 8 and 52 to the available width.
- Localized (falls back to English).

## How activity is counted

- Sessions are taken from **all connected servers**.
- Subagent sessions (with a `parentId`) are excluded.
- A day counts the sessions **started** (created) that day. A session begun on an earlier day never appears on the days it was merely continued or opened.
- A day's breakdown shows those sessions with their **whole totals**: every token and cent the session spent over its whole life, with the subagent sessions it spawned summed in — the same total OpenCode reports inside the chat, with subagents followed recursively; a subagent tree deeper than three levels shows as failed (`–`) rather than a silently partial sum. Tokens count everything the sessions touched, cache reads included.
- Failures are never hidden: a chat row that failed to load shows an en dash (`–`) and counts toward no total; the day's total is marked `≈` with a tooltip when some chats failed to load, and shows `–` when none loaded. Numbers, currency and dates are formatted in the app language — local digits, separators and date order.
- The breakdown refreshes in the background while chats run (throttled to one refresh every couple of seconds), so a day opened during work keeps its numbers current.
- Sessions without a `created` timestamp never appear.
- Intensity levels: `0` none, `1` single session, `2` for 2–3, `3` for 4–5, `4` for 6 or more.

## Install

### Via the OpenCode CLI (recommended)

```sh
opencode plugin add github:risubrevis/opencode-activity-plugin#main
```

Installs the plugin as a Git package with **automatic updates**: OpenCode re-checks on startup and every 24 hours, installs newer versions and reloads them; if a new version fails to load, the previous one keeps running. Manage manually with `opencode plugin check` and `opencode plugin update`.

### From the release archive

OpenCode Desktop auto-discovers plugins in `~/.config/opencode/plugins/`. Download the latest archive and unpack it so the files sit directly in `~/.config/opencode/plugins/opencode-activity-plugin/` — `plugin.toml` must be at the root of that folder:

```sh
mkdir -p ~/.config/opencode/plugins/opencode-activity-plugin
curl -L https://github.com/risubrevis/opencode-activity-plugin/releases/latest/download/opencode-activity-plugin.zip -o /tmp/opencode-activity-plugin.zip
unzip -o /tmp/opencode-activity-plugin.zip -d ~/.config/opencode/plugins/opencode-activity-plugin
```

On first run the app shows an approval dialog ("Enable plugin?"); the approval is tied to the SHA-256 of the plugin files, so a plugin update asks again. Installed plugins can be toggled or reloaded under Settings → Extensions → Plugins.

### Via your AI agent

The lazy way — paste this into your OpenCode session:

> Install the opencode-activity-plugin for OpenCode Desktop. Fetch and follow https://github.com/risubrevis/opencode-activity-plugin/blob/main/SKILL.md

`SKILL.md` is a self-contained instruction file that any OpenCode agent can fetch and follow.

### From source (development)

Clone the repository, then either run it for a one-off session:

```sh
opencode-desktop --plugin-dir /path/to/opencode-activity-plugin
```

or register it globally by adding the path to the `plugins` array in `~/.config/opencode/opencode.json(c)`:

```jsonc
{ "plugins": ["/abs/path/to/opencode-activity-plugin"] }
```

There is no build step: the app strips TypeScript types from `init.ts` itself. Useful commands:

- hot reload during development: `opencode-desktop --plugin-dir /path/to/opencode-activity-plugin --plugin-hot`
- inspect loaded plugins: `opencode-desktop --plugin-index`

## Updating

- **CLI installs** update automatically: checked on startup and every 24 hours, then installed and reloaded. A new version that fails to load never breaks the plugin — the previous one keeps running. `opencode plugin check` and `opencode plugin update` control it manually.
- **Archive installs**: re-run the unpack commands from the section above — `unzip -o` overwrites the files in place — then reload (Settings → Extensions → Plugins → Reload or an app restart).
- After any update the app asks to enable the plugin once more — the approval is tied to the SHA-256 of the plugin files, so a changed plugin re-confirms. One click per update.
- Or just ask your agent — the same instructions cover updates:

> Update the opencode-activity-plugin for OpenCode Desktop. Fetch and follow https://github.com/risubrevis/opencode-activity-plugin/blob/main/SKILL.md

## Options

`weeks` — fixed grid length, an integer between 8 and 52. When the option is not set, the plugin adapts the number of weeks (8–52, defaulting to 52) to the measured available width of the card. The `home.main` slot does not report its width, so the plugin measures it from canvas pointer events; until the first measurement the grid is drawn at 52 weeks.

```jsonc
{
  "plugins": [
    { "package": "/abs/path/to/opencode-activity-plugin", "options": { "weeks": 26 } }
  ]
}
```

## Uninstall

CLI install: `opencode plugin remove github:risubrevis/opencode-activity-plugin#main`. Archive install: delete `~/.config/opencode/plugins/opencode-activity-plugin/` (or, for a source install, remove the entry from the `plugins` array in `~/.config/opencode/opencode.json(c)`), and disable the plugin under Settings → Extensions → Plugins.

## Localization

Locale catalogs live in `locales/*.json` — one for every UI language OpenCode Desktop ships (64 locales, including RTL languages such as Arabic, Hebrew, Persian and Urdu). The language is selected automatically from the app language via I18n, falling back to English. Month and weekday abbreviations come from CLDR; to regenerate the catalogs after editing the UI strings run `node scripts/gen-locales.mjs`.

## License

[MIT](LICENSE)
