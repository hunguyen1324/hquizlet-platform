import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Readings from "./Readings";
import { orderQuiz } from "./ReadingQuiz";

const state = vi.hoisted(() => ({
  rows: [] as {
    lesson?: string[];
    id: string;
    title: string;
    text: string;
    url: string;
    publishedAt: string;
  }[],
}));
vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ user: { id: 1 }, token: "demo" }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: state.rows }),
}));
const sample = {
  lesson: ["雪の朝", "Buổi sáng", "雪が降る。", "Tuyết rơi."],
  url: "https://1minute-neta.com/",
  title: "Sample",
  id: "https://1minute-neta.com/?p=11666",
  publishedAt: "2026-08-13",
  text: "",
};
describe("Reading library", () => {
  it("ignores legacy lessons even without RSS text", () => {
    state.rows = [sample];
    const result = renderToStaticMarkup(<Readings />);
    expect(result).not.toContain("雪の朝");
    expect(result).not.toContain("Dịch nghĩa");
    expect(result).not.toContain("chưa có quyền xem toàn văn RSS");
    expect(result).not.toContain("Bản RSS");
    const q = orderQuiz("朝です。日が出た。学校へ行く。");
    expect(q.questions).toHaveLength(3);
    for (const item of q.questions)
      expect(item.choices[item.answer!]).toEqual(item.evidence);
  });
  it("offers an original only when supplied by the server", () => {
    state.rows = [{ ...sample, text: "original" }];
    const html = renderToStaticMarkup(<Readings />);
    expect(html).toContain("original");
    expect(html).not.toContain("chưa có quyền xem toàn văn RSS");
    expect(html).not.toContain("Bài luyện riêng");
    expect(html).not.toContain("Dịch nghĩa");
  });
  it("links new topics to the publisher", () => {
    state.rows = [{ ...sample, lesson: undefined, id: "new" }];
    expect(renderToStaticMarkup(<Readings />)).toContain("Đọc bài gốc");
  });
});
