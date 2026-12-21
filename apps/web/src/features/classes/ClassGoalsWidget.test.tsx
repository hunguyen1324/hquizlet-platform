import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GoalsCard } from "./ClassGoalsWidget";
import type { WeeklyGoals } from "../../lib/api/classGoals";

const progress = { xp: 190, sessions: 2, streakDays: 4, completedGoal: true };
const data: WeeklyGoals = {
  goal: { targetXp: 150, targetSessions: 3, enabled: true, weekStart: "2026-12-21", weekEnd: "2026-12-27" },
  myProgress: { ...progress, rank: 1 },
  classSummary: { completedMembers: 6, totalMembers: 8, completionPct: 75 },
  leaderboard: Array.from({ length: 6 }, (_, i) => ({ ...progress, userId: i + 1, name: `Bạn ${i + 1}` })),
};

describe("ClassGoalsWidget", () => {
  it("shows real XP, capped progress, streak, summary and top five", () => {
    const html = renderToStaticMarkup(<GoalsCard data={data} canManage={false} save={vi.fn()} />);
    for (const label of ["190 / 150 XP", 'value="150"', "2 / 3 phiên học", "4 ngày liên tiếp", "75%", "Bạn 5", "Bạn đã đạt"]) {
      expect(html).toContain(label);
    }
    expect(html).not.toContain("Bạn 6");
    expect(html).not.toContain("Chỉnh mục tiêu tuần");
  });

  it("keeps settings available when disabled and hides private rankings", () => {
    const hidden = { ...data, goal: { ...data.goal, enabled: false }, leaderboard: [] };
    const html = renderToStaticMarkup(<GoalsCard data={hidden} canManage save={vi.fn()} />);
    expect(html).toContain("Chỉnh mục tiêu tuần");
    expect(html).toContain("đang tắt");
    expect(html).not.toContain("<progress");
    expect(html).not.toContain("Xếp hạng");
  });
});
