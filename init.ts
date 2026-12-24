import plugin from "@opencode/plugin";
import ui from "@opencode/ui";

// ---- Local minimal types (no type imports) ----

interface Session {
  id: string;
  title: string;
  serverId: string;
  directory: string;
  created?: number;
  parentId?: string;
}

interface DayEntry {
  key: string;
  date: Date;
  count: number;
  sessions: { id: string; title: string; serverId: string; directory: string }[];
}

interface CanvasOp {
  kind: "rect";
  rect: [number, number, number, number];
  radius: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

// Only the pointer fields the handlers actually read.
interface PointerEvt {
  nx: number;
  ny: number;
  inside?: boolean;
  width?: number;
  button?: string;
}

interface HostSignal {
  Connect(cb: () => void): void;
}

interface LocalSignal {
  Fire(): void;
  Version(): number;
  Connect(cb: () => void): void;
}

interface SessionsService {
  List(options?: { server?: string; directory?: string }): Session[];
  Changed: HostSignal;
}

interface ServerService {
  RequestAsync(
    method: string,
    path: string,
    body?: unknown,
    options?: { server?: string },
  ): Promise<{ ok: boolean; status: number; json?: any }>;
}

interface StoreValue<T> {
  Get(): T;
  Set(value: T): void;
}

interface StoreService {
  Value<T>(name: string, defaultValue: T): StoreValue<T>;
}

interface ThemeService {
  Changed: HostSignal;
}

interface I18nService {
  T(key: string, params?: Record<string, string | number>): string;
  Changed: HostSignal;
}

// The three view members the slot render actually uses.
type UiNodeLike = unknown;

interface View {
  dark: boolean;
  Handler: (cb: (e: PointerEvt) => void) => (e: PointerEvt) => void;
  Memo: (key: string, version: string | number, build: () => UiNodeLike) => UiNodeLike;
}

interface CanvasHandlers {
  onPointerMove: (e: PointerEvt) => void;
  onPointerDown: (e: PointerEvt) => void;
  onPointerUp: (e: PointerEvt) => void;
}

interface WindowCtx {
  GetService(name: string): unknown;
  CreateSignal(): LocalSignal;
  options: Record<string, unknown>;
  AddSlot(spec: {
    id: string;
    at: string;
    order?: number;
    render: (view: View, props: { server?: string; directory?: string }) => unknown;
  }): void;
}

type I18nFn = (key: string, params?: Record<string, string | number>) => string;

// ---- Layout constants and palettes ----

const CELL = 13;
const GAP = 3;
const STEP = CELL + GAP;
const RADIUS = 2;
// Detail session rows per project group before a "+N" collapse.
const MAX_GROUP_ROWS = 6;
// Projects are capped like session rows; hidden ones collapse into "+N…".
const MAX_GROUPS = 6;
// Fixed width of the tokens and cost table columns, in points.
const STAT_COL_W = 64;
// Page-walk safety valve per session (200 assistant messages a page).
const MAX_PAGES = 10;
// Detail cache bound; stale-generation entries are swept past it.
const DETAIL_CACHE_MAX = 128;
const MIN_WEEKS = 8;
const MAX_WEEKS = 52;
// Weekday-label column width.
const LABEL_W = 30;

const LIGHT_SCALE = ["#B3E6C4", "#6CD48F", "#2EB85C", "#1B7E3C"];
const DARK_SCALE = ["#246038", "#2E8A4D", "#37BE64", "#5CD685"];
// The hex conversion runs once at module load instead of per cell.
const LIGHT_HEX = LIGHT_SCALE.map((c) => ui.hex(c));
const DARK_HEX = DARK_SCALE.map((c) => ui.hex(c));

const CARD_STYLE = Object.freeze({
  direction: "col",
  gap: 10,
  w: "full",
  maxW: 900,
  pad: 14,
  fill: "surface-1",
  border: "border-weak",
  borderWidth: 1,
  radius: 8,
});
const TITLE_STYLE = Object.freeze({ size: 12, weight: "semibold", color: "text-strong" });
const LEGEND_STYLE = Object.freeze({ size: 9, color: "text-weaker" });
const DAY_LABEL_STYLE = Object.freeze({ size: 9, color: "text-weaker", textAlign: "end", truncate: true });
const MONTH_STYLE = Object.freeze({ size: 9, color: "text-weaker", noWrap: true, truncate: true });
const INFO_STYLE = Object.freeze({ size: 10, color: "text-weak" });
const EMPTY_STYLE = Object.freeze({ size: 11, color: "text-weak" });
const SESSION_ROW_STYLE = Object.freeze({ size: 11, color: "text-weak", noWrap: true, truncate: true });
const DETAIL_TITLE_STYLE = Object.freeze({ size: 11, weight: "semibold" });
const TOTAL_STYLE = Object.freeze({ size: 11, weight: "semibold", color: "text-base" });
const PROJECT_STYLE = Object.freeze({ size: 11, weight: "medium", truncate: true });
// Stat cells of the per-project tables: fixed-width centered tabular
// columns, so chat names and numbers line up across every row.
const HEADER_STAT_STYLE = Object.freeze({ size: 10, weight: "medium", color: "text-base", textAlign: "center", tabular: true });
const CELL_STAT_STYLE = Object.freeze({ size: 10, color: "text-weaker", textAlign: "center", tabular: true });
const LEGEND_BOX_STYLE = Object.freeze({ w: 10, h: 10, radius: 2 });

// ---- Small helpers ----

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function keyOf(d: Date): string {
  return String(d.getFullYear()) + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
}

function clampWeeks(n: number): number {
  return Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, n));
}

