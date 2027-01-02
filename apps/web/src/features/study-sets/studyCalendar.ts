export function studyCalendarUrl(origin: string, id: number, title: string, now = Date.now()) {
  const quarter = 15 * 60_000;
  const start = (Math.floor(now / quarter) + 1) * quarter;
  const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(".000", "");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Học ${title} trên HQuizlet`,
    dates: `${utc(start)}/${utc(start + quarter)}`,
    details: `Mở học phần trên HQuizlet: ${new URL("/study-sets/" + id, origin).href}`,
  });
  return "https://calendar.google.com/calendar/render?" + params.toString();
}
