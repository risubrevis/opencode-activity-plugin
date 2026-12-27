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

// One child session's totals as a session listing reports them.
type ChildTotals = { id: string; tokens: number; cost: number };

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

// Plain notifications (theme, i18n): the callback takes no arguments.
interface HostSignal {
  Connect(cb: () => void): void;
}

// The widget's own signal — the render invalidator.
interface LocalSignal {
  Fire(): void;
  Version(): number;
  Connect(cb: () => void): void;
}

// A session-list change MAY carry the session that changed; the handler
// tolerates its absence (fail-open: any change still refreshes state).
interface SessionSignal {
  Connect(cb: (s?: Session) => void): void;
}

interface SessionsService {
  List(options?: { server?: string; directory?: string }): Session[];
  Changed: SessionSignal;
}

// One event of the server's event stream.
interface ServerEventLike {
  type: string;
  data?: any;
}

// The server's event stream subscription: every callback sees one event.
interface EventSignal {
  Connect(cb: (e: ServerEventLike) => void): void;
}

interface ServerService {
  RequestAsync(
    method: string,
    path: string,
    body?: unknown,
    options?: { server?: string },
  ): Promise<{ ok: boolean; status: number; json?: any }>;
  OnEvent(prefix: string, options?: { server?: string }): EventSignal;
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

// The host's number-formatting options (i18n.Number, contract 1.22).
type NumberFormat = {
  style?: "decimal" | "percent" | "currency";
  notation?: "standard" | "compact";
  currency?: string;
  maxFractionDigits?: number;
  localePattern?: boolean;
};

interface I18nService {
  T(key: string, params?: Record<string, string | number>): string;
  // Locale-aware formatting: numbers (compact/currency), dates
  // (style "monthDayYear"), and items joined as the language's long
  // conjunction.
  Number(value: number, format?: NumberFormat): string;
  Date(ms: number, style: string): string;
  List(items: string[]): string;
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

// The host's cooperative scheduler, a runtime global.
declare const task: {
  spawn(cb: () => unknown): unknown;
  delay(seconds: number, cb: () => unknown): unknown;
};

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
// Left indent of a session title inside a project table, in points, so
// session rows read as children of the project header above them.
const SESSION_INDENT = 10;
// Page-walk safety valve for subagent listings (500 sessions a page).
const MAX_PAGES = 10;
// A chat and the subagent levels under it: the chat itself, the sessions
// it spawned, and (rarely) the sessions those spawned.
const MAX_TREE_DEPTH = 3;
// Bound on concurrently in-flight tree fetches (per day and per tree
// level): a 100-chat day must not fire hundreds of requests at once.
const MAX_PARALLEL_TREES = 10;
// Detail cache bound; stale-generation entries are swept past it.
const DETAIL_CACHE_MAX = 128;
// Live-detail throttle: session events arrive in bursts while sessions
// run, and the open day detail re-reads at most this often.
const REFRESH_SECONDS = 2;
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

// A JSON field that is not a finite number reads as 0.
function numberOrZero(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

// The session id a server event's payload carries, whatever shape it
// arrives in: `sessionID` on most events, `info.id` on full session
// records, a bare `id` elsewhere. An unrecognized payload answers
// undefined — the caller treats that as "possibly relevant" (fail-open).
function sessionIdFrom(event: ServerEventLike): string | undefined {
  const d = event ? event.data : undefined;
  if (!d || typeof d !== "object") return undefined;
  if (typeof d.sessionID === "string") return d.sessionID;
  if (d.info && typeof d.info.id === "string") return d.info.id;
  if (typeof d.id === "string") return d.id;
  return undefined;
}

// A session record's token counts: everything the session touched, cache
// reads and writes included (the plugin's token metric since v0.4.0).
function tokensOf(tk: unknown): number {
  if (!tk || typeof tk !== "object") return 0;
  const t = tk as {
    input?: unknown;
    output?: unknown;
    reasoning?: unknown;
    cache?: { read?: unknown; write?: unknown };
  };
  return numberOrZero(t.input) + numberOrZero(t.output) + numberOrZero(t.reasoning) +
    numberOrZero(t.cache?.read) + numberOrZero(t.cache?.write);
}

// Last "/"-separated segment of a project directory ("?" when empty).
function projectLabel(directory: string): string {
  if (!directory) return "?";
  const i = directory.lastIndexOf("/");
  return i >= 0 ? directory.slice(i + 1) : directory;
}

// Run `fn` over `items` with at most `size` promises in flight: enough
// parallelism to keep the detail loading fast, bounded so a big day
// cannot stampede the server with hundreds of simultaneous requests.
async function mapInBatches<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    const batch = await Promise.all(items.slice(i, i + size).map(fn));
    out.push(...batch);
  }
  return out;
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

