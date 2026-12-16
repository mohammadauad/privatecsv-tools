import { describe, expect, it } from "vitest";
import {
  durationMs,
  eventsToRows,
  fold,
  guessIcsColumns,
  parseIcs,
  parseTime,
  rowsToIcs,
  unfold,
} from "./ics";

const GOOGLE = [
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "X-WR-CALNAME:Team",
  "BEGIN:VTIMEZONE",
  "TZID:Europe/Paris",
  "BEGIN:STANDARD",
  "DTSTART:19701025T030000",
  "END:STANDARD",
  "END:VTIMEZONE",
  "BEGIN:VEVENT",
  "DTSTART:20261103T090000Z",
  "DTEND:20261103T100000Z",
  "SUMMARY:Weekly sync\\, product",
  "LOCATION:Room 4",
  "DESCRIPTION:Agenda:\\n1. Roadmap\\n2. Bugs; with a very long line that keeps going so that it",
  "  is folded by the exporting calendar",
  "ORGANIZER;CN=Ana García:mailto:ana@example.com",
  "ATTENDEE;CN=Liam:mailto:liam@example.com",
  "ATTENDEE:mailto:kenji@example.com",
  "RRULE:FREQ=WEEKLY;BYDAY=TU",
  "UID:abc@google.com",
  "BEGIN:VALARM",
  "TRIGGER:-PT10M",
  "DESCRIPTION:Reminder",
  "END:VALARM",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;VALUE=DATE:20261224",
  "DTEND;VALUE=DATE:20261227",
  "SUMMARY:Holidays",
  "UID:hol@x",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "DTSTART;TZID=Europe/Paris:20261102T143000",
  "DURATION:PT1H30M",
  "SUMMARY:Dentist",
  "UID:den@x",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("parseIcs", () => {
  it("unfolds lines and skips alarms and time zone blocks", () => {
    expect(unfold("A:b\r\n c\nD:e")).toEqual(["A:bc", "D:e"]);
    const { events, calendarName } = parseIcs(GOOGLE);
    expect(calendarName).toBe("Team");
    expect(events).toHaveLength(3);
    expect(events[0]!.description).toBe(
      "Agenda:\n1. Roadmap\n2. Bugs; with a very long line that keeps going so that it is folded by the exporting calendar",
    );
    expect(events[0]!.organizer).toBe("Ana García <ana@example.com>");
    expect(events[0]!.attendees).toEqual(["Liam <liam@example.com>", "kenji@example.com"]);
  });

  it("writes Google Calendar columns, converting UTC to a time zone", () => {
    const rows = eventsToRows(parseIcs(GOOGLE).events, { style: "iso", zone: "Europe/Paris" });
    expect(rows[0]).toEqual([
      "Subject",
      "Start Date",
      "Start Time",
      "End Date",
      "End Time",
      "All Day Event",
      "Time Zone",
      "Location",
      "Description",
      "Organizer",
      "Attendees",
      "Recurrence",
      "UID",
    ]);
    // Sorted by start: dentist (2 Nov), sync (3 Nov), holidays (24 Dec).
    expect(rows[1]!.slice(0, 7)).toEqual([
      "Dentist",
      "2026-11-02",
      "14:30",
      "2026-11-02",
      "16:00",
      "False",
      "Europe/Paris",
    ]);
    expect(rows[2]!.slice(0, 7)).toEqual([
      "Weekly sync, product",
      "2026-11-03",
      "10:00",
      "2026-11-03",
      "11:00",
      "False",
      "Europe/Paris",
    ]);
    expect(rows[2]![11]).toBe("FREQ=WEEKLY;BYDAY=TU");
    // All-day DTEND is exclusive: the event ends on the 26th.
    expect(rows[3]!.slice(0, 7)).toEqual([
      "Holidays",
      "2026-12-24",
      "",
      "2026-12-26",
      "",
      "True",
      "",
    ]);
  });

  it("can keep UTC and use Google's US format", () => {
    const rows = eventsToRows(parseIcs(GOOGLE).events, { style: "google", zone: null });
    expect(rows[2]!.slice(1, 7)).toEqual([
      "11/03/2026",
      "9:00 AM",
      "11/03/2026",
      "10:00 AM",
      "False",
      "UTC",
    ]);
  });

  it("rejects other files", () => {
    expect(() => parseIcs("BEGIN:VCARD\nEND:VCARD")).toThrow(/not an iCalendar/);
  });

  it("reads durations", () => {
    expect(durationMs("P1DT2H")).toBe(26 * 3600000);
    expect(durationMs("PT45M")).toBe(45 * 60000);
    expect(durationMs("nope")).toBeNull();
  });
});

describe("rowsToIcs", () => {
  it("guesses columns and parses times", () => {
    expect(
      guessIcsColumns([
        "Subject",
        "Start Date",
        "Start Time",
        "End Date",
        "End Time",
        "All Day Event",
        "Description",
        "Location",
      ]),
    ).toEqual({
      subject: 0,
      startDate: 1,
      startTime: 2,
      endDate: 3,
      endTime: 4,
      allDay: 5,
      location: 7,
      description: 6,
    });
    expect(parseTime("2:30 PM")).toEqual({ hour: 14, minute: 30 });
    expect(parseTime("12am")).toEqual({ hour: 0, minute: 0 });
    expect(parseTime("14h05")).toEqual({ hour: 14, minute: 5 });
    expect(parseTime("1430")).toEqual({ hour: 14, minute: 30 });
    expect(parseTime("25:00")).toBeNull();
  });

  it("writes timed, all-day and default-length events", () => {
    const columns = guessIcsColumns([
      "Title",
      "Date",
      "Start Time",
      "End Time",
      "Location",
      "Notes",
    ]);
    const result = rowsToIcs(
      [
        ["Kick-off, Q1", "11/03/2026", "9:00 AM", "10:30 AM", "Room 4", "Line 1\nLine 2"],
        ["Offsite", "11/05/2026", "", "", "", ""],
        ["Call", "2026-11-06 14:00", "", "", "", ""],
        ["No date", "", "", "", "", ""],
      ],
      columns,
      {
        dateOrder: "mdy",
        defaultMinutes: 60,
        calendarName: "Team",
        now: new Date(Date.UTC(2026, 10, 26, 8, 0, 0)),
      },
    );
    expect(result.events).toBe(3);
    expect(result.skipped).toEqual([5]);
    const lines = result.ics.split("\r\n");
    expect(lines.slice(0, 6)).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//PrivateCSV//CSV to ICS//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Team",
    ]);
    expect(lines).toContain("DTSTART:20261103T090000");
    expect(lines).toContain("DTEND:20261103T103000");
    expect(lines).toContain("SUMMARY:Kick-off\\, Q1");
    expect(lines).toContain("DESCRIPTION:Line 1\\nLine 2");
    expect(lines).toContain("DTSTART;VALUE=DATE:20261105");
    expect(lines).toContain("DTEND;VALUE=DATE:20261106");
    expect(lines).toContain("DTSTART:20261106T140000");
    expect(lines).toContain("DTEND:20261106T150000");
    expect(lines).toContain("DTSTAMP:20261126T080000Z");

    // And back.
    const rows = eventsToRows(parseIcs(result.ics).events, { style: "iso", zone: null });
    expect(rows[1]!.slice(0, 9)).toEqual([
      "Kick-off, Q1",
      "2026-11-03",
      "09:00",
      "2026-11-03",
      "10:30",
      "False",
      "",
      "Room 4",
      "Line 1\nLine 2",
    ]);
    expect(rows[2]!.slice(0, 6)).toEqual(["Offsite", "2026-11-05", "", "2026-11-05", "", "True"]);
  });

  it("folds long lines at 75 octets without splitting characters", () => {
    const line = `DESCRIPTION:${"é".repeat(60)}`;
    const folded = fold(line);
    for (const part of folded.split("\r\n"))
      expect(new TextEncoder().encode(part).length).toBeLessThanOrEqual(75);
    expect(unfold(folded)).toEqual([line]);
  });
});
