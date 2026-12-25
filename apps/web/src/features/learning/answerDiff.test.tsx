import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  cleanAnswerString,
  computeAnswerDiff,
  levenshteinDistance,
  isFuzzyMatch,
  checkWrittenAnswer,
} from "./answerDiff";
import { sanitizeSpeechText, detectSpeechLang } from "./speechAudio";
import { WrittenDiffFeedback } from "./WrittenDiffFeedback";
import { LearnSettingsDialog, defaultLearnSettings } from "./LearnSettingsDialog";
import { MatchStartScreen } from "./MatchStartScreen";

const noop = () => {};

describe("answerDiff utilities", () => {
  it("strips parenthetical notes and quote punctuation when ignoreParentheses is enabled", () => {
    expect(cleanAnswerString("たいがく (nghỉ học, bỏ học THÓAI HỌC)", true)).toBe("たいがく");
    expect(cleanAnswerString('たいがく（退学）[N3] "たいがく"', true)).toBe("たいがく たいがく");
    expect(cleanAnswerString("たいがく (nghỉ học)", false)).toBe("たいがく (nghỉ học)");
  });

  it("computes character-level diff for Japanese and Vietnamese answers", () => {
    const diff = computeAnswerDiff("退", "たいがく (nghỉ học)");
    expect(diff.some((p) => p.removed && p.value === "退")).toBe(true);
    expect(diff.some((p) => p.added && p.value === "たいがく (nghỉ học)")).toBe(true);

    const typoDiff = computeAnswerDiff("taigaku", "taigoku");
    expect(typoDiff).toEqual([
      { value: "taig" },
      { value: "a", removed: true },
      { value: "o", added: true },
      { value: "ku" },
    ]);
  });

  it("computes Levenshtein distance and fuzzy match tolerance", () => {
    expect(levenshteinDistance("hello", "helo")).toBe(1);
    expect(levenshteinDistance("computer", "computre")).toBe(2);
    expect(isFuzzyMatch("dictionary", "dictionry")).toBe(true);
    expect(isFuzzyMatch("cat", "dog")).toBe(false);
  });

  it("checks written answers with ignoreParentheses and spellingTolerance", () => {
    expect(
      checkWrittenAnswer("たいがく", "たいがく (nghỉ học)", {
        ignoreParentheses: true,
        spellingTolerance: false,
      }),
    ).toBe(true);

    expect(
      checkWrittenAnswer("dictionry", "dictionary", {
        ignoreParentheses: true,
        spellingTolerance: true,
      }),
    ).toBe(true);

    expect(
      checkWrittenAnswer("退", "たいがく (nghỉ học)", {
        ignoreParentheses: true,
        spellingTolerance: false,
      }),
    ).toBe(false);
  });
});

describe("speechAudio helpers", () => {
  it("sanitizes parenthetical hints and detects language automatically", () => {
    expect(sanitizeSpeechText("たいがく (nghỉ học)")).toBe("たいがく");
    expect(detectSpeechLang("退学")).toBe("ja-JP");
    expect(detectSpeechLang("たいがく")).toBe("ja-JP");
    expect(detectSpeechLang("안녕하세요")).toBe("ko-KR");
    expect(detectSpeechLang("Định nghĩa tiếng Việt")).toBe("vi-VN");
    expect(detectSpeechLang("vocabulary")).toBe("en-US");
  });
});

describe("UI components for diff, learn options, and match stepper", () => {
  it("renders red and green character diff highlights in WrittenDiffFeedback", () => {
    const html = renderToStaticMarkup(
      <WrittenDiffFeedback
        userAnswer="退"
        correctAnswer="たいがく (nghỉ học)"
        requireRetype
      />,
    );
    expect(html).toContain("Câu trả lời của bạn:");
    expect(html).toContain("Đáp án đúng là:");
    expect(html).toContain("Vui lòng gõ lại chính xác đáp án");
    expect(html).toContain("diff-mark--wrong");
    expect(html).toContain("diff-mark--expected");
  });

  it("renders all Learn options including Audio and per-type Answer With controls", () => {
    const html = renderToStaticMarkup(
      <LearnSettingsDialog
        settings={defaultLearnSettings(25)}
        totalCards={25}
        starredCount={3}
        onChange={noop}
        onClose={noop}
      />,
    );
    expect(html).toContain("Tùy chọn học");
    expect(html).toContain("Âm thanh");
    expect(html).toContain("Số thẻ mỗi phiên");
    expect(html).toContain("Trả lời bằng (Answer With)");
    expect(html).toContain("Kiểm tra lỗi chính tả");
    expect(html).toContain("Chế độ chỉ Âm thanh");
    expect(html).toContain("Nghe trước khi trả lời");
    expect(html).toContain("Chỉ học thẻ có sao (3 thẻ)");
    expect(html).toContain("Bỏ qua trong ngoặc");
  });

  it("renders direct numeric input stepper for pair count in MatchStartScreen", () => {
    const html = renderToStaticMarkup(<MatchStartScreen totalCards={18} onStart={noop} />);
    expect(html).toContain('type="number"');
    expect(html).toContain('aria-label="Giảm số cặp"');
    expect(html).toContain('aria-label="Tăng số cặp"');
    expect(html).not.toContain("<select");
  });
});