  // ---- Locale-aware text (needs the i18n service, so window scope) ----
  // Words shown to the user still go through T(...) at the call sites;
  // these helpers only format numbers and dates with the host's locale
  // machinery (Number: compact tokens, currency with escalating
  // precision; Date: "monthDayYear"), so every locale renders its own
  // conventions instead of hand-rolled K/M and "$".
  const formatTokens = (n: number): string =>
    n >= 1000 ? i18n.Number(n, { notation: "compact", maxFractionDigits: 1 }) : i18n.Number(n);
  // Escalating precision kept from the hand-rolled version: cents for
  // typical amounts, then three, then four decimals so a
  // tiny-but-nonzero cost never rounds away. Zero shows nothing — no
  // pricing / free model.
  const costText = (c: number): string =>
    c > 0
      ? i18n.Number(c, {
          style: "currency",
          currency: "USD",
          maxFractionDigits: c >= 0.01 ? 2 : c >= 0.001 ? 3 : 4,
        })
      : "";
  const moneyPart = (c: number): string => (c > 0 ? " · " + costText(c) : "");
  const statText = (tokens: number, cost: number): string => formatTokens(tokens) + moneyPart(cost);
  const formatDate = (date: Date, T: I18nFn): string =>
    T("wd." + date.getDay()) + ", " + i18n.Date(date.getTime(), "monthDayYear");

  // ---- Widget state (per window instance, not module scope) ----

  let hoverKey: string | null = null;
  let selectedKey: string | null = null;
  // Weeks derived from the canvas's measured width. Seeded from the last
  // session's measurement so the very first paint is already the right
  // size — without this the grid draws at the wide default and looks
  // squashed until the first pointer event measures the real width.
  const weeksStore = store.Value<number | null>("weeks", null);
  let measuredWeeks: number | null = weeksStore.Get();

  // The session snapshot behind the day buckets and the subagent
  // topology: built once per data generation, not per render. Declared
  // above its first use, alongside the rest of the window state.
  interface DataCache {
    generation: number;
    sessionCount: number;
    days: Map<string, DayEntry>;
    createdKeys: string[];
    // Sessions the app's list reports as having subagent sessions of
    // their own. `null` when the list carries no parent links at all (it
    // then lists top-level sessions only) — the tree walk then asks for
    // the levels below blindly, bounded by MAX_TREE_DEPTH.
    subagentParents: Set<string> | null;
  }

  // Expensive session data, rebuilt only when the generation moves: every
  // hover change re-renders but must not re-list and re-bucket sessions.
  let dataGeneration = 0;
  let dataCache: DataCache | null = null;

  theme.Changed.Connect(() => changed.Fire());
  i18n.Changed.Connect(() => changed.Fire());

  // ---- Day detail (async aggregate; per window instance) ----

  interface SessionStat {
    id: string;
    title: string;
    tokens: number;
    cost: number;
    // The fetch of its tree failed (offline server, non-2xx, bad body):
    // the row renders an en dash instead of a confident zero, and the
    // detail is never cached.
    failed: boolean;
  }
  interface ProjectGroup {
    directory: string;
    rows: SessionStat[];
    tokens: number;
    cost: number;
  }
  // One chat's summed tree: the ids it covers (chat + subagents), its
  // totals, and whether any fetch in it failed. This is the unit the day
  // detail caches per chat — a refresh re-reads only the dirty ones.
  type TreeResult = { ids: string[]; tokens: number; cost: number; failed: boolean };
  interface DayDetail {
    day: string;
    attempt: number;
    tag: "loading" | "ready";
    groups: ProjectGroup[];
    tokens: number;
    cost: number;
    // Rows whose tree fetch failed: excluded from every sum (unknown is
    // not zero) and reported so the total line can mark itself partial.
    failedCount: number;
    // Every session this detail summed: its chats and their subagent
    // sessions. Session events outside this set cannot move its numbers.
    treeIds: Set<string>;
  }

