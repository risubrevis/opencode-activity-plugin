#!/usr/bin/env node
// Regenerates locales/*.json for every UI language OpenCode Desktop ships.
//
// Month and weekday abbreviations come from CLDR via the Intl API using the
// app's own BCP-47 tags — always the Gregorian calendar, no hand translation.
// The 14 UI strings come from scripts/ui-strings.{a,b,c,d,e}.json
// (hand-translated batches); en and ru are kept here as constants. Unknown
// languages fall back to the English UI strings so a catalog is never missing
// a key, and tags the local ICU build has no data for fall back to English
// date names rather than names from whatever language ICU substituted.
//
// Usage: node scripts/gen-locales.mjs

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const LOCALES_DIR = join(ROOT, "locales");

// OpenCode Desktop locale ids -> BCP-47 tags, as shipped in the app's
// packages/desktop/crates/opencode-i18n/locales/locales.json (64 entries).
const TAGS = {
  en: "en", zh: "zh-Hans", zht: "zh-Hant", ko: "ko", de: "de", es: "es",
  fr: "fr", da: "da", ja: "ja", pl: "pl", ru: "ru", uk: "uk", bs: "bs",
  ar: "ar", he: "he-IL", no: "nb-NO", br: "pt-BR", th: "th", tr: "tr",
  hi: "hi-IN", nl: "nl-NL", id: "id-ID", vi: "vi-VN", it: "it-IT",
  ur: "ur-PK", pa: "pa-Arab-PK", az: "az-Latn-AZ", fi: "fi-FI", sv: "sv-SE",
  am: "am-ET", bg: "bg-BG", bn: "bn-BD", ca: "ca-AD", cs: "cs-CZ",
  dv: "dv-MV", dz: "dz-BT", el: "el-GR", et: "et-EE", fa: "fa-IR",
  fo: "fo-FO", hr: "hr-HR", hu: "hu-HU", hy: "hy-AM", is: "is-IS",
  ka: "ka-GE", kab: "kab-Latn-DZ", km: "km-KH", lo: "lo-LA", lt: "lt-LT",
  lv: "lv-LV", mk: "mk-MK", mn: "mn-MN", ms: "ms-MY", my: "my-MM",
  ne: "ne-NP", ro: "ro-RO", si: "si-LK", sk: "sk-SK", sl: "sl-SI",
  sq: "sq-AL", sr: "sr-Cyrl-RS", tg: "tg-Cyrl-TJ", tk: "tk-Latn-TM",
  uz: "uz-Latn-UZ",
};

// The 14 UI strings for the languages maintained directly in this repo.
const EN_UI = {
  title: "Activity",
  less: "Less",
  more: "More",
  sessions: "Sessions",
  activeDays: "Active days",
  streak: "Longest streak",
  daysAbbr: "d",
  noSessions: "No sessions yet",
  untitled: "Untitled",
  sessionsOnDate: "Sessions on {{date}}",
  moreCount: "+{{count}} more…",
  hint: "Hover a day to see its activity; click it for a per-day breakdown by project, with tokens and spend",
  loading: "Loading…",
  total: "Total",
  failedHelp: "Couldn't load usage — click the day again to retry.",
  partialHelp: "Partial total — some chats failed to load.",
};
const RU_UI = {
  title: "Активность",
  less: "Меньше",
  more: "Больше",
  sessions: "Сессии",
  activeDays: "Активные дни",
  streak: "Серия",
  daysAbbr: "дн.",
  noSessions: "Пока нет сессий",
  untitled: "Без названия",
  sessionsOnDate: "Сессии за {{date}}",
  moreCount: "+ещё {{count}}…",
  hint: "Наведите на день, чтобы увидеть активность; клик — разбор дня по проектам с токенами и затратами",
  loading: "Загрузка…",
  total: "Всего",
  failedHelp: "Не удалось загрузить — щёлкните день ещё раз, чтобы повторить.",
  partialHelp: "Неполный итог — часть чатов не загрузилась.",
};

const UI_KEYS = Object.keys(EN_UI);

