/**
 * iCalendar (.ics: Google Calendar, Outlook, Apple Calendar) <-> CSV. Columns follow Google
 * Calendar's CSV import (Subject, Start Date, Start Time, End Date, End Time, All Day Event...).
 */
import {
  compareDates,
  detectDateOrder,
  parseDate,
  type DateOrder,
  type DateParts,
} from "@/lib/bank/transactions";

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

// ---------------------------------------------------------------------------------------------
// Reading

interface Property {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Joins folded lines (a line break followed by a space or tab continues the previous line). */
export function unfold(text: string): string[] {
  return text.replace(/\r\n[ \t]|\n[ \t]|\r[ \t]/g, "").split(/\r\n|\r|\n/);
}

function parseProperty(line: string): Property | null {
  let i = 0;
  let quoted = false;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ":" && !quoted) break;
  }
  if (i >= line.length) return null;
  const [name, ...rawParams] = line.slice(0, i).split(";");
  const params: Record<string, string> = {};
  for (const param of rawParams) {
    const eq = param.indexOf("=");
    if (eq > 0)
      params[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name!.toUpperCase(), params, value: line.slice(i + 1) };
}

export function unescapeText(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

export interface IcsTime {
  date: DateParts;
  /** Null for all-day dates. */
  time: { hour: number; minute: number; second: number } | null;
  /** "UTC", an IANA zone from TZID, or "" for floating local time. */
  zone: string;
}

export function parseIcsTime(property: Property | undefined): IcsTime | null {
  if (!property) return null;
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(
    property.value.trim(),
  );
  if (!match) return null;
  const date = { year: +match[1]!, month: +match[2]!, day: +match[3]! };
  if (!match[4]) return { date, time: null, zone: "" };
  return {
    date,
    time: { hour: +match[4]!, minute: +match[5]!, second: +(match[6] ?? 0) },
    zone: match[7] ? "UTC" : (property.params.TZID ?? ""),
  };
}

export interface IcsEvent {
  summary: string;
  start: IcsTime | null;
  end: IcsTime | null;
  duration: string;
  location: string;
  description: string;
  organizer: string;
  attendees: string[];
  recurrence: string;
  status: string;
  categories: string;
  url: string;
  uid: string;
}

function person(property: Property): string {
  const email = property.value.replace(/^mailto:/i, "");
  const name = property.params.CN;
  return name && name !== email ? `${name} <${email}>` : email;
}

export function parseIcs(text: string): { events: IcsEvent[]; calendarName: string } {
  const lines = unfold(text.replace(/^\uFEFF/, ""));
  if (!lines.some((line) => /^BEGIN:VCALENDAR/i.test(line)))
    throw new Error("This is not an iCalendar file: no BEGIN:VCALENDAR line was found.");
  const events: IcsEvent[] = [];
  let calendarName = "";
  let current: Property[] | null = null;
  let depth = 0;
  for (const line of lines) {
    const property = parseProperty(line);
    if (!property) continue;
    if (property.name === "BEGIN") {
      if (property.value.toUpperCase() === "VEVENT" && depth === 0) current = [];
      else if (current) depth++;
      continue;
    }
    if (property.name === "END") {
      if (current && depth > 0) depth--;
      else if (current && property.value.toUpperCase() === "VEVENT") {
        events.push(toEvent(current));
        current = null;
      }
      continue;
    }
    if (current && depth === 0) current.push(property);
    else if (!current && property.name === "X-WR-CALNAME")
      calendarName = unescapeText(property.value);
  }
  return { events, calendarName };
}

function toEvent(properties: Property[]): IcsEvent {
  const get = (name: string) => properties.find((p) => p.name === name);
  const text = (name: string) => unescapeText(get(name)?.value ?? "").trim();
  return {
    summary: text("SUMMARY"),
    start: parseIcsTime(get("DTSTART")),
    end: parseIcsTime(get("DTEND") ?? get("DUE")),
    duration: get("DURATION")?.value ?? "",
    location: text("LOCATION"),
    description: text("DESCRIPTION"),
    organizer: get("ORGANIZER") ? person(get("ORGANIZER")!) : "",
    attendees: properties.filter((p) => p.name === "ATTENDEE").map(person),
    recurrence: get("RRULE")?.value ?? "",
    status: text("STATUS"),
    categories: text("CATEGORIES"),
    url: text("URL"),
    uid: text("UID"),
  };
}

/** P1DT2H30M -> milliseconds. */
export function durationMs(value: string): number | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value.trim(),
  );
  if (!match) return null;
  const [, sign, w, d, h, m, s] = match;
  const ms =
    ((+(w ?? 0) * 7 + +(d ?? 0)) * 86400 + +(h ?? 0) * 3600 + +(m ?? 0) * 60 + +(s ?? 0)) * 1000;
  return sign === "-" ? -ms : ms;
}