  // The detail currently shown; null when no day is selected. Cleared on
  // deselect, never reset by data changes (the open detail stays visible
  // until the user picks another day; its cache entry just goes stale).
  let dayDetail: DayDetail | null = null;
  // Monotonic counter for stale-response guards.
  let detailAttempt = 0;
  // Ready details, keyed by day. `gen` stamps the data generation they
  // were built from; stale entries are swept lazily on insert.
  const detailCache = new Map<string, { gen: number; detail: DayDetail }>();

  const ensureData = (): DataCache => {
    // Single source of the parent-id filter; the expensive listing and
    // bucketing runs once per data generation, not per render.
    if (dataCache === null || dataCache.generation !== dataGeneration) {
      const all = sessions.List({ server: "*" });
      const userSessions = all.filter((s) => !s.parentId);
      let subagentParents: Set<string> | null = null;
      for (const s of all) {
        if (s.parentId) {
          if (subagentParents === null) subagentParents = new Set();
          subagentParents.add(s.parentId);
        }
      }
      const { days, createdKeys } = collectDays(userSessions);
      dataCache = {
        generation: dataGeneration,
        sessionCount: userSessions.length,
        days,
        createdKeys,
        subagentParents,
      };
    }
    return dataCache;
  };

  interface DetailRequest {
    daySessions: DayEntry["sessions"];
    subagentParents: Set<string> | null;
    // The data generation the snapshot came from.
    gen: number;
    // Top-level chat ids to re-read, or null for every chat of the day.
    only: Set<string> | null;
  }

  // The load that is fetching right now (only the open detail's is ever
  // loaded), and whether a refresh was asked for while it ran.
  let loadingKey: { day: string; attempt: number } | null = null;
  let detailDirty = false;

  // The tree results behind the detail last built, keyed by the day's
  // top-level chat ids — the basis of partial re-reads: a refresh
  // re-fetches only the trees a dirty id touched, not the whole day.
  let dayResults: { day: string; results: Map<string, TreeResult> } | null = null;
  // Sessions an event touched since the last re-read (even ones outside
  // the current trees — a new chat or subagent). Snapshotted and cleared
  // by the load spawned for them.
  const dirtyIds = new Set<string>();

  // Dropping the selection also drops the incremental state behind it:
  // the next day must merge nothing from this one.
  const clearDetailState = () => {
    dayDetail = null;
    dayResults = null;
    dirtyIds.clear();
  };

  // Builds one day's tree-read REQUEST from the current snapshot and
  // begins the load that fulfils it. Reading the snapshot here (fresh,
  // not from stale state) keeps background refreshes current: a chat
  // created since the day was first opened joins its detail on the
  // next refresh.
  const beginLoad = (dayKey: string, attempt: number, only: Set<string> | null = null) => {
    const cache = ensureData();
    const request: DetailRequest = {
      daySessions: cache.days.get(dayKey)?.sessions ?? [],
      subagentParents: cache.subagentParents,
      gen: cache.generation,
      only,
    };
    // This load now owns every dirty mark present at its spawn; events
    // landing while it runs re-mark them for the next round.
    dirtyIds.clear();
    loadingKey = { day: dayKey, attempt };
    task.spawn(() => loadDayDetail(dayKey, request, attempt));
  };

  const startDayDetail = (dayKey: string) => {
    const cached = detailCache.get(dayKey);
    const attempt = ++detailAttempt;
    detailDirty = false; // a fresh selection owes nothing to older asks
    // Incremental results of ANOTHER day are useless here; a same-day
    // re-selection keeps them only until the full load below lands.
    if (dayResults !== null && dayResults.day !== dayKey) dayResults = null;
    if (cached) {
      // Stale-while-revalidate: show the cached detail at once — good
      // enough for a click — and always refresh it in the background: a
      // chat's usage grows while it runs, so a cached number is never the
      // last word. The stale detail is re-stamped with the new attempt so
      // the guard accepts the refreshed result when it lands.
      dayDetail = { ...cached.detail, attempt };
    } else {
      dayDetail = { day: dayKey, attempt, tag: "loading", groups: [], tokens: 0, cost: 0, failedCount: 0, treeIds: new Set<string>() };
    }
    beginLoad(dayKey, attempt);
  };

