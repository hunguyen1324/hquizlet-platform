import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { classStream, type StreamPost } from "../../lib/api/classStream";
import { ClassStream, StreamCard } from "./ClassStream";

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "", user: { id: 7 } }) }));

it("allows assistants to compose without pinning", () => {
  const render = (...actions: string[]) => renderToStaticMarkup(
    <ClassStream classId={1} actions={actions.map(x => "class-stream:" + x)} />);
  expect(render("Read")).not.toContain("Đăng thông báo");
  expect(render("Read", "Post")).toContain("Đăng thông báo");
  expect(render("Read", "Post")).not.toContain("Ghim lên đầu");
  expect(render("Read", "Post", "Moderate")).toContain("Ghim lên đầu");
});

it("shows event and preview with author-only delete controls", () => {
  const comment = { id: 1, authorId: 7, authorName: "Lan", body: "Xin chào", createdAt: new Date().toISOString() };
  const post: StreamPost = { ...comment, authorId: 8, kind: "assignment_created", pinned: true,
    title: "Toán", refType: "assignment", refId: 1, comments: [comment], commentCount: 4 };
  const html = renderToStaticMarkup(<StreamCard post={post} api={classStream("", 1)} uid={7}
    mod={false} busy={false} canComment run={async () => {}} reload={async () => {}} />);
  for (const label of ["Ghim", "Bài tập mới", "Xem tất cả 4 bình luận", "Xóa bình luận", "Ctrl+Enter"]) {
    expect(html).toContain(label);
  }
  expect(html).not.toContain("Xóa bài");
});