function addMs(t: IcsTime, ms: number): IcsTime {
  const base = Date.UTC(
    t.date.year,
    t.date.month - 1,
    t.date.day,
    t.time?.hour ?? 0,
    t.time?.minute ?? 0,
    t.time?.second ?? 0,
  );
  const d = new Date(base + ms);
  return {
    date: { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() },
    time: t.time
      ? { hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() }
      : null,
    zone: t.zone,
  };
}

/** UTC time -> wall-clock time in `zone` (an IANA name such as Europe/Paris). */
function toZone(t: IcsTime, zone: string): IcsTime {
  if (t.zone !== "UTC" || !t.time) return t;
  const instant = new Date(
    Date.UTC(t.date.year, t.date.month - 1, t.date.day, t.time.hour, t.time.minute, t.time.second),
  );
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(instant)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: { year: +parts.year!, month: +parts.month!, day: +parts.day! },
    time: { hour: +parts.hour!, minute: +parts.minute!, second: +parts.second! },
    zone,
  };
}

export interface IcsToCsvOptions {
  /** "iso": 2026-11-03 and 14:30. "google": 11/03/2026 and 2:30 PM, as Google Calendar imports. */
  style: "iso" | "google";
  /** Convert UTC times to this IANA zone; null keeps them in UTC. */
  zone: string | null;
}

function formatDate(date: DateParts, style: IcsToCsvOptions["style"]): string {
  return style === "google"
    ? `${pad(date.month)}/${pad(date.day)}/${pad(date.year, 4)}`
    : `${pad(date.year, 4)}-${pad(date.month)}-${pad(date.day)}`;
}

function formatTime(time: IcsTime["time"], style: IcsToCsvOptions["style"]): string {
  if (!time) return "";
  if (style === "iso") return `${pad(time.hour)}:${pad(time.minute)}`;
  const hour12 = time.hour % 12 || 12;
  return `${hour12}:${pad(time.minute)} ${time.hour < 12 ? "AM" : "PM"}`;
}

export function eventsToRows(events: IcsEvent[], options: IcsToCsvOptions): string[][] {
  const any = (pick: (e: IcsEvent) => string | number) =>
    events.some((e) => pick(e) !== "" && pick(e) !== 0);
  const optional: [string, (e: IcsEvent) => string, boolean][] = [
    ["Organizer", (e) => e.organizer, any((e) => e.organizer)],
    ["Attendees", (e) => e.attendees.join("; "), any((e) => e.attendees.length)],
    ["Recurrence", (e) => e.recurrence, any((e) => e.recurrence)],
    ["Status", (e) => e.status, any((e) => e.status)],
    ["Categories", (e) => e.categories, any((e) => e.categories)],
    ["URL", (e) => e.url, any((e) => e.url)],
  ];
  const header = [
    "Subject",
    "Start Date",
    "Start Time",
    "End Date",
    "End Time",
    "All Day Event",
    "Time Zone",
    "Location",
    "Description",
    ...optional.filter(([, , used]) => used).map(([name]) => name),
    "UID",
  ];
  const sorted = [...events].sort((a, b) =>
    a.start && b.start
      ? compareDates(a.start.date, b.start.date) ||
        (a.start.time?.hour ?? 0) - (b.start.time?.hour ?? 0) ||
        (a.start.time?.minute ?? 0) - (b.start.time?.minute ?? 0)
      : 0,
  );
  const rows = sorted.map((event) => {
    let start = event.start;
    let end = event.end;
    if (start && !end && event.duration) {
      const ms = durationMs(event.duration);
      if (ms !== null) end = addMs(start, ms);
    }
    const allDay = !!start && !start.time;
    // All-day DTEND is exclusive (the day after): show the last day of the event.
    if (allDay && end && !end.time) end = addMs(end, -86400000);
    if (allDay && !end && start) end = start;
    if (options.zone) {
      if (start) start = toZone(start, options.zone);
      if (end) end = toZone(end, options.zone);
    }
    return [
      event.summary,
      start ? formatDate(start.date, options.style) : "",
      allDay ? "" : formatTime(start?.time ?? null, options.style),
      end ? formatDate(end.date, options.style) : "",
      allDay ? "" : formatTime(end?.time ?? null, options.style),
      allDay ? "True" : "False",
      allDay ? "" : (start?.zone ?? ""),
      event.location,
      event.description,
      ...optional.filter(([, , used]) => used).map(([, pick]) => pick(event)),
      event.uid,
    ];
  });
  return [header, ...rows];
}