// CLDR abbreviation for a date part. Dates use UTC noon so no timezone
// can shift them; a single trailing period (CLDR style "janv.") is dropped.
// calendar is pinned to "gregory": several locales (e.g. fa-IR, ar) default
// to a non-Gregorian calendar, whose month names would be wrong for the
// Gregorian grid this plugin renders.
function abbrev(tag, option, date) {
  const formatted = new Intl.DateTimeFormat(tag, { ...option, timeZone: "UTC", calendar: "gregory" }).format(date);
  return formatted.replace(/\.$/u, "");
}

// 2026-01-04 is a Sunday: columns start at Sunday, top to bottom.
function weekdays(tag) {
  return Array.from({ length: 7 }, (_, i) =>
    abbrev(tag, { weekday: "short" }, new Date(Date.UTC(2026, 0, 4 + i, 12))));
}

function months(tag) {
  return Array.from({ length: 12 }, (_, i) =>
    abbrev(tag, { month: "short" }, new Date(Date.UTC(2026, i, 15, 12))));
}

// Which primary language ICU actually resolved for the tag. When the local
// ICU build has no CLDR data for the language it silently substitutes the
// system default locale, so a mismatch here means the requested language has
// no local CLDR data and its date names would be from a foreign language.
function resolvedLanguage(tag) {
  const fmt = new Intl.DateTimeFormat(tag, { month: "short", timeZone: "UTC", calendar: "gregory" });
  return fmt.resolvedOptions().locale.split("-")[0];
}

function catalog(strings, tag, nativeDateNames) {
  const out = {};
  for (const key of UI_KEYS) out[key] = strings[key];
  const wd = nativeDateNames ? nativeDateNames.wd : weekdays(tag);
  const mo = nativeDateNames ? nativeDateNames.mo : months(tag);
  wd.forEach((name, i) => (out["wd." + i] = name));
  mo.forEach((name, i) => (out["mo." + i] = name));
  return out;
}

async function readParts() {
  const merged = {};
  const missing = [];
  for (const part of ["a", "b", "c", "d", "e"]) {
    try {
      const raw = await readFile(join(HERE, `ui-strings.${part}.json`), "utf8");
      Object.assign(merged, JSON.parse(raw));
    } catch (e) {
      // Only a genuinely missing part file falls back; a JSON parse error or
      // any other read failure must crash the script with the file name.
      if (e.code !== "ENOENT") throw e;
      missing.push(part);
    }
  }
  return { merged, missing };
}

const { merged: parts, missing } = await readParts();
if (missing.length > 0) {
  console.warn(`! ui-strings parts not found: ${missing.join(", ")} (their languages fall back to English UI strings)`);
}

await mkdir(LOCALES_DIR, { recursive: true });

const fallbacks = [];
const noCldr = [];
let written = 0;

for (const [id, tag] of Object.entries(TAGS)) {
  const strings = id === "en" ? EN_UI : id === "ru" ? RU_UI : (parts[id] ?? EN_UI);
  if (id !== "en" && id !== "ru" && parts[id] == null) fallbacks.push(id);
  // Fill any gaps in a translated batch so no key is ever missing.
  for (const key of UI_KEYS) if (strings[key] === undefined) strings[key] = EN_UI[key];

  // No local CLDR data for the tag means ICU silently resolved a different
  // language; prefer consistent English date names over the wrong language.
  const nativeDateNames =
    resolvedLanguage(tag) === tag.split("-")[0] ? null : { wd: weekdays("en"), mo: months("en") };
  if (nativeDateNames) noCldr.push(id);

  const cat = catalog(strings, tag, nativeDateNames);

  const path = join(LOCALES_DIR, `${id}.json`);
  await writeFile(path, JSON.stringify(cat, null, 2) + "\n", "utf8");
  written++;
}

console.log(`Wrote ${written} catalogs to locales/`);
if (fallbacks.length > 0) console.log(`UI strings fell back to English for: ${fallbacks.join(", ")}`);
if (noCldr.length > 0) console.warn(`! CLDR data missing locally, English date names used for: ${noCldr.join(", ")}`);
