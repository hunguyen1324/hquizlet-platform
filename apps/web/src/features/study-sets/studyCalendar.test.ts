import { expect, it } from "vitest";
import { studyCalendarUrl } from "./studyCalendar";

it("opens a 15 minute draft across midnight with only the canonical set link", () => {
  const url = new URL(studyCalendarUrl("https://example.org", 42, "Nghe & 読解 #1", Date.parse("2027-01-02T23:44:59Z")));
  expect(url.hostname).toBe("calendar.google.com");
  expect(url.searchParams.get("action")).toBe("TEMPLATE");
  expect(url.searchParams.get("text")).toBe("Học Nghe & 読解 #1 trên HQuizlet");
  expect(url.searchParams.get("dates")).toBe("20270102T234500Z/20270103T000000Z");
  expect(url.searchParams.get("details")).toContain("https://example.org/study-sets/42");
});
