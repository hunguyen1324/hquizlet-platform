import { apiFetch } from "./client";

export type StreamComment = {
  id: number;
  authorId: number;
  authorName: string;
  body: string;
  createdAt: string;
};

export type StreamPost = StreamComment & {
  title: string;
  pinned: boolean;
  kind: "announcement" | "assignment_created" | "study_set_added" | "live_started";
  refType: string;
  refId: number | null;
  commentCount: number;
  comments: StreamComment[];
};

export function classStream(token: string, classId: number) {
  const base = `/v1/classes/${classId}/stream`;
  const write = (path: string, method: string, data?: unknown) =>
    apiFetch<void>(base + path, token, { method, body: JSON.stringify(data) });
  return {
    list: (cursor?: string) => apiFetch<{ posts: StreamPost[]; nextCursor: string }>(base, token, {}, { cursor }),
    create: (title: string, body: string, pinned: boolean) => write("", "POST", { title, body, pinned }),
    update: (id: number, data: Partial<Pick<StreamPost, "title" | "body" | "pinned">>) => write(`/${id}`, "PATCH", data),
    remove: (id: number) => write(`/${id}`, "DELETE"),
    comments: (id: number) => apiFetch<StreamComment[]>(`${base}/${id}/comments`, token),
    comment: (id: number, body: string) => write(`/${id}/comments`, "POST", { body }),
    removeComment: (id: number, comment: number) => write(`/${id}/comments/${comment}`, "DELETE"),
  };
}