  // Background refresh of the detail on screen: its numbers move while a
  // chat or one of its subagents runs. What is on screen is left alone
  // until the fresh detail lands — a superseded or failed answer never
  // replaces it.
  const revalidateOpenDetail = () => {
    const key = selectedKey;
    if (key === null || dayDetail === null || dayDetail.day !== key) return;
    if (loadingKey !== null && loadingKey.day === key) {
      // A load for this detail is already running. Superseding it would
      // throw away a good in-flight answer whenever the refresh then
      // fails — mark the detail dirty instead, and loadDayDetail refreshes
      // once more when the running load lands (its numbers may predate
      // the events that asked for the refresh).
      detailDirty = true;
      return;
    }
    // Pick the cheapest correct re-read: PARTIAL when this day's results
    // exist, the day's chat set still matches them exactly, and every
    // dirty id belongs to a known tree (a dirty top-level chat maps to
    // itself; a dirty subagent maps to the chat whose tree holds it).
    // FULL otherwise: no results yet, a day whose chat set moved under
    // us, or a dirty id known to no tree (a new chat or subagent).
    let only: Set<string> | null = null;
    const known = dayResults !== null && dayResults.day === key ? dayResults.results : null;
    const chats = ensureData().days.get(key)?.sessions;
    if (known !== null && chats !== undefined && dirtyIds.size > 0) {
      const chatIds = new Set(chats.map((s) => s.id));
      let sameSet = known.size === chatIds.size;
      if (sameSet) {
        for (const id of chatIds) {
          if (!known.has(id)) { sameSet = false; break; }
        }
      }
      let owned = sameSet;
      const picked = new Set<string>();
      if (owned) {
        for (const id of dirtyIds) {
          if (chatIds.has(id)) { picked.add(id); continue; }
          let found = false;
          for (const [chatId, r] of known) {
            if (r.ids.indexOf(id) >= 0) { picked.add(chatId); found = true; break; }
          }
          if (!found) { owned = false; break; }
        }
      }
      if (owned) only = picked;
    }
    const attempt = ++detailAttempt;
    dayDetail = { ...dayDetail, attempt };
    beginLoad(key, attempt, only);
  };

  // Whether a session event can move the numbers of the detail on
  // screen: one of its chats or their subagent sessions (treeIds), any
  // session at all on a today-selected day, or a structural event that
  // changes which chats a day holds. An event whose shape is not
  // recognized counts as relevant — a wrong extra refresh beats a stale
  // number.
  const affectsOpenDetail = (id: string | undefined, type?: string): boolean => {
    if (dayDetail === null || selectedKey === null) return false;
    // A first load has not stamped treeIds yet: until it lands, anything
    // at all may belong to the detail being built, and its numbers must
    // land current.
    if (dayDetail.tag === "loading") return true;
    if (id === undefined) return true;
    if (dayDetail.treeIds.has(id)) return true;
    if (selectedKey === keyOf(new Date())) return true;
    return type === "session.created" || type === "session.deleted" || type === "session.moved";
  };

  // Session events arrive in bursts while sessions run (at least one per
  // step), so they collapse into one background refresh at most every
  // REFRESH_SECONDS.
  let refreshPending = false;
  const scheduleRefresh = () => {
    if (refreshPending) return;
    refreshPending = true;
    task.delay(REFRESH_SECONDS, () => {
      refreshPending = false;
      revalidateOpenDetail();
    });
  };

  // Likewise the data generation: session events fire dozens a second
  // while sessions run, and each bump would re-list and re-bucket every
  // session on the next render. Coalesce the bump (and its repaint) to at
  // most one per REFRESH_SECONDS. The immediate changed.Fire() calls for
  // clicks and hovers are untouched — they are user-visible now.
  let bumpPending = false;
  const scheduleDataBump = () => {
    if (bumpPending) return;
    bumpPending = true;
    task.delay(REFRESH_SECONDS, () => {
      bumpPending = false;
      dataGeneration++;
      changed.Fire();
    });
  };

