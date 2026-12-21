import { apiFetch } from "./client";

export type GoalSettings = { enabled: boolean; targetXp: number; targetSessions: number };
type Progress = { xp: number; sessions: number; streakDays: number; completedGoal: boolean };
export type WeeklyGoals = {
  goal: GoalSettings & { weekStart: string; weekEnd: string };
  myProgress: Progress & { rank: number };
  classSummary: { completedMembers: number; totalMembers: number; completionPct: number };
  leaderboard: (Progress & { userId: number; name: string })[];
};

export const classGoalsApi = {
  sync: (token: string, id: number, signal?: AbortSignal) =>
    apiFetch<{ synced: boolean }>(`/v1/classes/${id}/goals/sync`, token, { method: "POST", signal }),
  weekly: (token: string, id: number, signal?: AbortSignal) =>
    apiFetch<WeeklyGoals>(`/v1/classes/${id}/goals/weekly`, token, { signal }),
  update: (token: string, id: number, settings: GoalSettings) =>
    apiFetch<GoalSettings>(`/v1/classes/${id}/goals/weekly`, token, {
      method: "PUT", body: JSON.stringify(settings),
    }),
};
