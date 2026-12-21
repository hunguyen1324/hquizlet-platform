import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { QuestionExplanation } from "./QuestionExplanation";

describe("QuestionExplanation", () => {
  it("renders Giải thích, Từ vựng, and Ngữ pháp tabs when studySetId is provided", () => {
    const qc = new QueryClient();
    const markup = renderToStaticMarkup(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <QuestionExplanation
            studySetId={42}
            questionKey="q-1"
            questionText="スポーツで（汗）をかいたので、シャワーをあびた。"
            correctAnswer="あせ"
            answerExplanation="Giải thích chi tiết"
          >
            <p>Nội dung giải thích</p>
          </QuestionExplanation>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(markup).toContain("Giải thích");
    expect(markup).toContain("Từ vựng");
    expect(markup).toContain("Ngữ pháp");
    expect(markup).toContain("Nội dung giải thích");
  });

  it("renders only children when studySetId is omitted", () => {
    const markup = renderToStaticMarkup(
      <QuestionExplanation questionKey="q-1" questionText="hello">
        <p>Plain explanation</p>
      </QuestionExplanation>,
    );
    expect(markup).toContain("Plain explanation");
    expect(markup).not.toContain("Từ vựng");
  });
});
