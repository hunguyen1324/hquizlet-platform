import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ClassInviteQr } from "./ClassInviteQr";
import { ClassVideos } from "./ClassVideos";

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ token: "" }),
}));

describe("ClassInviteQr", () => {
  it("renders a framed QR card directly when variant is card", () => {
    vi.stubGlobal("window", { location: { origin: "https://example.com" } });
    const html = renderToStaticMarkup(<ClassInviteQr inviteCode="9T7RFZFD" variant="card" />);
    expect(html).toContain("class-invite-qr-card");
    expect(html).toContain("Mở liên kết tham gia");
    expect(html).not.toContain("<details");
    vi.unstubAllGlobals();
  });

  it("renders a collapsible QR block by default", () => {
    vi.stubGlobal("window", { location: { origin: "https://example.com" } });
    const html = renderToStaticMarkup(<ClassInviteQr inviteCode="9T7RFZFD" />);
    expect(html).toContain("<details");
    expect(html).toContain("Hiện mã QR");
    vi.unstubAllGlobals();
  });
});

describe("ClassVideos inline upload trigger", () => {
  it("shows an inline + Tải video button inside the Video tab when canUpload is enabled", () => {
    const html = renderToStaticMarkup(
      <ClassVideos classId={1} members={[]} canManage={true} canUpload={true} mode="videos" />,
    );
    expect(html).toContain("+ Tải video");
    expect(html).toContain("Thư viện video");
  });

  it("hides the inline upload button for students without upload permission", () => {
    const html = renderToStaticMarkup(
      <ClassVideos classId={1} members={[]} canManage={false} canUpload={false} mode="videos" />,
    );
    expect(html).not.toContain("+ Tải video");
  });
});
