import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ClassModules, openModuleItem } from "./ClassModules";
import { classModulesApi } from "../../lib/api/classModules";
import { apiFetch } from "../../lib/api/client";

vi.mock("../auth/AuthContext", () => ({ useAuth: () => ({ token: "token" }) }));
vi.mock("../../lib/api/client", () => ({ apiFetch: vi.fn() }));

describe("ClassModules", () => {
  it("requires Read and only shows creation controls to managers", () => {
    const render = (...actions: string[]) =>
      renderToStaticMarkup(<ClassModules classId={12} actions={actions} />);
    expect(render()).toBe("");
    expect(render("class-module:Read")).toContain("Chương học");
    expect(render("class-module:Read")).not.toContain("Tạo chương");
    expect(render("class-module:Read", "class-module:Manage")).toContain("Tạo chương");
  });

  it("opens the study set by resource ID and routes other types to their tabs", () => {
    const callbacks = { onOpenSet: vi.fn(), onNavigateTab: vi.fn() };
    for (const itemType of ["study_set", "video", "document", "assignment"] as const) {
      openModuleItem({ itemType, itemId: 43, title: "Lesson" }, callbacks);
    }
    expect(callbacks.onOpenSet.mock.calls).toEqual([[43]]);
    expect(callbacks.onNavigateTab.mock.calls).toEqual([["videos"], ["documents"], ["assignments"]]);
  });

  it("distinguishes resource IDs from module item IDs", async () => {
    const api = classModulesApi("token", 12);
    await api.choices();
    await api.attach(4, "video", 43, "Xem trước");
    await api.reorderItems(4, [9, 8]);
    await api.detach(4, 9);
    await api.reorder([4, 2]);
    const base = "/v1/classes/12/modules";
    expect(apiFetch).toHaveBeenCalledWith(base + "?picker=1", "token");
    expect(apiFetch).toHaveBeenCalledWith(base + "/4/items", "token", {
      method: "POST", body: JSON.stringify({ itemType: "video", itemId: 43, note: "Xem trước" }),
    });
    expect(apiFetch).toHaveBeenCalledWith(base + "/4/items/reorder", "token", {
      method: "PUT", body: '{"itemIds":[9,8]}',
    });
    expect(apiFetch).toHaveBeenCalledWith(base + "/4/items/9", "token", { method: "DELETE", body: undefined });
    expect(apiFetch).toHaveBeenCalledWith(base + "/reorder", "token", {
      method: "PUT", body: '{"moduleIds":[4,2]}',
    });
  });
});
