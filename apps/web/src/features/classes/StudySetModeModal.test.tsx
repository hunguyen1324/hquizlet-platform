import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { StudySetModeModal } from "./StudySetModeModal";
import { StudySetModeBadge } from "./StudySetModeBadge";
import { classStudySetModes } from "../../lib/api/classStudySetModes";
import { apiFetch } from "../../lib/api/client";

vi.mock("../../lib/api/client", () => ({ apiFetch: vi.fn() }));

const config = {
  deliveryMode: "exam", timeLimitMinutes: 45, maxAttempts: 1,
  shuffleQuestions: true, showExplanation: "after_submit", dueAt: "2026-12-22T12:00:00Z",
} as const;

it("renders the assigned mode and limits", () => {
  expect(renderToStaticMarkup(<StudySetModeBadge config={config} />)).toContain("Thi thật · 45p · 1 lượt");
  const html = renderToStaticMarkup(<StudySetModeModal config={config} classId={1} studySetId={2}
    token="token" onSaved={vi.fn()} onClose={vi.fn()} />);
  for (const label of ["Luyện tập", "Thi thật", "Live Game", "Trộn câu hỏi", "Không hiện"]) {
    expect(html).toContain(label);
  }
  expect(html).toMatch(/max="300"[^>]*value="45"/);
  expect(html).toMatch(/max="50"[^>]*value="1"/);
  expect(html).toContain('value="after_submit" selected');
  expect(html).toContain('type="checkbox" checked');
});

it("scopes reads and updates to the class and study set", async () => {
  await classStudySetModes.list("token", 1);
  await classStudySetModes.get("token", 1, 2);
  await classStudySetModes.update("token", 1, 2, config);
  const path = "/v1/classes/1/study-sets/2/mode";
  expect(apiFetch).toHaveBeenCalledWith("/v1/classes/1/study-set-modes", "token");
  expect(apiFetch).toHaveBeenCalledWith(path, "token");
  expect(apiFetch).toHaveBeenCalledWith(path, "token", { method: "PUT", body: JSON.stringify(config) });
});
