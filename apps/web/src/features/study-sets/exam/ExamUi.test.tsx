import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ExamBottomBar } from "./ExamBottomBar";
import { ExamGame } from "./ExamGame";
import { ExamTopBar } from "./ExamTopBar";
import type { QuizQuestionLike } from "./types";

const sampleQuestions: QuizQuestionLike[] = [
  {
    id: 1,
    questionType: "multiple_choice",
    questionText: "ここは (汚い) から、ほかの所へ行きましょう。",
    options: [
      { text: "きたない", isCorrect: true },
      { text: "せまい" },
      { text: "くさい" },
      { text: "うるさい" },
    ],
  },
];

describe("TOEIC exam chrome", () => {
  it("hides the audio toggle in ExamTopBar when exam mode locks audio", () => {
    const html = renderToStaticMarkup(
      <ExamTopBar
        currentPart="Listening"
        questionRange="1 - 6"
        totalQuestions={200}
        answeredCount={0}
        timeLeft={7200}
        onExit={() => {}}
        onSubmit={() => {}}
      />,
    );
    expect(html).toContain("IIG");
    expect(html).toContain("Listening: Questions 1 - 6 of 200");
    expect(html).toContain("← Thoát");
    expect(html).not.toContain("Tắt âm thanh");
    expect(html).not.toContain("Bật âm thanh");
  });

  it("renders the audio toggle inside ExamTopBar when volume control is enabled", () => {
    const html = renderToStaticMarkup(
      <ExamTopBar
        currentPart="Listening"
        questionRange="1 - 6"
        totalQuestions={200}
        answeredCount={0}
        timeLeft={7200}
        muted={false}
        onVolumeChange={() => {}}
        onSubmit={() => {}}
      />,
    );
    expect(html).toContain('title="Tắt âm thanh"');
    expect(html).toContain("🔊");
  });

  it("renders ExamBottomBar with Mark item for review and navigation buttons", () => {
    const html = renderToStaticMarkup(
      <ExamBottomBar
        isMarked={false}
        onToggleMark={() => {}}
        onOpenNavigator={() => {}}
        onPrev={() => {}}
        onNext={() => {}}
        canPrev={false}
        canNext={true}
      />,
    );
    expect(html).toContain("Mark item for review");
    expect(html).toContain("⊞");
    expect(html).toContain("‹");
    expect(html).toContain("›");
  });

  it("renders full-screen two-column TOEIC ExamGame without audio toggle in exam mode", () => {
    const html = renderToStaticMarkup(
      <ExamGame questions={sampleQuestions} lockAudio={true} onExit={() => {}} />,
    );
    expect(html).toContain("fixed inset-0");
    expect(html).toContain("Directions:");
    expect(html).toContain("Question");
    expect(html).toContain("Mark item for review");
    expect(html).not.toContain("Tắt âm thanh");
    expect(html).not.toContain("Bật âm thanh");
  });
});