// ---------------------------------------------------------------------------------------------
// CSV -> ICS

export interface IcsColumns {
  subject: number;
  startDate: number;
  startTime: number;
  endDate: number;
  endTime: number;
  allDay: number;
  location: number;
  description: number;
}

const norm = (h: string) =>
  h
    .trim()
    .toLowerCase()
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ");

export function guessIcsColumns(headers: string[]): IcsColumns {
  const names = headers.map(norm);
  const used = new Set<number>();
  const find = (pattern: RegExp) => {
    const i = names.findIndex((name, j) => !used.has(j) && pattern.test(name));
    if (i >= 0) used.add(i);
    return i;
  };
  const startTime = find(/^(start time|begin time|from time|time|starts at time)$/);
  const endTime = find(/^(end time|finish time|to time|until time)$/);
  const startDate = find(
    /^(start date|begin date|from|date|start|starts|day|start datetime|event date|when)$/,
  );
  const endDate = find(/^(end date|end|finish|to|until|ends|end datetime)$/);
  const allDay = find(/^(all day( event)?|allday)$/);
  const subject = find(/^(subject|title|summary|event|event name|name|activity|session)$/);
  const location = find(/^(location|place|venue|room|where|address)$/);
  const description = find(/^(description|details|notes?|comments?|agenda)$/);
  return { subject, startDate, startTime, endDate, endTime, allDay, location, description };
}

/** "14:30", "2:30 PM", "2pm", "14h30", "1430" -> hours and minutes. */
export function parseTime(raw: string): { hour: number; minute: number } | null {
  const text = raw.trim().toLowerCase().replace(/\./g, "");
  if (!text) return null;
  const match =
    /^(\d{1,2})(?:[:h](\d{2}))?(?::(\d{2}))?\s*(am|pm|a|p)?$/.exec(text) ??
    /^(\d{2})(\d{2})()()$/.exec(text);
  if (!match) return null;
  let hour = +match[1]!;
  const minute = +(match[2] || 0);
  const meridiem = match[4];
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem.startsWith("p") && hour < 12) hour += 12;
    if (meridiem.startsWith("a") && hour === 12) hour = 0;
  }
  return hour < 24 && minute < 60 ? { hour, minute } : null;
}

/** Splits "2026-11-03 14:30" or "11/3/2026 2:30 PM" into its date and time parts. */
function splitDateTime(raw: string): [string, string] {
  const text = raw.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})[T ](.+)$/.exec(text);
  if (iso) return [iso[1]!, iso[2]!.replace(/(:\d{2})(:\d{2})?(\.\d+)?Z?$/, "$1")];
  const other = /^(\S+)\s+(\d{1,2}(?::\d{2})?(?::\d{2})?\s*(?:[ap]\.?m\.?)?)$/i.exec(text);
  return other ? [other[1]!, other[2]!] : [text, ""];
}