  // A changed session moves both the heatmap (a chat may be created,
  // renamed or deleted) and the numbers of the detail on screen. The
  // generation bump itself is coalesced by scheduleDataBump — dozens of
  // events a second must not re-list and re-bucket sessions per event.
  // The session payload IS documented by the host contract, but this
  // handler tolerates its absence all the same: fail-open — any change
  // refreshes the open detail, because affectsOpenDetail(undefined)
  // answers true. (The `type` branch of affectsOpenDetail only ever runs
  // on the OnEvent path; this signal carries no event type at all.)
  sessions.Changed.Connect((s?: Session) => {
    scheduleDataBump(); // queued before the refresh so the bump lands first
    const id = typeof s?.id === "string" ? s.id : undefined;
    if (affectsOpenDetail(id)) {
      if (id !== undefined) dirtyIds.add(id);
      scheduleRefresh();
    }
  });

  // The same, from the server's event stream: `session.` covers the
  // updates whose cost and token fields move on every step, and the
  // structural ones (created, deleted, moved, idle). The token-fast
  // streaming events add nothing over them and are dropped on arrival.
  server.OnEvent("session.", { server: "*" }).Connect((event: ServerEventLike) => {
    const type = event && typeof event.type === "string" ? event.type : "";
    if (type.endsWith(".delta") || type.endsWith(".streamed") || type.endsWith(".progress")) return;
    const id = sessionIdFrom(event);
    if (affectsOpenDetail(id, type)) {
      // Mark the touched session dirty even when it is outside the
      // current trees: it may be a chat or subagent this detail has
      // never seen, which forces the next re-read to be a full one.
      if (id !== undefined) dirtyIds.add(id);
      scheduleRefresh();
    }
  });

  // One session's own totals, straight from its session record: the
  // server accumulates `cost` and `tokens` there over every step — the
  // replaced and reverted ones included — which is exactly the spend
  // OpenCode reports for the session. A re-sum of the messages that
  // happen to survive would quietly lose spend.
  const readSessionTotals = async (
    id: string,
    serverId: string,
  ): Promise<{ tokens: number; cost: number } | null> => {
    let res;
    try {
      res = await server.RequestAsync(
        "GET",
        "/api/session/" + encodeURIComponent(id),
        undefined,
        { server: serverId },
      );
    } catch {
      return null; // offline server etc.
    }
    const body = res.ok ? res.json : null;
    // The contract answers { data: <record> } — anything else (including
    // an array or an error envelope) is a failure, never a confident zero.
    const rec =
      body && typeof body === "object" && body.data &&
      typeof body.data === "object" && !Array.isArray(body.data)
        ? body.data
        : null;
    if (!rec) return null;
    return { tokens: tokensOf(rec.tokens), cost: numberOrZero(rec.cost) };
  };

  // The subagent sessions one session spawned. The listing answers
  // { data, cursor }, pages forward (500 a page), and every record carries
  // its own `cost` and `tokens`, so nothing more about it is fetched.
  // Pages are sequential (the cursor chains); the caller walks the tree
  // levels level by level.
  const listChildSessions = async (
    parentId: string,
    serverId: string,
  ): Promise<{ sessions: ChildTotals[]; failed: boolean }> => {
    const found: ChildTotals[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      let path =
        "/api/session?parentID=" + encodeURIComponent(parentId) + "&limit=500";
      if (cursor !== undefined) path += "&cursor=" + encodeURIComponent(cursor);
      let res;
      try {
        res = await server.RequestAsync("GET", path, undefined, { server: serverId });
      } catch {
        return { sessions: found, failed: true }; // offline server etc.
      }
      const body = res.ok ? res.json : null;
      const rows =
        body && typeof body === "object" && Array.isArray(body.data) ? body.data : null;
      if (!rows) return { sessions: found, failed: true };
      for (const r of rows) {
        if (!r || typeof r.id !== "string") continue;
        found.push({ id: r.id, tokens: tokensOf(r.tokens), cost: numberOrZero(r.cost) });
      }
      const next =
        body.cursor && typeof body.cursor.next === "string" ? body.cursor.next : null;
      if (!next) break;
      if (page + 1 >= MAX_PAGES) {
        // The bound stopped the walk with pages left: a partial sum is
        // never a confident total.
        return { sessions: found, failed: true };
      }
      cursor = next;
    }
    return { sessions: found, failed: false };
  };