// Weeks to show: an explicit `weeks` option is fixed; otherwise the grid
// adapts to the width the canvas reports (clamped 8..52). Until the first
// pointer event measures the real width, default to a wide year so the
// grid already fills the card on first paint.
function weeksFor(measured: number | null, options: Record<string, unknown>): number {
  const raw = options.weeks;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return clampWeeks(Math.round(raw));
  }
  return measured !== null ? clampWeeks(measured) : MAX_WEEKS;
}

// Same thresholds as the old widget: 0 / 1 / 2-3 / 4-5 / 6+
function levelOf(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 5) return 3;
  return 4;
}

function levelColor(level: number, dark: boolean): string {
  if (level <= 0) return "border-weak";
  return (dark ? DARK_HEX : LIGHT_HEX)[level - 1];
}

function formatDate(date: Date, T: I18nFn): string {
  return T("wd." + date.getDay()) + ", " + date.getDate() + " " + T("mo." + date.getMonth()) + " " + date.getFullYear();
}

// A JSON field that is not a finite number reads as 0.
function numberOrZero(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

// 1234567 → "1.2M", 12345 → "12.3K", else the plain integer. The M
// branch starts just below 1M so a value like 999,970 renders "1.0M"
// instead of "1000.0K".
function formatTokens(n: number): string {
  if (n >= 999_950) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}

// Escalating precision: cents for typical amounts, then three, then
// four decimals so a tiny-but-nonzero cost never rounds to "$0.000".
function formatCost(c: number): string {
  if (c >= 0.01) return c.toFixed(2);
  if (c >= 0.001) return c.toFixed(3);
  return c.toFixed(4);
}

// Money suffix of a stat; a zero cost (no pricing/free model) shows nothing.
function moneyPart(c: number): string {
  return c > 0 ? " · $" + formatCost(c) : "";
}

// Cost cell text: "$1.23", or "" when nothing was priced.
function costText(c: number): string {
  return c > 0 ? "$" + formatCost(c) : "";
}

function statText(tokens: number, cost: number): string {
  return formatTokens(tokens) + moneyPart(cost);
}

// Last "/"-separated segment of a project directory ("?" when empty).
function projectLabel(directory: string): string {
  if (!directory) return "?";
  const i = directory.lastIndexOf("/");
  return i >= 0 ? directory.slice(i + 1) : directory;
}

// ---- Metric ----

function addActivity(days: Map<string, DayEntry>, key: string, date: Date, s: Session): void {
  let entry = days.get(key);
  if (!entry) {
    entry = { key, date, count: 0, sessions: [] };
    days.set(key, entry);
  }
  entry.count++;
  entry.sessions.push({ id: s.id, title: s.title, serverId: s.serverId, directory: s.directory });
}

// Builds one entry per day a session was STARTED on. Trusts its input:
// only user sessions arrive here (the parent-id filter runs once, where
// the cache is built). A session begun on an earlier day never appears on
// the days it was merely continued or opened — that keeps a day's list and
// its heatmap cell to "chats started that day" (and stops zero-activity
// strays from cluttering the picture). Returns the created-day keys for
// the per-render summary count.
function collectDays(userSessions: Session[]): { days: Map<string, DayEntry>; createdKeys: string[] } {
  const days = new Map<string, DayEntry>();
  const createdKeys: string[] = [];
  for (const s of userSessions) {
    if (typeof s.created !== "number") continue;
    const date = new Date(s.created);
    const ck = keyOf(date);
    createdKeys.push(ck);
    addActivity(days, ck, date, s);
  }
  return { days, createdKeys };
}

function buildGrid(
  days: Map<string, DayEntry>,
  start: Date,
  today: Date,
  weeks: number,
): (DayEntry | null)[] {
  const grid: (DayEntry | null)[] = [];
  const cursor = new Date(start);
  for (let i = 0; i < weeks * 7; i++) {
    if (cursor.getTime() <= today.getTime()) {
      const key = keyOf(cursor);
      grid.push(days.get(key) ?? { key, date: new Date(cursor), count: 0, sessions: [] });
    } else {
      grid.push(null); // future days are not drawn
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return grid;
}

function findDay(grid: (DayEntry | null)[], key: string): DayEntry | undefined {
  for (const e of grid) {
    if (e && e.key === key) return e;
  }
  return undefined;
}

function activeDaysInRange(grid: (DayEntry | null)[]): number {
  let n = 0;
  for (const e of grid) {
    if (e && e.count > 0) n++;
  }
  return n;
}

function longestStreak(grid: (DayEntry | null)[]): number {
  let best = 0;
  let run = 0;
  for (const e of grid) {
    if (e && e.count > 0) {
      run++;
      if (run > best) best = run;
    } else {
      run = 0;
    }
  }
  return best;
}

function monthSegments(start: Date, weeks: number): { month: number; cols: number }[] {
  const segments: { month: number; cols: number }[] = [];
  let month = start.getMonth();
  let cols = 0;
  const cursor = new Date(start);
  for (let c = 0; c < weeks; c++) {
    if (c > 0 && cursor.getMonth() !== month) {
      segments.push({ month, cols });
      month = cursor.getMonth();
      cols = 0;
    }
    cols++;
    cursor.setDate(cursor.getDate() + 7);
  }
  segments.push({ month, cols });
  return segments;
}

// ---- Canvas ----

function cellIndex(e: PointerEvt, weeks: number, lastIdx: number): number {
  // `inside` is documented for surfaces with fitted image content; on a bare
  // canvas it may be undefined, so only an explicit false means "outside".
  if (e.inside === false) return -1;
  const col = Math.floor((e.nx * (weeks * STEP - GAP)) / STEP);
  const row = Math.floor((e.ny * (7 * STEP - GAP)) / STEP);
  if (col < 0 || col >= weeks || row < 0 || row >= 7) return -1;
  const idx = col * 7 + row;
  return idx <= lastIdx ? idx : -1; // future days do not react
}

function buildShapes(
  grid: (DayEntry | null)[],
  hoverKey: string | null,
  selectedKey: string | null,
  dark: boolean,
): CanvasOp[] {
  const shapes: CanvasOp[] = [];
  for (let i = 0; i < grid.length; i++) {
    const entry = grid[i];
    if (!entry) continue;
    const op: CanvasOp = {
      kind: "rect",
      rect: [Math.floor(i / 7) * STEP, (i % 7) * STEP, CELL, CELL],
      radius: RADIUS,
      fill: levelColor(levelOf(entry.count), dark),
    };
    if (entry.key === selectedKey) {
      op.stroke = "text-base";
      op.strokeWidth = 2;
    } else if (entry.key === hoverKey) {
      op.stroke = "text-base";
      op.strokeWidth = 1.5;
    }
    shapes.push(op);
  }
  return shapes;
}

// ---- Window ----

export default plugin.defineWindow((ctx: WindowCtx) => {
  const sessions = ctx.GetService("Sessions") as SessionsService;
  const theme = ctx.GetService("Theme") as ThemeService;
  const i18n = ctx.GetService("I18n") as I18nService;
  const server = ctx.GetService("Server") as ServerService;
  const store = ctx.GetService("Store") as StoreService;
  const changed = ctx.CreateSignal();
  const options = ctx.options;

  // ---- Widget state (per window instance, not module scope) ----

  let hoverKey: string | null = null;
  let selectedKey: string | null = null;
  // Weeks derived from the canvas's measured width. Seeded from the last
  // session's measurement so the very first paint is already the right
  // size — without this the grid draws at the wide default and looks
  // squashed until the first pointer event measures the real width.
  const weeksStore = store.Value<number | null>("weeks", null);
  let measuredWeeks: number | null = weeksStore.Get();

  // Expensive session data, rebuilt only when the generation moves: every
  // hover change re-renders but must not re-list and re-bucket sessions.
  let dataGeneration = 0;
  let dataCache: {
    generation: number;
    sessionCount: number;
    days: Map<string, DayEntry>;
    createdKeys: string[];
  } | null = null;

  theme.Changed.Connect(() => changed.Fire());
  i18n.Changed.Connect(() => changed.Fire());
  sessions.Changed.Connect(() => {
    dataGeneration++;
    changed.Fire();
  });

  // ---- Day detail (async aggregate; per window instance) ----

  interface SessionStat {
    id: string;
    title: string;
    tokens: number;
    cost: number;
    // The per-day fetch failed (offline server, non-2xx, bad body): the
    // row renders an en dash instead of a confident zero, and the
    // detail is never cached.
    failed: boolean;
  }
  interface ProjectGroup {
    directory: string;
    rows: SessionStat[];
    tokens: number;
    cost: number;
  }
  interface DayDetail {
    day: string;
    attempt: number;
    tag: "loading" | "ready";
    groups: ProjectGroup[];
    tokens: number;
    cost: number;
  }

  // The detail currently shown; null when no day is selected. Cleared on
  // deselect, never reset by data changes (the open detail stays visible
  // until the user picks another day; its cache entry just goes stale).
  let dayDetail: DayDetail | null = null;
  // Monotonic counter for stale-response guards.
  let detailAttempt = 0;
  // Ready details, keyed by day; `gen` is checked against dataGeneration on
  // lookup, stale entries are swept lazily on insert.
  const detailCache = new Map<string, { gen: number; detail: DayDetail }>();

  const startDayDetail = (dayKey: string, daySessions: DayEntry["sessions"]) => {
    const cached = detailCache.get(dayKey);
    const attempt = ++detailAttempt;
    if (cached) {
      // Stale-while-revalidate: show the cached detail at once — good
      // enough for a click — and refresh it in the background. The stale
      // detail is re-stamped with the new attempt so the guard accepts
      // the refreshed result when it lands.
      dayDetail = { ...cached.detail, attempt };
      if (cached.gen === dataGeneration) return;
      task.spawn(() => loadDayDetail(dayKey, daySessions, attempt));
      return;
    }
    dayDetail = { day: dayKey, attempt, tag: "loading", groups: [], tokens: 0, cost: 0 };
    task.spawn(() => loadDayDetail(dayKey, daySessions, attempt));
  };

  // One session's per-day usage. The message endpoint answers
  // { data, cursor }, pages newest-first (200 per page max), and
  // assistant messages carry time: { created, ... }, tokens and cost.
  // Pages within a session are sequential (the cursor chains); the
  // caller fetches sessions in parallel.
  const sumSessionDayUsage = async (
    s: DayEntry["sessions"][number],
    dayStartMs: number,
    dayEndMs: number,
  ): Promise<{ tokens: number; cost: number; failed: boolean }> => {
    let tokens = 0;
    let cost = 0;
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      let path =
        "/api/session/" + encodeURIComponent(s.id) +
        "/message?type=assistant&limit=200";
      if (cursor !== undefined) path += "&cursor=" + encodeURIComponent(cursor);
      let res;
      try {
        res = await server.RequestAsync("GET", path, undefined, { server: s.serverId });
      } catch {
        return { tokens, cost, failed: true }; // offline server etc.
      }
      const body = res.ok ? res.json : null;
      const msgs =
        body && typeof body === "object" && Array.isArray(body.data) ? body.data : null;
      if (!msgs) return { tokens, cost, failed: true };
      let dayPassed = false;
      for (const m of msgs) {
        if (!m || m.type !== "assistant") continue;
        const t = m.time && typeof m.time.created === "number" ? m.time.created : undefined;
        if (t === undefined) continue;
        if (t >= dayEndMs) continue; // newer than the day — keep paging
        if (t < dayStartMs) {
          dayPassed = true; // listing is desc: the day is behind us
          continue;
        }
        const tk = m.tokens;
        if (tk && typeof tk === "object") {
          tokens += numberOrZero(tk.input) + numberOrZero(tk.output) + numberOrZero(tk.reasoning) +
            numberOrZero(tk.cache?.read) + numberOrZero(tk.cache?.write);
        }
        if (typeof m.cost === "number") cost += numberOrZero(m.cost);
      }
      if (dayPassed) break;
      const next =
        body.cursor && typeof body.cursor.next === "string" ? body.cursor.next : null;
      if (!next) break;
      cursor = next;
    }
    return { tokens, cost, failed: false };
  };

  const loadDayDetail = async (dayKey: string, daySessions: DayEntry["sessions"], attempt: number) => {
    // The data snapshot this detail is built from: a Sessions.Changed
    // bump while the fetches run leaves the result stale on insert,
    // instead of caching old data under the new generation.
    const gen = dataGeneration;
    // Local-day boundaries; Date normalizes the day-of-month overflow.
    const year = Number(dayKey.slice(0, 4));
    const month = Number(dayKey.slice(5, 7));
    const day = Number(dayKey.slice(8, 10));
    const dayStartMs = new Date(year, month - 1, day).getTime();
    const dayEndMs = new Date(year, month - 1, day + 1).getTime();

    // Sessions are independent — fetch them in parallel; each helper
    // walks its own sequential page chain.
    const results = await Promise.all(
      daySessions.map((s) => sumSessionDayUsage(s, dayStartMs, dayEndMs)),
    );
    const hadError = results.some((r) => r.failed);

    const byDir = new Map<string, ProjectGroup>();
    let tokens = 0;
    let cost = 0;
    daySessions.forEach((s, i) => {
      const r = results[i];
      let group = byDir.get(s.directory);
      if (!group) {
        group = { directory: s.directory, rows: [], tokens: 0, cost: 0 };
        byDir.set(s.directory, group);
      }
      group.rows.push({ id: s.id, title: s.title, tokens: r.tokens, cost: r.cost, failed: r.failed });
      group.tokens += r.tokens;
      group.cost += r.cost;
      tokens += r.tokens;
      cost += r.cost;
    });

    for (const g of byDir.values()) {
      g.rows.sort((a, b) => b.tokens - a.tokens || a.title.localeCompare(b.title));
    }
    const groups = Array.from(byDir.values()).sort(
      (a, b) => b.tokens - a.tokens || a.directory.localeCompare(b.directory),
    );

    const detail: DayDetail = { day: dayKey, attempt, tag: "ready", groups, tokens, cost };

    // Cache the snapshot even when superseded — it is still valid for
    // its day, and the next visit hits the cache. A load with failed
    // requests is never cached: a transient outage must not become
    // sticky zero statistics.
    if (!hadError) {
      if (detailCache.size > DETAIL_CACHE_MAX) {
        // Lazy cleanup: sweep details from other data generations first.
        for (const [k, v] of detailCache) {
          if (v.gen !== dataGeneration) detailCache.delete(k);
        }
      }
      detailCache.set(dayKey, { gen, detail });
    }

    // Stale-response guard: mutable state is read only here, after the
    // awaits — selection and the displayed detail may all have moved
    // while the requests were in flight. A failed revalidation never
    // replaces a ready detail that is already on screen.
    if (dayDetail === null || dayDetail.day !== dayKey || dayDetail.attempt !== attempt || selectedKey !== dayKey) {
      return;
    }
    if (hadError && dayDetail.tag === "ready") return;
    dayDetail = detail;
    changed.Fire();
  };

  // Renders the detail block from the passed-in detail only — reads no
  // mutable state, so it stays safe for a synchronous render pass.
  // Every dynamic sibling carries an explicit `key` (identity across
  // rebuilds — the host matches siblings by index otherwise) and every
  // session row keeps the same two-child shape, so a rebuilt detail can
  // never inherit a sibling's painted stat.
  const buildDetail = (detail: DayDetail, dateText: string, T: I18nFn) => {
    const children: any[] = [
      ui.text(T("sessionsOnDate", { date: dateText }), DETAIL_TITLE_STYLE, { key: "detail-header" }),
    ];
    if (detail.tag === "loading") {
      children.push(ui.text(T("loading"), SESSION_ROW_STYLE, { key: "detail-loading" }));
      return ui.col({ gap: 4, pt: 4 }, children);
    }
    children.push(
      ui.text(T("total") + ": " + statText(detail.tokens, detail.cost), TOTAL_STYLE, { key: "detail-total" }),
    );
    const shownGroups = detail.groups.slice(0, MAX_GROUPS);
    for (const g of shownGroups) {
      // One bordered table per project: a header row with the project's
      // totals, then the chat rows. Every row shares the same column
      // geometry — the title grows, tokens and cost are fixed centered
      // columns — so names and numbers line up across the whole table.
      const rows = g.rows.slice(0, MAX_GROUP_ROWS);
      children.push(
        ui.col({ gap: 0, key: "table:" + g.directory }, [
          // Header row: a 1pt top rule and a 2pt rule under it.
          ui.frame(
            { direction: "row", align: "center", px: 8, py: 4, border: "border-weak", borderSides: [1, 0, 2, 0], key: "grouprow:" + g.directory },
            [
              ui.text(projectLabel(g.directory), PROJECT_STYLE, { grow: 1, help: g.directory || undefined, key: "grouplabel:" + g.directory }),
              ui.text(formatTokens(g.tokens), HEADER_STAT_STYLE, { w: STAT_COL_W, key: "grouptok:" + g.directory }),
              ui.text(costText(g.cost), HEADER_STAT_STYLE, { w: STAT_COL_W, key: "groupcost:" + g.directory }),
            ],
          ),
          ...rows.map((s) =>
            ui.frame(
              // A 1pt hairline under every body row; the last one
              // closes the table.
              { direction: "row", align: "center", px: 8, py: 3, border: "border-weak", borderSides: [0, 0, 1, 0], key: "row:" + s.id },
              [
                ui.text(s.title || T("untitled"), SESSION_ROW_STYLE, { grow: 1, help: s.title || undefined, key: "rowtitle:" + s.id }),
                // A day without assistant steps shows an honest "0", a
                // failed fetch an en dash — never a confident zero.
                ui.text(s.failed ? "–" : formatTokens(s.tokens), CELL_STAT_STYLE, { w: STAT_COL_W, key: "rowtok:" + s.id }),
                ui.text(s.failed ? "" : costText(s.cost), CELL_STAT_STYLE, { w: STAT_COL_W, key: "rowcost:" + s.id }),
              ],
            ),
          ),
          ...(g.rows.length > rows.length
            ? [
                ui.frame(
                  { direction: "row", px: 8, py: 3, border: "border-weak", borderSides: [0, 0, 1, 0], key: "more:" + g.directory },
                  [ui.text(T("moreCount", { count: g.rows.length - rows.length }), SESSION_ROW_STYLE, { key: "moretext:" + g.directory })],
                ),
              ]
            : []),
        ]),
      );
    }
    if (detail.groups.length > MAX_GROUPS) {
      children.push(
        ui.text(T("moreCount", { count: detail.groups.length - MAX_GROUPS }), SESSION_ROW_STYLE, { key: "detail-more-groups" }),
      );
    }
    return ui.col({ gap: 4, pt: 4 }, children);
  };

  // ---- Card builders (share the state above through this closure) ----

  const buildHeader = (T: I18nFn, dark: boolean) =>
    ui.row({ justify: "between", align: "center" }, [
      ui.text(T("title"), TITLE_STYLE),
      ui.row({ gap: 3, align: "center" }, [
        ui.text(T("less"), LEGEND_STYLE),
        ...[0, 1, 2, 3, 4].map((i) => ui.box({ ...LEGEND_BOX_STYLE, fill: levelColor(i, dark) })),
        ui.text(T("more"), LEGEND_STYLE),
      ]),
    ]);

  const buildMonthsLine = (start: Date, weeks: number, T: I18nFn) =>
    // Months line: stretched to the card's width by the column's default
    // alignment; frames right-packed so the last month sits above today's
    // column. `pl` clears the day-label column underneath (labels column
    // width + row gap).
    ui.row(
      { gap: 0, h: 12, justify: "end", pl: LABEL_W + 6 },
      monthSegments(start, weeks).map((seg) =>
        ui.frame(
          { w: seg.cols * STEP - GAP, h: 12 },
          seg.cols >= 2 ? [ui.text(T("mo." + seg.month), MONTH_STYLE)] : [],
        ),
      ),
    );

  const buildDayLabels = (T: I18nFn) => {
    const frames: any[] = [];
    for (let r = 0; r < 7; r++) {
      frames.push(
        ui.frame({ w: LABEL_W, h: STEP }, r % 2 === 1 ? [ui.text(T("wd." + r), DAY_LABEL_STYLE)] : []),
      );
    }
    return frames;
  };

  const buildCanvas = (
    grid: (DayEntry | null)[],
    weeks: number,
    hoverKey: string | null,
    selectedKey: string | null,
    dark: boolean,
    handlers: CanvasHandlers,
    label: string, // accessible name of the canvas: the info line
    help: string, // native tooltip text
  ) => {
    const gridW = weeks * STEP - GAP;
    const gridH = 7 * STEP - GAP;
    // The canvas keeps its natural width (gridW) and uses `grow` to take the
    // row's leftover width — never `w: "full"`, which resolves against an
    // unconstrained parent here and overflows the card. The viewBox maps the
    // grid onto whatever width it ends up with, so once `weeks` matches the
    // measured width the cells are square and today's column sits at the
    // card's right edge.
    return ui.canvas({
      w: gridW,
      h: gridH,
      grow: 1,
      shrink: true,
      viewBox: [gridW, gridH],
      shapes: buildShapes(grid, hoverKey, selectedKey, dark),
      onPointerMove: handlers.onPointerMove,
      onPointerDown: handlers.onPointerDown,
      onPointerUp: handlers.onPointerUp,
      cursor: "pointer",
      label,
      help,
    });
  };

  // ---- Slot render ----

  const renderCard = (view: View) => {
    const T: I18nFn = (key, params) => i18n.T(key, params);
    const dark = view.dark === true;
    const weeks = weeksFor(measuredWeeks, options);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setDate(start.getDate() - ((weeks - 1) * 7 + today.getDay()));

    // The card region carries an accessible name so assistive tech can
    // announce it (3-arg frame form: frozen style, per-instance props,
    // children).
    const card = (children: any[]) =>
      ui.frame(CARD_STYLE, { role: "region", label: T("title") }, children);

    // Single source of the parent-id filter; the expensive bucketing runs
    // once per data generation, not per render.
    if (dataCache === null || dataCache.generation !== dataGeneration) {
      const userSessions = sessions.List({ server: "*" }).filter((s) => !s.parentId);
      const { days, createdKeys } = collectDays(userSessions);
      dataCache = { generation: dataGeneration, sessionCount: userSessions.length, days, createdKeys };
    }
    const cache = dataCache;

    if (cache.sessionCount === 0) {
      return card([ui.text(T("noSessions"), EMPTY_STYLE)]);
    }

    const grid = buildGrid(cache.days, start, today, weeks);
    const lastIdx = (weeks - 1) * 7 + today.getDay();

    // Sessions created within the visible range, counted from the cached
    // day keys by plain string comparison.
    let created = 0;
    const startKey = keyOf(start);
    const todayKey = keyOf(today);
    for (const k of cache.createdKeys) {
      if (k >= startKey && k <= todayKey) created++;
    }

    const userFixedWeeks = typeof options.weeks === "number" && Number.isFinite(options.weeks);
    // Canvas pointer events currently deliver the element's width in the
    // event object (verified live against the runtime); the contract
    // documents `width` for `ui.surface` events. The
    // `typeof w !== "number"` guard keeps the plugin safe if a future
    // contract stops delivering it here.
    const measure = (e: PointerEvt) => {
      if (userFixedWeeks) return;
      const w = e.width;
      if (typeof w !== "number" || !(w > 0)) return;
      const next = clampWeeks(Math.floor((w + GAP) / STEP));
      if (next !== measuredWeeks) {
        measuredWeeks = next;
        weeksStore.Set(next);
        // A narrower grid drops its oldest weeks; a selected day that
        // falls out of range must not linger as invisible state — its
        // first click back would read as a toggle-off.
        if (selectedKey !== null) {
          const startNext = new Date(today);
          startNext.setDate(startNext.getDate() - ((next - 1) * 7 + today.getDay()));
          if (selectedKey < keyOf(startNext)) {
            selectedKey = null;
            dayDetail = null;
          }
        }
        changed.Fire();
      }
    };

    const onPointerMove = view.Handler((e: PointerEvt) => {
      measure(e);
      const idx = cellIndex(e, weeks, lastIdx);
      const key = idx >= 0 ? (grid[idx] as DayEntry).key : null;
      if (key !== hoverKey) {
        hoverKey = key;
        changed.Fire();
      }
    });
    const onPointerDown = view.Handler((e: PointerEvt) => {
      measure(e);
      if (e.button && e.button !== "left") return;
      const idx = cellIndex(e, weeks, lastIdx);
      if (idx < 0) return;
      const entry = (grid[idx] as DayEntry) ?? null;
      if (!entry) return;
      if (entry.count === 0) {
        // Zero-activity days never open a detail; clicking one only
        // deselects the current day, if any.
        if (selectedKey !== null) {
          selectedKey = null;
          dayDetail = null;
          changed.Fire();
        }
        return;
      }
      const key = entry.key;
      if (selectedKey === key) {
        // Clicking the selected day again closes its detail.
        selectedKey = null;
        dayDetail = null;
        changed.Fire();
        return;
      }
      selectedKey = key;
      startDayDetail(key, entry.sessions);
      changed.Fire();
    });
    // A pointer-up outside the canvas clears a stuck hover highlight.
    const onPointerUp = view.Handler((e: PointerEvt) => {
      if (e.inside === false && hoverKey !== null) {
        hoverKey = null;
        changed.Fire();
      }
    });

    const hover = hoverKey ? findDay(grid, hoverKey) : undefined;
    // The summary (active days + longest streak) is computed only when the
    // info line actually shows it, i.e. when not hovering.
    const infoText = hover
      ? hover.count + " — " + formatDate(hover.date, T)
      : T("sessions") + ": " + created +
        " · " + T("activeDays") + ": " + activeDaysInRange(grid) +
        " · " + T("streak") + ": " + longestStreak(grid) + " " + T("daysAbbr");

    const canvas = buildCanvas(
      grid,
      weeks,
      hoverKey,
      selectedKey,
      dark,
      { onPointerMove, onPointerDown, onPointerUp },
      infoText,
      T("hint"),
    );

    const children: any[] = [
      buildHeader(T, dark),
      ui.text(infoText, INFO_STYLE),
      // `dir: "ltr"` pins the grid geometry in RTL windows: months and
      // weekday labels keep their natural text direction, the grid itself
      // never mirrors, so pointer coordinates stay valid.
      ui.col({ gap: 2, dir: "ltr" }, [
        buildMonthsLine(start, weeks, T),
        ui.row({ gap: 6 }, [ui.col({ gap: 0 }, buildDayLabels(T)), canvas]),
      ]),
    ];

    const selected = selectedKey ? findDay(grid, selectedKey) : undefined;
    if (selected && dayDetail && dayDetail.day === selectedKey) {
      // Loading and ready details both render from here; render itself
      // stays synchronous.
      children.push(buildDetail(dayDetail, formatDate(selected.date, T), T));
    } else if (selected) {
      // Defensive: the detail always starts on pointer-down, but if the
      // state were ever lost, keep just the header row visible.
      children.push(
        ui.col(
          { gap: 4, pt: 4 },
          [ui.text(T("sessionsOnDate", { date: formatDate(selected.date, T) }), DETAIL_TITLE_STYLE)],
        ),
      );
    }

    return card(children);
  };

  ctx.AddSlot({
    id: "opencode-activity-plugin",
    at: "home.main",
    render: (view, _props) => {
      // Everything the build re-reads is folded into the version: widget
      // state, theme, and the local day (which goes stale at midnight).
      const version =
        changed.Version() + ":" + (view.dark ? 1 : 0) + ":" + (hoverKey ?? "") +
        ":" + (selectedKey ?? "") + ":" + keyOf(new Date());
      return view.Memo("activity", version, () => renderCard(view));
    },
  });
});
