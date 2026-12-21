import { apiFetch } from "./client";

export type ModuleKind = "study_set" | "video" | "document" | "assignment";
export type ModuleChoice = { itemType: ModuleKind; itemId: number; title: string };
export type ModuleItem = ModuleChoice & { id: number; note: string };
export type ModuleDraft = { title: string; description: string; published: boolean };
export type ClassModule = ModuleDraft & { id: number; items: ModuleItem[] };

export function classModulesApi(token: string, classId: number) {
  const base = `/v1/classes/${classId}/modules`;
  const write = (path: string, method: string, body?: unknown) =>
    apiFetch<void>(base + path, token, { method, body: JSON.stringify(body) });

  return {
    list: () => apiFetch<ClassModule[]>(base, token),
    choices: () => apiFetch<ModuleChoice[]>(base + "?picker=1", token),
    save: (draft: ModuleDraft, id?: number) =>
      id ? write("/" + id, "PUT", draft) : write("", "POST", draft),
    remove: (id: number) => write("/" + id, "DELETE"),
    reorder: (moduleIds: number[]) => write("/reorder", "PUT", { moduleIds }),
    attach: (id: number, itemType: ModuleKind, itemId: number, note: string) =>
      write(`/${id}/items`, "POST", { itemType, itemId, note }),
    detach: (id: number, itemId: number) => write(`/${id}/items/${itemId}`, "DELETE"),
    reorderItems: (id: number, itemIds: number[]) =>
      write(`/${id}/items/reorder`, "PUT", { itemIds }),
  };
}