  // A chat's full price and tokens, the way OpenCode counts them for the
  // chat itself: its own session record plus every subagent session it
  // spawned, level by level. Subagent spend is part of the chat's price —
  // the cost readout inside the chat includes it — and a walk over the
  // chat alone would lose it (most visibly in chats that delegate much of
  // their work to subagents).
  const sumSessionTree = async (
    s: DayEntry["sessions"][number],
    subagentParents: Set<string> | null,
  ): Promise<TreeResult> => {
    const ids: string[] = [s.id];
    const own = await readSessionTotals(s.id, s.serverId);
    if (own === null) return { ids, tokens: 0, cost: 0, failed: true };
    let tokens = own.tokens;
    let cost = own.cost;
    let failed = false;
    let frontier = [s.id];
    for (let depth = 0; depth + 1 < MAX_TREE_DEPTH && frontier.length > 0; depth++) {
      // Why the listing is split this way: level 1 is always asked of
      // the API authoritatively — the host's session list may simply
      // never have seen the children of a chat that was never opened
      // locally, so a hint-gated fetch at level 1 would return a quiet,
      // confident understatement of the chat's totals. Levels ≥ 2 are
      // fetched only on the `subagentParents` hint (or blindly when the
      // list carries no parent links at all), bounded by MAX_TREE_DEPTH.
      const level = await mapInBatches(frontier, MAX_PARALLEL_TREES, (id) => listChildSessions(id, s.serverId));
      frontier = [];
      for (const r of level) {
        if (r.failed) failed = true;
        for (const c of r.sessions) {
          ids.push(c.id);
          tokens += c.tokens;
          cost += c.cost;
          // A subagent's own subagents are asked for only where the
          // session list says there are any (there have never been any),
          // or blindly — bounded by MAX_TREE_DEPTH — when the list cannot
          // tell because it carries no parent links at all.
          if (depth + 2 < MAX_TREE_DEPTH) {
            if (subagentParents === null || subagentParents.has(c.id)) frontier.push(c.id);
          } else if (subagentParents !== null && subagentParents.has(c.id)) {
            // The depth bound is cutting off a child the hint KNOWS has
            // children of its own: that subtree's spend would go missing
            // silently, so fail the whole tree — an en dash beats an
            // understated, confident number.
            failed = true;
          }
        }
      }
    }
    return { ids, tokens, cost, failed };
  };

  // Pure assembly of a day's detail from its chats and their tree
  // results — shared by the full and the partial load path: groups by
  // project, sorts rows and groups, unions every tree's ids into the
  // treeIds set and sums the totals. A FAILED row contributes nothing to
  // group or day sums — unknown is not zero — but still lends its row and
  // its ids (its events keep steering refreshes); `failedCount` reports
  // how many rows were dropped this way. Chats absent from `results` are
  // skipped; both fetch paths fill them before assembling.
  const assembleDayDetail = (
    daySessions: DayEntry["sessions"],
    results: Map<string, TreeResult>,
  ): { groups: ProjectGroup[]; tokens: number; cost: number; treeIds: Set<string>; failedCount: number } => {
    const byDir = new Map<string, ProjectGroup>();
    const treeIds = new Set<string>();
    let tokens = 0;
    let cost = 0;
    let failedCount = 0;
    for (const s of daySessions) {
      const r = results.get(s.id);
      if (!r) continue;
      for (const id of r.ids) treeIds.add(id);
      let group = byDir.get(s.directory);
      if (!group) {
        group = { directory: s.directory, rows: [], tokens: 0, cost: 0 };
        byDir.set(s.directory, group);
      }
      group.rows.push({ id: s.id, title: s.title, tokens: r.tokens, cost: r.cost, failed: r.failed });
      if (r.failed) {
        failedCount++;
        continue; // unknown ≠ 0: no group or day sum may include it
      }
      group.tokens += r.tokens;
      group.cost += r.cost;
      tokens += r.tokens;
      cost += r.cost;
    }
    for (const g of byDir.values()) {
      g.rows.sort((a, b) => b.tokens - a.tokens || a.title.localeCompare(b.title));
    }
    const groups = Array.from(byDir.values()).sort(
      (a, b) => b.tokens - a.tokens || a.directory.localeCompare(b.directory),
    );
    return { groups, tokens, cost, treeIds, failedCount };
  };