const TRUE = /^(true|yes|y|1|x|oui|si|ja)$/i;

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Folds a content line at 75 octets, as RFC 5545 requires, without splitting a character. */
export function fold(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

const stamp = (d: DateParts, t: { hour: number; minute: number } | null) =>
  `${pad(d.year, 4)}${pad(d.month)}${pad(d.day)}${t ? `T${pad(t.hour)}${pad(t.minute)}00` : ""}`;

function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

export interface CsvToIcsOptions {
  dateOrder: DateOrder;
  /** Length of events without an end time, in minutes. */
  defaultMinutes: number;
  calendarName: string;
  /** Written as DTSTAMP; fixed in tests. */
  now?: Date;
}

export interface CsvToIcsResult {
  ics: string;
  events: number;
  skipped: number[];
}

export function detectRowsDateOrder(body: string[][], columns: IcsColumns) {
  const values = [columns.startDate, columns.endDate]
    .filter((i) => i >= 0)
    .flatMap((i) => body.map((row) => splitDateTime(row[i] ?? "")[0]));
  return detectDateOrder(values);
}

export function rowsToIcs(
  body: string[][],
  columns: IcsColumns,
  options: CsvToIcsOptions,
): CsvToIcsResult {
  const now = options.now ?? new Date();
  const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const cell = (row: string[], i: number) => (i >= 0 ? (row[i] ?? "").trim() : "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//PrivateCSV//CSV to ICS//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...(options.calendarName ? [`X-WR-CALNAME:${escapeText(options.calendarName)}`] : []),
  ];
  const skipped: number[] = [];
  const seen = new Map<string, number>();
  let events = 0;
  body.forEach((row, index) => {
    if (row.every((value) => value.trim() === "")) return;
    const [startDateText, startTimeInline] = splitDateTime(cell(row, columns.startDate));
    const startDate = parseDate(startDateText, options.dateOrder);
    if (!startDate) {
      skipped.push(index + 2);
      return;
    }
    const allDayFlag = TRUE.test(cell(row, columns.allDay));
    const startTime = allDayFlag
      ? null
      : parseTime(cell(row, columns.startTime) || startTimeInline);
    const [endDateText, endTimeInline] = splitDateTime(cell(row, columns.endDate));
    const endDate = parseDate(endDateText, options.dateOrder) ?? startDate;
    const endTime = allDayFlag ? null : parseTime(cell(row, columns.endTime) || endTimeInline);

    let dtstart: string;
    let dtend: string;
    if (!startTime) {
      // All-day: DTEND is the day after the last day.
      const last = Date.UTC(endDate.year, endDate.month - 1, endDate.day);
      const after = new Date(
        Math.max(last, Date.UTC(startDate.year, startDate.month - 1, startDate.day)) + 86400000,
      );
      dtstart = `DTSTART;VALUE=DATE:${stamp(startDate, null)}`;
      dtend = `DTEND;VALUE=DATE:${stamp({ year: after.getUTCFullYear(), month: after.getUTCMonth() + 1, day: after.getUTCDate() }, null)}`;
    } else {
      let end: { date: DateParts; time: { hour: number; minute: number } };
      if (endTime) end = { date: endDate, time: endTime };
      else {
        const t = new Date(
          Date.UTC(
            startDate.year,
            startDate.month - 1,
            startDate.day,
            startTime.hour,
            startTime.minute,
          ) +
            options.defaultMinutes * 60000,
        );
        end = {
          date: { year: t.getUTCFullYear(), month: t.getUTCMonth() + 1, day: t.getUTCDate() },
          time: { hour: t.getUTCHours(), minute: t.getUTCMinutes() },
        };
      }
      dtstart = `DTSTART:${stamp(startDate, startTime)}`;
      dtend = `DTEND:${stamp(end.date, end.time)}`;
    }
    const subject = cell(row, columns.subject) || "Event";
    const key = `${dtstart}|${subject}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${hash(`${key}|${n}`)}-${stamp(startDate, startTime)}@privatecsv.com`,
      `DTSTAMP:${dtstamp}`,
      dtstart,
      dtend,
      fold(`SUMMARY:${escapeText(subject)}`),
    );
    const location = cell(row, columns.location);
    const description = cell(row, columns.description);
    if (location) lines.push(fold(`LOCATION:${escapeText(location)}`));
    if (description) lines.push(fold(`DESCRIPTION:${escapeText(description)}`));
    lines.push("END:VEVENT");
    events++;
  });
  lines.push("END:VCALENDAR", "");
  return { ics: lines.join("\r\n"), events, skipped };
}
