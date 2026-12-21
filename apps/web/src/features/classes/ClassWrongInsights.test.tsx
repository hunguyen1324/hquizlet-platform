import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClassWrongInsights } from "./ClassWrongInsights";
import { classInsightsApi } from "../../lib/api/classInsights";
import { apiFetch } from "../../lib/api/client";

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "token" }) }));
vi.mock("../../lib/api/client", () => ({ apiFetch: vi.fn() }));

function render(canCreateReviewSet: boolean, count = 12) {
  const client = new QueryClient();
  client.setQueryData(["class-insights", 7], {
    hardCards: [],
    hardQuestions: Array.from({ length: count }, (_, i) => ({
      studySetId: 1, studySetTitle: "Lesson", questionKey: `q-${i}`, questionText: `Question ${i}`,
      linkedVocabTerms: ["apple"], wrongRatePct: 75, wrongCount: 3, totalAttempts: 4,
    })),
  });
  return renderToStaticMarkup(<QueryClientProvider client={client}>
    <ClassWrongInsights classId={7} canCreateReviewSet={canCreateReviewSet} />
  </QueryClientProvider>);
}

describe("ClassWrongInsights", () => {
  it("shows both categories, accuracy, links and ten initial selections", () => {
    const html = render(true);
    expect(html).toContain("Câu hỏi Quiz hay sai");
    expect(html).toContain("Từ vựng hay nhầm");
    expect(html).toContain("75% sai (3/4)");
    expect(html).toContain("apple");
    expect(html.match(/checked=""/g)).toHaveLength(10);
    expect(html).toContain("Tạo &amp; giao");
  });
  it("hides editing for viewers and shows empty state", () => {
    expect(render(false)).not.toContain("checkbox");
    expect(render(false)).not.toContain("Tạo &amp; giao");
    expect(render(true, 0)).toContain("Chưa ghi nhận");
  });
  it("posts only the selection to the class route", async () => {
    const selection = { title: "Review", mode: "flashcard" as const, flashcardIds: [9], quizQuestionKeys: [] };
    await classInsightsApi.create("token", 7, selection);
    expect(apiFetch).toHaveBeenCalledWith("/v1/classes/7/insights/review-set", "token",
      { method: "POST", body: JSON.stringify(selection) });
  });
});