  // One load of the open day's detail. FULL mode (only === null)
  // re-reads every chat of the day; PARTIAL mode re-reads only the chats
  // the dirty ids touched and merges them over the previous results —
  // the economics that keep a 100-chat day from re-issuing ~1300 requests
  // every REFRESH_SECONDS.
  const fetchDayDetail = async (dayKey: string, request: DetailRequest, attempt: number) => {
    // The data snapshot this detail is built from, stamped when the
    // request was made: a bump while the fetches run leaves the result
    // stale on insert, instead of caching old data under the new generation.
    const gen = request.gen;
    const daySessions = request.daySessions;
    const only = request.only;
    const prev = dayResults !== null && dayResults.day === dayKey ? dayResults.results : null;

    // Chats are independent — fetch their trees in bounded batches; each
    // helper walks its own subagent levels.
    const targets = only === null ? daySessions : daySessions.filter((s) => only.has(s.id));
    const fetched = await mapInBatches(targets, MAX_PARALLEL_TREES, (s) =>
      sumSessionTree(s, request.subagentParents),
    );

    const results = new Map<string, TreeResult>();
    if (only !== null && prev !== null) {
      for (const [k, v] of prev) results.set(k, v);
    }
    targets.forEach((s, i) => results.set(s.id, fetched[i]));

    // Two failure flags with different jobs: `fetchFailed` (this pass)
    // gates the on-screen replacement — a failed revalidation never
    // replaces a ready detail; `anyFailed` (the merged set) gates the
    // cache — a stale failure must never become sticky zero statistics.
    const fetchFailed = fetched.some((r) => r.failed);
    let anyFailed = fetchFailed;
    if (!anyFailed) {
      for (const r of results.values()) {
        if (r.failed) { anyFailed = true; break; }
      }
    }

    const parts = assembleDayDetail(daySessions, results);
    const detail: DayDetail = { day: dayKey, attempt, tag: "ready", ...parts };

    // Mutable state is read only after the awaits — selection and the
    // displayed detail may all have moved while the requests were in
    // flight. Snapshot it into a const: the single null check below
    // narrows `shown` for everything that follows (aliased condition),
    // and only the newest answer may back the partial path — a
    // superseded one would re-poison later merges with older numbers.
    const shown = dayDetail;
    const current =
      shown !== null && shown.day === dayKey && shown.attempt === attempt && selectedKey === dayKey;
    if (current) dayResults = { day: dayKey, results };

    // Cache the snapshot even when superseded — it is still valid for
    // its day, and the next visit hits the cache (gen = the
    // ensureData() generation the request was built from). A merged set
    // containing any failed tree is never cached: a transient outage
    // must not become sticky zero statistics.
    if (!anyFailed) {
      if (detailCache.size > DETAIL_CACHE_MAX) {
        // Lazy cleanup: sweep details from other data generations first.
        for (const [k, v] of detailCache) {
          if (v.gen !== dataGeneration) detailCache.delete(k);
        }
      }
      detailCache.set(dayKey, { gen, detail });
    }

    // Guard against replacing a ready detail: a failed revalidation
    // (fetchFailed) never overwrites what is on screen. `current` already
    // implies a detail is shown — no second null check to repeat.
    if (current && !(fetchFailed && shown.tag === "ready")) {
      dayDetail = detail;
      changed.Fire();
    }
  };

