import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Readings from "./Readings";
import { practice } from "./practice";

const state = vi.hoisted(() => ({
  rows: [] as {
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
  url: "https://1minute-neta.com/",
  title: "Sample",
  id: "https://1minute-neta.com/?p=11666",
  publishedAt: "2026-08-13",
  text: "",
};
describe("Reading library", () => {
  it("matches the practice lesson and offers translation", () => {
    state.rows = [sample];
    const result = renderToStaticMarkup(<Readings />);
    expect(result).toContain("雪の朝");
    expect(result).toContain("Dịch nghĩa");
    expect(result).toContain("chưa có quyền xem toàn văn RSS");
    expect(result).not.toContain("Bản RSS");
    for (const [, , jp, vi] of Object.values(practice))
      expect(jp.split("\n").length).toBe(vi.split("\n").length);
  });
  it("offers an original only when supplied by the server", () => {
    state.rows = [{ ...sample, text: "original" }];
    const html = renderToStaticMarkup(<Readings />);
    expect(html).toContain("original");
    expect(html).not.toContain("chưa có quyền xem toàn văn RSS");
    expect(html).toContain("Bài luyện riêng");
    expect(html).not.toContain("Dịch nghĩa");
  });
  it("links new topics to the publisher", () => {
    state.rows = [{ ...sample, id: "new" }];
    expect(renderToStaticMarkup(<Readings />)).toContain("Đọc bài gốc");
  });
});
