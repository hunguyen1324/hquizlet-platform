import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ProtectedQuizView } from "../../../lib/api/protectedQuiz";
import { formatClock, timeAgo } from "./quizHelpers";
import { QuizStartScreen } from "./QuizStartScreen";
import { QuizResult } from "./QuizResult";

vi.mock("../../../components/learning/ViewerWatermark", () => ({ ViewerWatermark: () => null }));

const base = { id: "s", mode: "practice" as const, instant: true, serverTime: "2026-10-18T00:00:00Z", submitted: false, answers: {}, results: {}, timeUsed: 0, page: [] };
const toeic = (currentIndex: number): ProtectedQuizView => ({
  ...base, total: 6, answered: 0, layout: "toeic", currentIndex,
  manifest: [{ number: 1, part: 3, group: 0 }, { number: 2, part: 3, group: 0 }, { number: 3, part: 3, group: 0 }, { number: 4, part: 4, group: 1 }, { number: 5, part: 4, group: 1 }, { number: 6, part: 5, group: 2 }],
});

describe("time formatting", () => {
  it("formats clocks and relative times", () => {
    expect(formatClock(65)).toBe("01:05");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(timeAgo("2026-10-18T00:00:00Z", Date.parse("2026-10-18T02:30:00Z"))).toBe("2 giờ trước");
  });
});

describe("rendering", () => {
  it("offers to resume an unfinished session", () => {
    const html = renderToStaticMarkup(<QuizStartScreen summary={{ total: 10, parts: {}, sessions: [], activeCount: 1, limit: 5, studySetId: 1 }}
      recent={[{ id: "a", studySetId: 1, mode: "exam", instant: false, layout: "default", startedAt: "2026-10-18T00:00:00Z", expiresAt: "2099-01-01T00:00:00Z", activeUntil: "2099-01-01T00:00:00Z", updatedAt: new Date().toISOString(), answered: 4, total: 10 }]}
      savedId={null} settings={{ layout: "default", part: 0, instant: true, minutes: 120, timedPractice: false }} setSettings={() => undefined}
      busy={false} error="" sessionLimitError={false} onStart={() => undefined} onOpen={() => undefined} studySetId={1} />);
    expect(html).toContain("Làm tiếp thi thử · 4/10 câu");
    expect(html).toContain("Luyện tập");
  });
  it("summarises a finished quiz", () => {
    const html = renderToStaticMarkup(<QuizResult view={{ ...toeic(0), layout: "default", submitted: true, score: 3, timeUsed: 125, answers: { 0: "a" }, results: { 0: true } }} onReview={() => undefined} onRestart={() => undefined} />);
    expect(html).toContain("Đúng 3/6 câu");
    expect(html).toContain("2 phút 5 giây");
  });
});