  // Runs one load and, whatever its outcome, releases it: a refresh asked
  // for while it ran — its numbers may predate the events that asked —
  // asks for one more refresh, throttled like every other revalidation.
  // The release lives in a `finally` so an unexpected throw can never
  // leave the load slot held (which would silently absorb every later
  // refresh for the day).
  const loadDayDetail = async (dayKey: string, request: DetailRequest, attempt: number) => {
    try {
      await fetchDayDetail(dayKey, request, attempt);
    } finally {
      if (loadingKey !== null && loadingKey.day === dayKey && loadingKey.attempt === attempt) {
        loadingKey = null;
      }
      if (detailDirty && selectedKey === dayKey) {
        detailDirty = false; // reset BEFORE the follow-up ask, never after
        // Dirty-replay goes through the throttle — a direct
        // revalidateOpenDetail() here would restart loads back-to-back
        // with no REFRESH_SECONDS pause whenever a slow load stays dirty.
        scheduleRefresh();
      }
    }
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
    // The total line must never pass partial knowledge off as exact:
    // every row failed → an en dash (failedHelp); some rows failed →
    // "≈" before the sum (partialHelp); nothing failed → the plain sum.
    const rowsTotal = detail.groups.reduce((n, g) => n + g.rows.length, 0);
    const allFailed = rowsTotal > 0 && detail.failedCount >= rowsTotal;
    const someFailed = detail.failedCount > 0;
    children.push(
      ui.text(
        allFailed
          ? T("total") + ": –"
          : T("total") + ": " + (someFailed ? "≈" : "") + statText(detail.tokens, detail.cost),
        TOTAL_STYLE,
        // `mb` adds to the column's 4pt gap: the sum line keeps clear
        // space above the project tables instead of crowding the first
        // header row.
        {
          key: "detail-total",
          mb: 4,
          help: allFailed ? T("failedHelp") : someFailed ? T("partialHelp") : undefined,
        },
      ),
    );
    const shownGroups = detail.groups.slice(0, MAX_GROUPS);
    for (let gi = 0; gi < shownGroups.length; gi++) {
      const g = shownGroups[gi];
      // One bordered table per project: a header row with the project's
      // totals, then the chat rows. Every row shares the same column
      // geometry — the title grows, tokens and cost are fixed centered
      // columns — so names and numbers line up across the whole table.
      const rows = g.rows.slice(0, MAX_GROUP_ROWS);
      children.push(
        // Between two project tables the space doubles (`mb` on top of
        // the column's 4pt gap), so separate projects do not read as one
        // table; the last table keeps the plain gap.
        ui.col({ gap: 0, key: "table:" + g.directory, mb: gi + 1 < shownGroups.length ? 4 : 0 }, [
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
                ui.text(s.title || T("untitled"), SESSION_ROW_STYLE, { grow: 1, pl: SESSION_INDENT, help: s.title || undefined, key: "rowtitle:" + s.id }),
                // A chat that never ran a step shows an honest "0", a
                // failed fetch an en dash in BOTH columns — never a
                // confident zero, never a "free" price; the tooltip says why.
                ui.text(s.failed ? "–" : formatTokens(s.tokens), CELL_STAT_STYLE, { w: STAT_COL_W, help: s.failed ? T("failedHelp") : undefined, key: "rowtok:" + s.id }),
                ui.text(s.failed ? "–" : costText(s.cost), CELL_STAT_STYLE, { w: STAT_COL_W, help: s.failed ? T("failedHelp") : undefined, key: "rowcost:" + s.id }),
              ],
            ),
          ),
          // The collapsed tail keeps its content reachable: the tooltip
          // lists exactly what the "…" hides (contract: i18n.List joins
          // items as the language's long conjunction).
          ...(g.rows.length > rows.length
            ? [
                ui.frame(
                  { direction: "row", px: 8, py: 3, border: "border-weak", borderSides: [0, 0, 1, 0], key: "more:" + g.directory },
                  [
                    ui.text(T("moreCount", { count: g.rows.length - rows.length }), SESSION_ROW_STYLE, {
                      help: i18n.List(g.rows.slice(rows.length).map((r) => r.title || T("untitled"))),
                      key: "moretext:" + g.directory,
                    }),
                  ],
                ),
              ]
            : []),
        ]),
      );
    }
    if (detail.groups.length > MAX_GROUPS) {
      children.push(
        ui.text(T("moreCount", { count: detail.groups.length - MAX_GROUPS }), SESSION_ROW_STYLE, {
          // Same for collapsed projects: their labels, joined for the
          // tooltip of the "…" row.
          help: i18n.List(detail.groups.slice(MAX_GROUPS).map((g) => projectLabel(g.directory))),
          key: "detail-more-groups",
        }),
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

    const cache = ensureData();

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
            clearDetailState();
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
          clearDetailState();
          changed.Fire();
        }
        return;
      }
      const key = entry.key;
      if (selectedKey === key) {
        // Clicking the selected day again closes its detail.
        selectedKey = null;
        clearDetailState();
        changed.Fire();
        return;
      }
      selectedKey = key;
      startDayDetail(key);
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
      ? T("sessions") + ": " + hover.count + " — " + formatDate(hover.date, T)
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
