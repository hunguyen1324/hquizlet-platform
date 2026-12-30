// tools/penpot/seed-hquizlet.mjs
// Seeds local self-hosted Penpot (http://localhost:9010) with:
// - HQuizlet Color Library & Typography Library (Inter)
// - 5 organized Pages: Foundations & Components, Auth & Home, Library & Folders,
//   Study/Review/Exam/Live, and Classes/Media/Wallet/Admin
// - All 16 editable HQuizlet desktop screens (1440px native Penpot boards, rects, text)

import crypto from "node:crypto";

const BASE = process.env.PENPOT_URL || "http://localhost:9010";
const RPC = `${BASE}/api/rpc/command`;
const EMAIL = process.env.PENPOT_EMAIL || "admin@hquizlet.local";
const PASSWORD = process.env.PENPOT_PASSWORD || "HQuizlet2026!";
const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

const tmap = (obj) => {
  const out = ["^ "];
  for (const [k, v] of Object.entries(obj)) {
    out.push(k.startsWith("~:") || k.startsWith("~u") ? k : `~:${k}`, v);
  }
  return out;
};
const tu = (id) => `~u${id}`;
const tk = (k) => `~:${k}`;
const selrect = (x, y, w, h) => tmap({ x, y, width: w, height: h, x1: x, y1: y, x2: x + w, y2: y + h });
const pts = (x, y, w, h) => [
  tmap({ x, y }),
  tmap({ x: x + w, y }),
  tmap({ x: x + w, y: y + h }),
  tmap({ x, y: y + h }),
];
const mat = () => tmap({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

const T = {
  bg: "#f7f8fc",
  surface: "#ffffff",
  muted: "#f0f2f8",
  border: "#e3e7ef",
  text: "#25304b",
  sub: "#69748b",
  primary: "#4255ff",
  primaryDark: "#312e81",
  accent: "#eef0ff",
  violet: "#6d28d9",
  violetBg: "#f3e8ff",
  emerald: "#047857",
  emeraldBg: "#d1fae5",
  amber: "#d97706",
  amberBg: "#fef3c7",
  rose: "#ba3449",
  roseBg: "#fff0f1",
  roseBorder: "#f5d7dc",
  dark: "#0f172a",
  white: "#ffffff",
};

async function rpcJson(cmd, body = {}, cookie = "") {
  const res = await fetch(`${RPC}/${cmd}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const nextCookie = setCookies.map((c) => c.split(";")[0]).join("; ") || cookie;
  const text = await res.text();
  let data = text;
  try { data = JSON.parse(text); } catch {}
  return { ok: res.ok, status: res.status, data, cookie: nextCookie };
}

async function updateFile(cookie, fileId, revn, vern, changes) {
  const payload = tmap({
    id: tu(fileId),
    "session-id": tu(crypto.randomUUID()),
    revn,
    vern,
    changes,
  });
  const res = await fetch(`${RPC}/update-file`, {
    method: "POST",
    headers: {
      "Content-Type": "application/transit+json",
      Accept: "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`update-file failed (${res.status}): ${text.slice(0, 600)}`);
  }
  const parsed = JSON.parse(text);
  const nextRevn = parsed.lagged?.length ? parsed.lagged[parsed.lagged.length - 1].revn : revn + 1;
  return nextRevn;
}

// ── Native Penpot Shape Builders ───────────────────────────────────────────
class PageBuilder {
  constructor(pageId) {
    this.pageId = pageId;
    this.changes = [];
  }

  board(name, x, y, w, h, fill = T.bg) {
    const id = crypto.randomUUID();
    this.changes.push(
      tmap({
        type: tk("add-obj"),
        id: tu(id),
        "page-id": tu(this.pageId),
        "frame-id": tu(ZERO_UUID),
        "parent-id": tu(ZERO_UUID),
        obj: tmap({
          id: tu(id),
          name,
          type: tk("frame"),
          x, y, width: w, height: h,
          rotation: 0,
          selrect: selrect(x, y, w, h),
          points: pts(x, y, w, h),
          transform: mat(),
          "transform-inverse": mat(),
          "parent-id": tu(ZERO_UUID),
          "frame-id": tu(ZERO_UUID),
          fills: [tmap({ "fill-color": fill, "fill-opacity": 1 })],
          strokes: [],
          shapes: [],
        }),
      })
    );
    return new BoardCtx(this, id, x, y, w, h);
  }
}

class BoardCtx {
  constructor(pb, frameId, ox, oy, w, h) {
    this.pb = pb;
    this.frameId = frameId;
    this.ox = ox;
    this.oy = oy;
    this.w = w;
    this.h = h;
  }

  rect(rx, ry, w, h, opts = {}) {
    const id = crypto.randomUUID();
    const x = this.ox + rx;
    const y = this.oy + ry;
    const r = opts.r ?? 12;
    const fills = opts.fill ? [tmap({ "fill-color": opts.fill, "fill-opacity": opts.opacity ?? 1 })] : [];
    const strokes = opts.stroke
      ? [tmap({
          "stroke-color": opts.stroke,
          "stroke-opacity": opts.strokeOpacity ?? 1,
          "stroke-width": opts.sw ?? 1,
          "stroke-style": tk("solid"),
          "stroke-alignment": tk("inner"),
        })]
      : [];
    this.pb.changes.push(
      tmap({
        type: tk("add-obj"),
        id: tu(id),
        "page-id": tu(this.pb.pageId),
        "frame-id": tu(this.frameId),
        "parent-id": tu(this.frameId),
        obj: tmap({
          id: tu(id),
          name: opts.name || "Box",
          type: tk("rect"),
          x, y, width: w, height: h,
          r1: r, r2: r, r3: r, r4: r,
          rotation: 0,
          selrect: selrect(x, y, w, h),
          points: pts(x, y, w, h),
          transform: mat(),
          "transform-inverse": mat(),
          "parent-id": tu(this.frameId),
          "frame-id": tu(this.frameId),
          fills,
          strokes,
        }),
      })
    );
    return id;
  }

  text(rx, ry, str, opts = {}) {
    const id = crypto.randomUUID();
    const x = this.ox + rx;
    const y = this.oy + ry;
    const size = opts.size ?? 14;
    const weight = String(opts.weight ?? 500);
    const variant = weight === "400" ? "regular" : weight;
    const w = opts.w ?? Math.max(40, Math.round(String(str).length * size * 0.62));
    const h = opts.h ?? Math.round(size * 1.45);
    const align = opts.align || "left";
    this.pb.changes.push(
      tmap({
        type: tk("add-obj"),
        id: tu(id),
        "page-id": tu(this.pb.pageId),
        "frame-id": tu(this.frameId),
        "parent-id": tu(this.frameId),
        obj: tmap({
          id: tu(id),
          name: opts.name || String(str).slice(0, 28),
          type: tk("text"),
          x, y, width: w, height: h,
          rotation: 0,
          selrect: selrect(x, y, w, h),
          points: pts(x, y, w, h),
          transform: mat(),
          "transform-inverse": mat(),
          "parent-id": tu(this.frameId),
          "frame-id": tu(this.frameId),
          "grow-type": opts.w ? tk("auto-height") : tk("auto-width"),
          content: tmap({
            type: "root",
            children: [
              tmap({
                type: "paragraph-set",
                children: [
                  tmap({
                    type: "paragraph",
                    "text-align": align,
                    children: [
                      tmap({
                        text: String(str),
                        "font-family": "Inter",
                        "font-id": "gfont-inter",
                        "font-variant-id": variant,
                        "font-size": String(size),
                        "font-weight": weight,
                        "font-style": "normal",
                        "line-height": "1.35",
                        "letter-spacing": "0",
                        fills: [tmap({ "fill-color": opts.color || T.text, "fill-opacity": opts.opacity ?? 1 })],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        }),
      })
    );
    return id;
  }

  button(x, y, w, h, label, bg, fg, stroke = "") {
    this.rect(x, y, w, h, { name: `Button/${label}`, fill: bg, stroke, r: 10 });
    this.text(x + 8, y + Math.round((h - 18) / 2), label, { w: w - 16, size: 13, weight: 700, color: fg, align: "center" });
  }

  badge(x, y, label, bg, fg, w = 90, h = 24) {
    this.rect(x, y, w, h, { name: `Badge/${label}`, fill: bg, r: 12 });
    this.text(x + 4, y + 4, label, { w: w - 8, size: 11, weight: 700, color: fg, align: "center" });
  }

  setCard(x, y, w, h, type, title, desc, meta, action = "Mở →") {
    const [bg, fg, bw] =
      type === "Flashcard" ? [T.accent, T.primary, 80]
      : type === "Quiz" ? [T.violetBg, T.violet, 52]
      : [T.emeraldBg, T.emerald, 80];
    this.rect(x, y, w, h, { name: `StudySetCard/${title}`, fill: T.surface, stroke: T.border, r: 16 });
    this.badge(x + 18, y + 18, type, bg, fg, bw, 24);
    this.text(x + 18, y + 54, title, { w: w - 36, size: 16, weight: 800, color: T.text });
    this.text(x + 18, y + 98, desc, { w: w - 36, size: 12, weight: 400, color: T.sub });
    this.rect(x + 18, y + h - 44, w - 36, 1, { name: "Divider", fill: T.border, r: 0 });
    this.text(x + 18, y + h - 30, meta, { w: 150, size: 12, weight: 700, color: T.sub });
    this.text(x + w - 98, y + h - 30, action, { w: 80, size: 12, weight: 700, color: T.primary, align: "right" });
  }

  appChrome(activeKey) {
    // Navbar
    this.rect(0, 0, this.w, 64, { name: "Navbar", fill: T.surface, stroke: T.border, r: 0 });
    this.rect(24, 16, 32, 32, { name: "LogoMark", fill: T.primary, r: 9 });
    this.text(24, 21, "H", { w: 32, size: 17, weight: 900, color: T.white, align: "center" });
    this.text(66, 20, "HQuizlet", { size: 18, weight: 900, color: T.primary });
    this.rect(260, 13, 420, 38, { name: "GlobalSearch", fill: T.bg, stroke: T.border, r: 19 });
    this.text(280, 23, "Tìm kiếm học phần, thư mục, bài học...", { w: 380, size: 13, weight: 400, color: T.sub });
    this.button(1224, 14, 92, 36, "+ Tạo", T.primary, T.white);
    this.rect(1330, 14, 36, 36, { name: "Bell", fill: T.bg, stroke: T.border, r: 10 });
    this.text(1330, 22, "🔔", { w: 36, size: 14, align: "center" });
    this.rect(1378, 14, 36, 36, { name: "Avatar", fill: T.primary, r: 18 });
    this.text(1378, 24, "ML", { w: 36, size: 12, weight: 800, color: T.white, align: "center" });

    // Sidebar
    this.rect(0, 64, 236, this.h - 64, { name: "Sidebar", fill: T.surface, stroke: T.border, r: 0 });
    this.text(22, 88, "HỌC TẬP", { size: 10.5, weight: 800, color: T.sub });
    const nav1 = [
      ["home", "Trang chủ", 112],
      ["lib", "Thư viện", 154],
      ["review", "Ôn tập thông minh", 196],
      ["classes", "Lớp học", 238],
      ["live", "Live Quiz", 280],
      ["stats", "Tiến độ học tập", 322],
    ];
    for (const [k, l, y] of nav1) {
      const act = k === activeKey;
      if (act) this.rect(12, y - 6, 212, 36, { name: `Active/${l}`, fill: T.accent, r: 10 });
      this.text(26, y + 3, l, { size: 13.5, weight: act ? 700 : 500, color: act ? T.primary : T.text });
    }
    this.rect(16, 370, 204, 1, { fill: T.border, r: 0 });
    this.text(22, 386, "TÀI NGUYÊN", { size: 10.5, weight: 800, color: T.sub });
    const nav2 = [
      ["manga", "Truyện (Manga)", 410],
      ["video", "Video học tập", 452],
      ["posts", "Bài đăng", 494],
      ["wallet", "Ví & Cài đặt", 536],
      ["admin", "Quản trị", 578],
    ];
    for (const [k, l, y] of nav2) {
      const act = k === activeKey;
      if (act) this.rect(12, y - 6, 212, 36, { name: `Active/${l}`, fill: T.accent, r: 10 });
      this.text(26, y + 3, l, { size: 13.5, weight: act ? 700 : 500, color: act ? T.primary : T.text });
    }
    this.button(16, 632, 204, 40, "+ Thư mục mới", T.accent, T.primary);
  }
}

// ── Main Execution ─────────────────────────────────────────────────────────
const loginRes = await rpcJson("login-with-password", { email: EMAIL, password: PASSWORD });
if (!loginRes.ok) throw new Error(`Login failed: ${JSON.stringify(loginRes.data)}`);
const cookie = loginRes.cookie;

const teamsRes = await rpcJson("get-teams", {}, cookie);
const teamId = teamsRes.data[0].id;

const projsRes = await rpcJson("get-projects", { "team-id": teamId }, cookie);
let proj = (projsRes.data || []).find((p) => p.name === "HQuizlet Platform");
if (!proj) {
  proj = (await rpcJson("create-project", { "team-id": teamId, name: "HQuizlet Platform" }, cookie)).data;
}

// Delete previous scratch/duplicate file with same name so we start 100% clean
const existingFiles = (await rpcJson("get-project-files", { "project-id": proj.id }, cookie)).data || [];
for (const ef of existingFiles) {
  if (ef.name === "HQuizlet — Design System & 16 Screens") {
    await rpcJson("delete-file", { id: ef.id }, cookie);
  }
}

const file = (await rpcJson("create-file", {
  "project-id": proj.id,
  name: "HQuizlet — Design System & 16 Screens",
  "is-shared": true,
}, cookie)).data;

const fileDetail = (await rpcJson("get-file", { id: file.id }, cookie)).data;
let revn = fileDetail.revn;
const vern = fileDetail.vern ?? 0;
const page0Id = fileDetail.data.pages[0];

// Create 4 additional pages (5 total!) + Color Library + Typography Library
const pageIds = {
  foundations: page0Id,
  authHome: crypto.randomUUID(),
  library: crypto.randomUUID(),
  studyLive: crypto.randomUUID(),
  classesAdmin: crypto.randomUUID(),
};

const initChanges = [
  tmap({ type: tk("mod-page"), id: tu(pageIds.foundations), name: "🎨 00 · Foundations & Components" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.authHome), name: "🔐 01 · Auth & Home (01–03)" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.library), name: "📚 02 · Library & Folders (04–06)" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.studyLive), name: "🎓 03 · Study, Review, Exam & Live (07, 09–12)" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.classesAdmin), name: "🏫 04 · Classes, Media, Wallet & Admin (08, 13–16)" }),
];

// Color Library
const palette = [
  ["Brand", "Primary", "#4255ff"],
  ["Brand", "Primary Hover", "#3446e5"],
  ["Brand", "Accent Pale", "#eef0ff"],
  ["Surface", "Canvas Light", "#f7f8fc"],
  ["Surface", "Card Surface", "#ffffff"],
  ["Surface", "Muted Surface", "#f0f2f8"],
  ["Surface", "Canvas Dark", "#111622"],
  ["Surface", "Card Dark", "#1a2130"],
  ["Text", "Primary", "#25304b"],
  ["Text", "Secondary", "#69748b"],
  ["Text", "Inverse", "#ffffff"],
  ["Border", "Default", "#e3e7ef"],
  ["ContentType", "Flashcard BG", "#eef0ff"],
  ["ContentType", "Flashcard FG", "#3446e5"],
  ["ContentType", "Quiz BG", "#f3e8ff"],
  ["ContentType", "Quiz FG", "#6d28d9"],
  ["ContentType", "Grammar BG", "#d1fae5"],
  ["ContentType", "Grammar FG", "#047857"],
  ["Semantic", "Warning Amber", "#d97706"],
  ["Semantic", "Danger Rose", "#ba3449"],
];
for (const [path, name, color] of palette) {
  initChanges.push(
    tmap({
      type: tk("add-color"),
      color: tmap({ id: tu(crypto.randomUUID()), name, path, color, opacity: 1 }),
    })
  );
}

// Typography Library
const typos = [
  ["Display / Hero", "36", "800", "1.2"],
  ["Heading / H1", "28", "800", "1.25"],
  ["Heading / H2", "20", "700", "1.35"],
  ["Heading / H3", "16", "700", "1.4"],
  ["Body / Default", "14", "400", "1.55"],
  ["Body / Bold", "14", "600", "1.45"],
  ["Label / Button", "13", "700", "1.35"],
  ["Caption / Meta", "12", "500", "1.35"],
  ["Eyebrow / Uppercase", "11", "800", "1.3"],
];
for (const [name, fontSize, fontWeight, lineHeight] of typos) {
  initChanges.push(
    tmap({
      type: tk("add-typography"),
      typography: tmap({
        id: tu(crypto.randomUUID()),
        name,
        "font-id": "gfont-inter",
        "font-family": "Inter",
        "font-variant-id": fontWeight === "400" ? "regular" : fontWeight,
        "font-size": fontSize,
        "font-weight": fontWeight,
        "font-style": "normal",
        "line-height": lineHeight,
        "letter-spacing": "0",
        "text-transform": "none",
      }),
    })
  );
}

revn = await updateFile(cookie, file.id, revn, vern, initChanges);
console.log("Initialized 5 pages + 20 colors + 9 typographies (revn =", revn, ")");

// ── PAGE 0: FOUNDATIONS & COMPONENTS ───────────────────────────────────────
{
  const pb = new PageBuilder(pageIds.foundations);
  const fBoard = pb.board("00 · Foundations & Design Tokens", 100, 100, 1320, 960, T.bg);
  fBoard.rect(48, 40, 1224, 140, { name: "HeaderBanner", fill: T.primary, r: 20 });
  fBoard.text(80, 68, "HQUIZLET PLATFORM · DESIGN SYSTEM V1.0", { size: 11.5, weight: 800, color: "#dbeafe" });
  fBoard.text(80, 94, "Foundations & Design Tokens", { size: 32, weight: 800, color: T.white });
  fBoard.text(80, 140, "Toàn bộ màu & chữ đã đăng ký vào Assets Library bên trái (và có file hquizlet-tokens.json hỗ trợ Light/Dark).", { w: 1100, size: 14, weight: 400, color: "#e0e7ff" });

  fBoard.rect(48, 208, 1224, 340, { name: "ColorsCard", fill: T.surface, stroke: T.border, r: 18 });
  fBoard.text(76, 232, "1. Semantic Color Palette", { size: 20, weight: 800, color: T.text });
  const swatches = [
    ["Primary", "#4255ff"], ["Primary Hover", "#3446e5"], ["Accent Pale", "#eef0ff"], ["Canvas Light", "#f7f8fc"],
    ["Surface Card", "#ffffff"], ["Muted Fill", "#f0f2f8"], ["Text Primary", "#25304b"], ["Text Muted", "#69748b"],
    ["Quiz Violet", "#6d28d9"], ["Grammar Green", "#047857"], ["Warning Amber", "#d97706"], ["Danger Rose", "#ba3449"],
  ];
  swatches.forEach(([n, c], i) => {
    const col = i % 6, row = Math.floor(i / 6);
    const sx = 76 + col * 196, sy = 276 + row * 124;
    fBoard.rect(sx, sy, 180, 108, { name: `Swatch/${n}`, fill: T.surface, stroke: T.border, r: 12 });
    fBoard.rect(sx + 10, sy + 10, 160, 50, { fill: c, stroke: T.border, r: 8 });
    fBoard.text(sx + 12, sy + 68, n, { size: 13, weight: 700, color: T.text });
    fBoard.text(sx + 12, sy + 86, c, { size: 11.5, weight: 500, color: T.sub });
  });

  fBoard.rect(48, 576, 1224, 336, { name: "TypeCard", fill: T.surface, stroke: T.border, r: 18 });
  fBoard.text(76, 600, "2. Typography Scale (Inter — Vietnamese Ready)", { size: 20, weight: 800, color: T.text });
  fBoard.text(76, 646, "Display / Hero (36px) — Học thông minh hơn. Ghi nhớ bền lâu.", { size: 30, weight: 800, color: T.text });
  fBoard.text(76, 702, "Heading H1 (28px) — Thư viện học liệu", { size: 24, weight: 800, color: T.text });
  fBoard.text(76, 746, "Heading H2 (20px) — Tiếp tục gần đây · Thư mục của bạn", { size: 18, weight: 700, color: T.text });
  fBoard.text(76, 786, "Body Default (14px) — Quản lý toàn bộ Flashcard, Quiz, Ngữ pháp và Lớp học.", { size: 14, weight: 400, color: T.sub });
  fBoard.text(76, 822, "Caption Meta (12px) — Flashcard · 3.188 thẻ · Cập nhật 2 giờ trước", { size: 12, weight: 500, color: T.sub });
  fBoard.text(76, 854, "EYEBROW (11px) — KHÔNG GIAN LỚP HỌC · MỖI NGÀY MỘT CHÚT TIẾN BỘ", { size: 11, weight: 800, color: T.primary });

  // Component Library Board
  const cBoard = pb.board("00b · UI Component Library", 1540, 100, 1320, 960, T.bg);
  cBoard.text(48, 44, "REUSABLE UI COMPONENTS", { size: 11, weight: 800, color: T.primary });
  cBoard.text(48, 66, "HQuizlet Component Kit", { size: 28, weight: 800, color: T.text });

  cBoard.rect(48, 120, 1224, 132, { name: "ButtonsBlock", fill: T.surface, stroke: T.border, r: 18 });
  cBoard.text(72, 140, "Buttons (Primary, Secondary, Ghost, Danger, Google)", { size: 15, weight: 800, color: T.text });
  cBoard.button(72, 180, 152, 44, "+ Tạo học phần", T.primary, T.white);
  cBoard.button(240, 180, 152, 44, "Ôn tập hôm nay", T.accent, T.primary);
  cBoard.button(408, 180, 118, 44, "Hủy bỏ", T.surface, T.text, T.border);
  cBoard.button(542, 180, 132, 44, "Xóa thư mục", T.roseBg, T.rose, T.roseBorder);
  cBoard.button(690, 180, 220, 44, "G  Tiếp tục với Google", T.surface, T.text, T.border);

  cBoard.rect(48, 276, 1224, 120, { name: "BadgesBlock", fill: T.surface, stroke: T.border, r: 18 });
  cBoard.text(72, 296, "Type Badges & Filter Pills", { size: 15, weight: 800, color: T.text });
  cBoard.badge(72, 336, "Flashcard", T.accent, T.primary, 86, 26);
  cBoard.badge(170, 336, "Quiz", T.violetBg, T.violet, 58, 26);
  cBoard.badge(240, 336, "Ngữ pháp", T.emeraldBg, T.emerald, 86, 26);
  cBoard.badge(338, 336, "Liên kết", T.muted, T.sub, 76, 26);
  cBoard.badge(450, 332, "Tất cả", T.primary, T.white, 74, 34);
  cBoard.badge(536, 332, "Flashcard", T.surface, T.sub, 92, 34);

  cBoard.rect(48, 420, 1224, 290, { name: "CardsBlock", fill: T.surface, stroke: T.border, r: 18 });
  cBoard.text(72, 442, "Unified StudySetCard & FolderCard", { size: 15, weight: 800, color: T.text });
  cBoard.setCard(72, 480, 280, 196, "Flashcard", "KANJI N3 — Tổng hợp", "3.188 chữ Hán trọng tâm JLPT N3", "3.188 thẻ");
  cBoard.setCard(370, 480, 280, 196, "Quiz", "Test JLPT N3 12/2025", "Đề Vocabulary & Grammar giải thích", "40 câu hỏi");
  cBoard.setCard(668, 480, 280, 196, "Ngữ pháp", "Shinkanzen Master N3", "110 mẫu ngữ pháp kèm ví dụ", "110 mẫu");
  // FolderCard
  cBoard.rect(966, 480, 282, 166, { name: "FolderCard", fill: T.surface, stroke: T.border, r: 16 });
  cBoard.rect(984, 498, 38, 38, { fill: T.accent, r: 10 });
  cBoard.text(984, 506, "📁", { w: 38, size: 16, align: "center" });
  cBoard.badge(1140, 504, "11 học phần", T.muted, T.sub, 92, 24);
  cBoard.text(984, 552, "JLPT N3 — Tiếng Nhật", { size: 16, weight: 800, color: T.text });
  cBoard.text(984, 582, "Tổng hợp từ vựng, ngữ pháp và đề thi N3.", { w: 244, size: 12, weight: 400, color: T.sub });

  revn = await updateFile(cookie, file.id, revn, vern, pb.changes);
  console.log("Page 0 seeded (revn =", revn, ")");
}

// ── PAGE 1: AUTH & HOME (01–03) ────────────────────────────────────────────
{
  const pb = new PageBuilder(pageIds.authHome);

  // 01 Auth Login
  const s1 = pb.board("01 · Auth — Đăng nhập & Google OAuth", 100, 100, 1440, 900, T.bg);
  s1.rect(140, 200, 42, 42, { fill: T.primary, r: 11 });
  s1.text(140, 209, "H", { w: 42, size: 20, weight: 900, color: T.white, align: "center" });
  s1.text(194, 210, "HQuizlet Platform", { size: 20, weight: 800, color: T.primary });
  s1.text(140, 276, "Học thông minh hơn.\nGhi nhớ bền lâu hơn.", { w: 540, size: 38, weight: 800, color: T.text });
  s1.text(140, 396, "Tổ chức Flashcard, luyện đề Quiz JLPT/TOEIC, học ngữ pháp và tham gia lớp học tương tác trong một không gian gọn gàng.", { w: 520, size: 15, weight: 400, color: T.sub });
  const feats = [
    ["Thư viện & Thư mục", "Phân loại khoa học, không trùng lặp"],
    ["Ôn tập thông minh", "Tự động gom câu sai & thẻ đến hạn"],
    ["Lớp học & Live Quiz", "Giao bài, chấm điểm & thi realtime"],
    ["Truyện & Video học tập", "Tra từ trực tiếp theo ngữ cảnh"],
  ];
  feats.forEach(([ft, fd], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 140 + col * 276, y = 466 + row * 108;
    s1.rect(x, y, 260, 92, { fill: T.surface, stroke: T.border, r: 14 });
    s1.text(x + 18, y + 20, ft, { size: 14, weight: 800, color: T.text });
    s1.text(x + 18, y + 46, fd, { w: 224, size: 12, weight: 400, color: T.sub });
  });
  s1.rect(840, 180, 460, 520, { name: "AuthCard", fill: T.surface, stroke: T.border, r: 20 });
  s1.rect(872, 212, 396, 46, { fill: T.muted, r: 12 });
  s1.rect(876, 216, 194, 38, { fill: T.surface, r: 9 });
  s1.text(876, 226, "Đăng nhập", { w: 194, size: 13.5, weight: 800, color: T.text, align: "center" });
  s1.text(1070, 226, "Đăng ký", { w: 194, size: 13.5, weight: 700, color: T.sub, align: "center" });
  s1.button(872, 280, 396, 46, "G   Đăng nhập bằng Google", T.surface, T.text, T.border);
  s1.text(872, 344, "──────────  hoặc dùng email  ──────────", { w: 396, size: 12, color: T.sub, align: "center" });
  s1.text(872, 378, "Email", { size: 13, weight: 700, color: T.text });
  s1.rect(872, 400, 396, 44, { fill: T.surface, stroke: T.border, r: 10 });
  s1.text(888, 412, "hocvien@hquizlet.vn", { size: 14, weight: 400, color: T.sub });
  s1.text(872, 462, "Mật khẩu", { size: 13, weight: 700, color: T.text });
  s1.rect(872, 484, 396, 44, { fill: T.surface, stroke: T.border, r: 10 });
  s1.text(888, 496, "••••••••••••", { size: 14, weight: 400, color: T.sub });
  s1.button(872, 556, 396, 48, "Đăng nhập", T.primary, T.white);

  // 02 Auth Register OTP
  const s2 = pb.board("02 · Auth — Đăng ký (Bước 2: Xác thực OTP Email)", 1660, 100, 1440, 900, T.bg);
  s2.rect(490, 165, 460, 540, { name: "AuthOTPCard", fill: T.surface, stroke: T.border, r: 20 });
  s2.rect(522, 198, 396, 46, { fill: T.muted, r: 12 });
  s2.text(522, 212, "Đăng nhập", { w: 194, size: 13.5, weight: 700, color: T.sub, align: "center" });
  s2.rect(720, 202, 194, 38, { fill: T.surface, r: 9 });
  s2.text(720, 212, "Đăng ký", { w: 194, size: 13.5, weight: 800, color: T.text, align: "center" });
  s2.rect(522, 268, 396, 92, { fill: T.accent, stroke: T.primary, r: 14 });
  s2.text(542, 286, "Xác thực email của bạn", { size: 15, weight: 800, color: T.text });
  s2.text(542, 312, "Nhập mã 6 chữ số đã gửi tới hocvien@gmail.com (hiệu lực 10 phút).", { w: 356, size: 12.5, weight: 400, color: T.sub });
  s2.text(522, 384, "Mã xác thực (6 chữ số)", { size: 13, weight: 700, color: T.text });
  ["4", "8", "2", "9", "1", "0"].forEach((d, i) => {
    s2.rect(522 + i * 68, 412, 56, 62, { fill: T.surface, stroke: T.primary, sw: 1.5, r: 12 });
    s2.text(522 + i * 68, 428, d, { w: 56, size: 22, weight: 800, color: T.text, align: "center" });
  });
  s2.text(522, 496, "← Sửa thông tin", { size: 13, weight: 700, color: T.primary });
  s2.text(760, 496, "Gửi lại mã (54s)", { w: 158, size: 12.5, color: T.sub, align: "right" });
  s2.button(522, 540, 396, 48, "Xác nhận & Tạo tài khoản", T.primary, T.white);

  // 03 Home
  const s3 = pb.board("03 · Trang chủ (Home)", 3220, 100, 1440, 960, T.bg);
  s3.appChrome("home");
  s3.rect(276, 92, 1124, 124, { fill: T.accent, stroke: T.primary, r: 20 });
  s3.text(304, 112, "MỖI NGÀY MỘT CHÚT TIẾN BỘ", { size: 11, weight: 800, color: T.primary });
  s3.text(304, 134, "Xin chào, Mỹ Lam", { size: 28, weight: 800, color: T.text });
  s3.text(304, 174, "Tiếp tục phiên học gần nhất hoặc ôn lại các kiến thức sắp quên hôm nay.", { size: 14, weight: 400, color: T.sub });
  s3.button(1062, 132, 152, 42, "+ Tạo học phần", T.primary, T.white);
  s3.button(1228, 132, 146, 42, "Ôn tập hôm nay", T.surface, T.primary, T.primary);
  [
    ["Thư viện", "24 học phần của bạn", T.primary],
    ["Ôn tập thông minh", "12 câu sai & đến hạn", T.amber],
    ["Lớp học", "3 lớp tham gia", T.emerald],
    ["Tham gia Live", "Thi đấu realtime", T.violet],
  ].forEach(([t, s, c], i) => {
    const x = 276 + i * 286;
    s3.rect(x, 236, 268, 76, { fill: T.surface, stroke: T.border, r: 16 });
    s3.rect(x + 16, 255, 38, 38, { fill: c, r: 10 });
    s3.text(x + 68, 254, t, { size: 14, weight: 800, color: T.text });
    s3.text(x + 68, 276, s, { size: 12, weight: 400, color: T.sub });
  });
  s3.text(276, 336, "Tiếp tục gần đây", { size: 20, weight: 800, color: T.text });
  s3.text(1240, 340, "Xem tất cả (24) →", { w: 160, size: 13, weight: 700, color: T.primary, align: "right" });
  s3.setCard(276, 374, 268, 196, "Flashcard", "KANJI N3 — Tổng hợp", "Từ vựng Kanji trọng tâm JLPT N3", "3.188 thẻ");
  s3.setCard(562, 374, 268, 196, "Quiz", "Test JLPT N3 12/2025", "Đề Vocabulary & Grammar giải thích", "40 câu hỏi");
  s3.setCard(848, 374, 268, 196, "Ngữ pháp", "Shinkanzen Master N3", "110 mẫu ngữ pháp kèm ví dụ", "110 mẫu");
  s3.setCard(1134, 374, 266, 196, "Quiz", "Test JLPT N3 07/2023", "Đề luyện đọc hiểu & ngữ pháp", "35 câu hỏi");
  s3.rect(276, 594, 620, 326, { fill: T.surface, stroke: T.border, r: 18 });
  s3.text(300, 616, "Thư mục của bạn", { size: 16, weight: 800, color: T.text });
  s3.text(780, 618, "Quản lý →", { w: 92, size: 12.5, weight: 700, color: T.primary, align: "right" });
  [["N3 — Tiếng Nhật", "Đề thi JLPT, Kanji & Ngữ pháp", "11 bộ →"], ["TOEIC 750+", "Listening & Reading", "8 bộ →"], ["Giao tiếp thực tế", "Mẫu câu phản xạ nhanh", "5 bộ →"]].forEach(([t, d, m], i) => {
    const y = 656 + i * 80;
    s3.rect(300, y, 572, 66, { fill: T.bg, stroke: T.border, r: 12 });
    s3.text(320, y + 14, "📁  " + t, { size: 14, weight: 700, color: T.text });
    s3.text(346, y + 36, d, { size: 12, weight: 400, color: T.sub });
    s3.text(776, y + 24, m, { w: 76, size: 12, weight: 700, color: T.sub, align: "right" });
  });
  s3.rect(918, 594, 482, 326, { fill: T.surface, stroke: T.border, r: 18 });
  s3.text(942, 616, "Tài nguyên & Thống kê", { size: 16, weight: 800, color: T.text });
  [["Tiến độ học tập", "Biểu đồ chuỗi ngày học & độ chính xác"], ["Kho Truyện (Manga)", "Đọc truyện OCR & tra từ trực tiếp"], ["Video học tập", "Luyện nghe phụ đề & lưu từ vựng"]].forEach(([t, d], i) => {
    const y = 656 + i * 80;
    s3.rect(942, y, 434, 66, { fill: T.bg, stroke: T.border, r: 12 });
    s3.text(962, y + 14, t, { size: 14, weight: 700, color: T.text });
    s3.text(962, y + 36, d, { size: 12, weight: 400, color: T.sub });
    s3.text(1290, y + 24, "Mở →", { w: 66, size: 12, weight: 700, color: T.primary, align: "right" });
  });

  revn = await updateFile(cookie, file.id, revn, vern, pb.changes);
  console.log("Page 1 (Auth & Home) seeded (revn =", revn, ")");
}

// ── PAGE 2: LIBRARY & FOLDERS (04–06) ──────────────────────────────────────
{
  const pb = new PageBuilder(pageIds.library);

  // 04 Library Sets
  const s4 = pb.board("04 · Thư viện học liệu (Tab Học phần)", 100, 100, 1440, 960, T.bg);
  s4.appChrome("lib");
  s4.text(276, 94, "Thư viện học liệu", { size: 28, weight: 800, color: T.text });
  s4.text(276, 134, "Quản lý toàn bộ Flashcard, Quiz, Ngữ pháp và các thư mục học tập của bạn.", { size: 14, weight: 400, color: T.sub });
  s4.button(1248, 100, 152, 42, "+ Tạo học phần", T.primary, T.white);
  s4.rect(276, 172, 260, 44, { fill: T.muted, r: 12 });
  s4.rect(280, 176, 136, 36, { fill: T.surface, r: 9 });
  s4.text(280, 185, "Học phần (24)", { w: 136, size: 13, weight: 800, color: T.text, align: "center" });
  s4.text(418, 185, "Thư mục (4)", { w: 114, size: 13, weight: 700, color: T.sub, align: "center" });
  s4.badge(276, 236, "Tất cả", T.primary, T.white, 74, 34);
  s4.badge(360, 236, "Flashcard", T.surface, T.sub, 92, 34);
  s4.badge(462, 236, "Quiz", T.surface, T.sub, 66, 34);
  s4.badge(538, 236, "Ngữ pháp", T.surface, T.sub, 96, 34);
  s4.rect(1010, 236, 260, 36, { fill: T.surface, stroke: T.border, r: 10 });
  s4.text(1026, 245, "Tìm học phần...", { size: 13, color: T.sub });
  s4.rect(1282, 236, 118, 36, { fill: T.surface, stroke: T.border, r: 10 });
  s4.text(1296, 245, "Mới nhất ▾", { size: 13, weight: 600, color: T.text });
  s4.setCard(276, 294, 362, 198, "Flashcard", "KANJI N3 — Tổng hợp", "3.188 chữ Hán trọng tâm kèm âm Hán Việt", "3.188 thẻ");
  s4.setCard(656, 294, 362, 198, "Quiz", "Test JLPT Vocabulary N3 12/2025", "Đề thi thử chuẩn cấu trúc JLPT kèm giải thích", "40 câu hỏi");
  s4.setCard(1036, 294, 364, 198, "Ngữ pháp", "Shinkanzen Master N3", "110 mẫu ngữ pháp kèm ví dụ hội thoại", "110 mẫu");
  s4.setCard(276, 514, 362, 198, "Quiz", "Test JLPT Reading N3 07/2023", "Luyện đọc hiểu Đoạn văn ngắn & Trung bình", "35 câu hỏi");
  s4.setCard(656, 514, 362, 198, "Flashcard", "Mimikara Oboeru N3", "Từ vựng theo chủ đề có audio phát âm chuẩn", "880 thẻ");
  s4.setCard(1036, 514, 364, 198, "Quiz", "Test JLPT Vocabulary N3 07/2017", "Đề thi chính thức kỳ tháng 7/2017", "40 câu hỏi");

  // 05 Library Folders
  const s5 = pb.board("05 · Thư viện — Tab Thư mục", 1660, 100, 1440, 960, T.bg);
  s5.appChrome("lib");
  s5.text(276, 94, "Thư viện học liệu", { size: 28, weight: 800, color: T.text });
  s5.text(276, 134, "Nhóm các bộ Flashcard, Quiz và Ngữ pháp theo môn học hoặc cấp độ.", { size: 14, weight: 400, color: T.sub });
  s5.button(1248, 100, 152, 42, "+ Tạo thư mục", T.primary, T.white);
  s5.rect(276, 172, 260, 44, { fill: T.muted, r: 12 });
  s5.text(280, 185, "Học phần (24)", { w: 136, size: 13, weight: 700, color: T.sub, align: "center" });
  s5.rect(418, 176, 114, 36, { fill: T.surface, r: 9 });
  s5.text(418, 185, "Thư mục (4)", { w: 114, size: 13, weight: 800, color: T.text, align: "center" });
  [
    ["N3", "Tiếng Nhật — Đề thi JLPT, Kanji & Ngữ pháp", "11 học phần"],
    ["TOEIC 750+", "Listening Part 1–4 và Reading Part 5–7", "8 học phần"],
    ["Giao tiếp thực tế", "Mẫu câu hội thoại & phản xạ hàng ngày", "5 học phần"],
    ["IELTS Writing Task 2", "Từ vựng học thuật và cấu trúc nâng band", "4 học phần"],
  ].forEach(([t, d, c], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = 276 + col * 380, y = 246 + row * 184;
    s5.rect(x, y, 362, 162, { fill: T.surface, stroke: T.border, r: 16 });
    s5.rect(x + 18, y + 18, 38, 38, { fill: T.accent, r: 10 });
    s5.text(x + 18, y + 26, "📁", { w: 38, size: 16, align: "center" });
    s5.badge(x + 252, y + 24, c, T.muted, T.sub, 92, 24);
    s5.text(x + 18, y + 74, t, { size: 17, weight: 800, color: T.text });
    s5.text(x + 18, y + 104, d, { w: 324, size: 12.5, weight: 400, color: T.sub });
  });

  // 06 Folder Detail N3
  const s6 = pb.board("06 · Chi tiết Thư mục (N3 — Chế độ tập trung)", 3220, 100, 1440, 960, T.bg);
  s6.appChrome("lib");
  s6.text(276, 90, "Thư viện  /  Tất cả thư mục  /  N3", { size: 13, weight: 700, color: T.sub });
  s6.rect(276, 122, 1124, 92, { fill: T.surface, stroke: T.border, r: 18 });
  s6.rect(300, 146, 44, 44, { fill: T.accent, r: 12 });
  s6.text(300, 156, "📁", { w: 44, size: 18, align: "center" });
  s6.text(360, 142, "N3", { size: 24, weight: 800, color: T.text });
  s6.text(360, 174, "11 học phần · Tiếng Nhật luyện thi JLPT N3", { size: 13.5, weight: 400, color: T.sub });
  s6.button(914, 146, 152, 42, "+ Thêm học phần", T.primary, T.white);
  s6.button(1076, 146, 156, 42, "Liên kết bộ học (2)", T.accent, T.primary);
  s6.button(1242, 146, 66, 42, "Sửa", T.surface, T.text, T.border);
  s6.button(1318, 146, 62, 42, "Xóa", T.roseBg, T.rose, T.roseBorder);
  s6.badge(276, 236, "Tất cả (11)", T.primary, T.white, 96, 34);
  s6.badge(382, 236, "Flashcard (2)", T.surface, T.sub, 108, 34);
  s6.badge(500, 236, "Quiz (8)", T.surface, T.sub, 82, 34);
  s6.badge(592, 236, "Ngữ pháp (1)", T.surface, T.sub, 108, 34);
  s6.rect(1140, 236, 260, 36, { fill: T.surface, stroke: T.border, r: 10 });
  s6.text(1156, 245, "Tìm trong thư mục N3...", { size: 13, color: T.sub });
  s6.setCard(276, 294, 362, 198, "Flashcard", "[Temp] N3", "Bộ từ vựng tạm tạo tự động khi phân tích Quiz", "42 thẻ", "Gỡ");
  s6.setCard(656, 294, 362, 198, "Quiz", "Test JLPT Vocabulary N3 12/2025", "Đề thi thử chuẩn cấu trúc JLPT 12/2025", "40 câu hỏi", "Gỡ");
  s6.setCard(1036, 294, 364, 198, "Quiz", "Test JLPT Vocabulary N3 12/2023", "Đề thi thử chuẩn cấu trúc JLPT 12/2023", "40 câu hỏi", "Gỡ");
  s6.setCard(276, 514, 362, 198, "Quiz", "Test JLPT Vocabulary N3 07/2017", "Đề thi chính thức kỳ 7/2017", "40 câu hỏi", "Gỡ");
  s6.setCard(656, 514, 362, 198, "Quiz", "Test JLPT Vocabulary N3 07/2016", "Đề thi chính thức kỳ 7/2016", "40 câu hỏi", "Gỡ");
  s6.setCard(1036, 514, 364, 198, "Ngữ pháp", "Ngữ pháp tổng hợp N3", "Liên kết tự động khi xem giải thích Quiz", "110 mẫu", "Gỡ");

  revn = await updateFile(cookie, file.id, revn, vern, pb.changes);
  console.log("Page 2 (Library & Folders) seeded (revn =", revn, ")");
}

// ── PAGE 3: STUDY, SMART REVIEW, EXAM PLAYER, LIVE QUIZ, CREATE (07, 09–12) ─
{
  const pb = new PageBuilder(pageIds.studyLive);

  // 07 Study Detail
  const s7 = pb.board("07 · Chi tiết Học phần (Study Detail)", 100, 100, 1440, 960, T.bg);
  s7.appChrome("lib");
  s7.text(276, 88, "Thư viện  /  KANJI N3 — Tổng hợp", { size: 13, weight: 700, color: T.sub });
  s7.text(276, 114, "KANJI N3 — Tổng hợp", { size: 28, weight: 800, color: T.text });
  s7.badge(606, 120, "Flashcard", T.accent, T.primary, 86, 26);
  s7.text(276, 156, "3.188 thẻ · Công khai · Tiếng Nhật → Tiếng Việt", { size: 14, color: T.sub });
  s7.button(954, 118, 148, 42, "⚡ Tổ chức Live", T.primary, T.white);
  s7.button(1112, 118, 158, 42, "Chuyển sang Quiz", T.accent, T.primary);
  s7.button(1280, 118, 120, 42, "Chỉnh sửa", T.surface, T.text, T.border);
  [
    ["Thẻ ghi nhớ", "Lật thẻ & phát âm", true],
    ["Chế độ Học", "Trắc nghiệm thích ứng", false],
    ["Kiểm tra", "Đề thi tổng hợp", false],
    ["Ghép thẻ", "Thử thách tốc độ", false],
  ].forEach(([t, s, act], i) => {
    const x = 276 + i * 286;
    s7.rect(x, 196, 268, 68, { fill: act ? T.primary : T.surface, stroke: act ? T.primary : T.border, r: 14 });
    s7.text(x + 18, 210, t, { size: 14.5, weight: 800, color: act ? T.white : T.text });
    s7.text(x + 18, 234, s, { size: 12, color: act ? "#dbeafe" : T.sub });
  });
  s7.rect(276, 286, 1124, 300, { fill: T.surface, stroke: T.border, r: 20 });
  s7.text(308, 310, "THUẬT NGỮ · THẺ 1 / 3.188", { size: 11.5, weight: 800, color: T.primary });
  s7.text(1120, 310, "🔊 Phát âm   ·   ★ Đánh dấu sao", { w: 248, size: 12.5, weight: 600, color: T.sub, align: "right" });
  s7.text(440, 404, "経験 (けいけん)", { w: 796, size: 36, weight: 800, color: T.text, align: "center" });
  s7.text(440, 456, "Nhấn phím Space hoặc chạm vào thẻ để lật xem nghĩa tiếng Việt", { w: 796, size: 14, color: T.sub, align: "center" });
  s7.button(636, 514, 126, 42, "← Thẻ trước", T.surface, T.text, T.border);
  s7.button(774, 514, 134, 42, "Lật thẻ (Space)", T.accent, T.primary);
  s7.button(920, 514, 142, 42, "Thẻ tiếp theo →", T.primary, T.white);
  s7.text(276, 616, "Thuật ngữ trong học phần (3.188)", { size: 20, weight: 800, color: T.text });
  [
    ["経験 (けいけん)", "Kinh nghiệm · Ví dụ: 日本で働いた経験があります。", "★"],
    ["説明 (せつめい)", "Giải thích · Ví dụ: もう一度説明してください。", "☆"],
    ["準備 (じゅんび)", "Chuẩn bị · Ví dụ: 試験の準備はもう終わりましたか。", "★"],
  ].forEach(([t, d, st], i) => {
    const y = 656 + i * 74;
    s7.rect(276, y, 1124, 60, { fill: T.surface, stroke: T.border, r: 14 });
    s7.text(300, y + 20, t, { size: 15, weight: 800, color: T.text });
    s7.rect(560, y + 14, 1, 32, { fill: T.border, r: 0 });
    s7.text(584, y + 20, d, { w: 700, size: 13.5, color: T.sub });
    s7.text(1340, y + 18, st, { w: 36, size: 18, weight: 700, color: T.primary, align: "right" });
  });

  // 09 Smart Review
  const s9 = pb.board("09 · Ôn tập thông minh (Smart Review Center)", 1660, 100, 1440, 960, T.bg);
  s9.appChrome("review");
  s9.text(276, 92, "ÔN TẬP THÔNG MINH", { size: 11, weight: 800, color: T.primary });
  s9.text(276, 114, "Trung tâm ôn tập cá nhân", { size: 28, weight: 800, color: T.text });
  s9.button(1002, 114, 212, 42, "⚡ Tạo Flashcard ôn câu sai", T.primary, T.white);
  s9.button(1224, 114, 176, 42, "Thi lại 18 câu Quiz", T.accent, T.primary);
  [
    ["Câu Quiz từng sai", "18 câu", "Chuyển Flashcard hoặc thi lại", T.roseBg, T.rose],
    ["Thẻ đến hạn hôm nay", "34 thẻ", "Theo lịch Spaced Repetition", T.accent, T.primary],
    ["Từ vựng hay nhầm", "12 từ", "Từ phiên Học & Ghép thẻ", T.amberBg, T.amber],
  ].forEach(([l, v, s, bg, fg], i) => {
    const x = 276 + i * 380;
    s9.rect(x, 184, 362, 112, { fill: T.surface, stroke: i === 0 ? T.rose : T.border, sw: i === 0 ? 1.5 : 1, r: 16 });
    s9.badge(x + 18, 200, l, bg, fg, 154, 24);
    s9.text(x + 18, 234, v, { size: 24, weight: 800, color: T.text });
    s9.text(x + 18, 268, s, { size: 12, color: T.sub });
  });
  s9.rect(276, 322, 1124, 420, { fill: T.surface, stroke: T.border, r: 18 });
  s9.text(304, 344, "Danh sách câu hỏi cần ôn lại (đã chọn 18/18)", { size: 16, weight: 800, color: T.text });
  [
    ["☑ Câu 14 · Đề JLPT N3 12/2025", "日本の生活に＿＿＿、毎日がとても楽しくなってきた。", "Liên kết: 慣れる · 〜につれて", "Sai 3/4 lần"],
    ["☑ Câu 22 · Đề JLPT N3 12/2025", "雨が降っている＿＿＿、出かけることにした。", "Liên kết: にもかかわらず", "Sai 2/3 lần"],
    ["☑ Câu 08 · TOEIC Part 5", "The quarterly report must be submitted ___ Friday.", "Liên kết: submit, quarterly", "Sai 2/2 lần"],
  ].forEach(([m, q, l, w], i) => {
    const y = 386 + i * 106;
    s9.rect(304, y, 1068, 90, { fill: T.bg, stroke: T.border, r: 14 });
    s9.text(324, y + 14, m, { size: 12, weight: 600, color: T.sub });
    s9.text(324, y + 36, q, { w: 880, size: 15, weight: 800, color: T.text });
    s9.text(324, y + 62, l, { size: 12, weight: 600, color: T.primary });
    s9.badge(1254, y + 32, w, T.roseBg, T.rose, 96, 26);
  });

  // 10 Protected Exam Player
  const s10 = pb.board("10 · Protected Exam Player (JLPT / TOEIC)", 3220, 100, 1440, 900, T.bg);
  s10.rect(0, 0, 1440, 66, { fill: T.surface, stroke: T.border, r: 0 });
  s10.button(24, 14, 96, 38, "← Thoát", T.surface, T.text, T.border);
  s10.text(140, 22, "Test JLPT Vocabulary & Grammar N3 12/2025", { size: 17, weight: 800, color: T.text });
  s10.badge(1110, 17, "⏱ 42:18", T.amberBg, T.amber, 104, 32);
  s10.button(1230, 14, 184, 38, "Nộp bài (14/40)", T.primary, T.white);
  s10.rect(40, 94, 980, 360, { fill: T.surface, stroke: T.border, r: 18 });
  s10.badge(72, 122, "Câu 14 / 40 · Ngữ pháp", T.violetBg, T.violet, 168, 26);
  s10.text(72, 170, "日本の生活に＿＿＿＿＿、毎日がとても楽しくなってきた。", { w: 900, size: 22, weight: 800, color: T.text });
  [["A. 慣れるにつれて  ✓", true], ["B. 慣れたばかり", false], ["C. 慣れるうちに", false], ["D. 慣れたところで", false]].forEach(([opt, ok], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 72 + col * 468, y = 236 + row * 92;
    s10.rect(x, y, 448, 72, { fill: ok ? T.emeraldBg : T.surface, stroke: ok ? T.emerald : T.border, sw: ok ? 2 : 1, r: 14 });
    s10.text(x + 22, y + 25, opt, { size: 16, weight: 700, color: ok ? T.emerald : T.text });
  });
  s10.rect(40, 476, 980, 220, { fill: T.surface, stroke: T.emerald, sw: 1.5, r: 18 });
  s10.badge(72, 502, "Giải thích", T.primary, T.white, 96, 30);
  s10.badge(178, 502, "Từ vựng liên kết (2)", T.muted, T.sub, 148, 30);
  s10.badge(336, 502, "Ngữ pháp (1)", T.muted, T.sub, 112, 30);
  s10.text(72, 554, "「〜につれて」 diễn tả sự thay đổi kéo theo: Càng quen với cuộc sống ở Nhật, mỗi ngày càng vui hơn.", { w: 900, size: 14.5, weight: 600, color: T.text });
  s10.badge(72, 608, "+ 慣れる (なれる) · Quen với", T.accent, T.primary, 206, 28);
  s10.badge(290, 608, "Ngữ pháp: 〜につれて", T.emeraldBg, T.emerald, 174, 28);
  s10.rect(1048, 94, 352, 602, { fill: T.surface, stroke: T.border, r: 18 });
  s10.text(1076, 118, "Bảng điều hướng câu hỏi", { size: 16, weight: 800, color: T.text });
  s10.rect(1076, 152, 296, 8, { fill: T.muted, r: 4 });
  s10.rect(1076, 152, 108, 8, { fill: T.primary, r: 4 });
  for (let i = 0; i < 25; i++) {
    const col = i % 5, row = Math.floor(i / 5);
    const x = 1076 + col * 60, y = 186 + row * 56;
    const bg = i === 13 ? T.primary : i < 13 ? T.emeraldBg : T.muted;
    const fg = i === 13 ? T.white : i < 13 ? T.emerald : T.sub;
    s10.rect(x, y, 48, 44, { fill: bg, r: 10 });
    s10.text(x, y + 13, String(i + 1), { w: 48, size: 13, weight: 800, color: fg, align: "center" });
  }
  s10.button(1076, 626, 140, 42, "← Câu trước", T.surface, T.text, T.border);
  s10.button(1232, 626, 140, 42, "Câu sau →", T.primary, T.white);

  // 11 Live Quiz Arena (Row 2)
  const s11 = pb.board("11 · Live Quiz Arena (Host Lobby + BXH SSE)", 100, 1200, 1440, 960, T.bg);
  s11.appChrome("live");
  s11.rect(276, 92, 1124, 150, { fill: T.primaryDark, r: 20 });
  s11.text(312, 112, "PHÒNG LIVE ĐANG MỞ · SSE REALTIME CONNECTED", { size: 11.5, weight: 800, color: "#a5b4fc" });
  s11.text(312, 140, "Mã tham gia:  HQ8492", { size: 32, weight: 800, color: T.white });
  s11.text(312, 192, "Bộ học: KANJI N3 — Tổng hợp · 15 câu · 20 giây/câu", { size: 14, color: "#e0e7ff" });
  s11.button(1148, 144, 218, 48, "▶ Bắt đầu ngay (24)", T.white, T.primary);
  s11.rect(276, 266, 548, 430, { fill: T.surface, stroke: T.border, r: 18 });
  s11.text(304, 288, "Người chơi đã vào phòng (24)", { size: 18, weight: 800, color: T.text });
  ["Minh Anh", "Gia Huy", "Mỹ Lam", "Tuấn Kiệt", "Khánh Linh", "Bảo Ngọc", "Quốc Bảo", "Thảo Vy", "Đức Anh", "Hoài Nam", "Lan Phương", "Ngọc Trâm"].forEach((p, i) => {
    const col = i % 3, row = Math.floor(i / 3);
    s11.rect(304 + col * 168, 332 + row * 56, 154, 42, { fill: T.bg, stroke: T.border, r: 10 });
    s11.text(318 + col * 168, 344, "👤 " + p, { size: 13, weight: 600, color: T.text });
  });
  s11.rect(848, 266, 552, 430, { fill: T.surface, stroke: T.border, r: 18 });
  s11.text(876, 288, "🏆 Bảng xếp hạng trực tiếp", { size: 18, weight: 800, color: T.text });
  [
    ["🥇 1. Minh Anh", "14/15 đúng · 1.8s TB", "13.420 điểm"],
    ["🥈 2. Gia Huy", "13/15 đúng · 2.1s TB", "12.180 điểm"],
    ["🥉 3. Mỹ Lam", "13/15 đúng · 2.4s TB", "11.890 điểm"],
    ["4. Tuấn Kiệt", "12/15 đúng · 2.7s TB", "10.640 điểm"],
  ].forEach(([p, s, sc], i) => {
    const y = 334 + i * 82;
    s11.rect(876, y, 496, 68, { fill: T.bg, stroke: T.border, r: 12 });
    s11.text(896, y + 14, p, { size: 15, weight: 800, color: T.text });
    s11.text(896, y + 38, s, { size: 12, color: T.sub });
    s11.badge(1254, y + 20, sc, T.amberBg, T.amber, 100, 28);
  });

  // 12 Create & Import
  const s12 = pb.board("12 · Tạo Học phần & Import Excel", 1660, 1200, 1440, 960, T.bg);
  s12.appChrome("lib");
  s12.text(276, 94, "Tạo bộ học mới", { size: 28, weight: 800, color: T.text });
  s12.text(276, 134, "Chọn loại nội dung phù hợp hoặc nhập nhanh hàng loạt từ file Excel mẫu (.xlsx).", { size: 14, color: T.sub });
  s12.button(1188, 102, 212, 42, "📥 Import từ Excel (.xlsx)", T.accent, T.primary);
  [
    ["Phổ biến", "Thẻ học (Flashcard)", "Thuật ngữ, định nghĩa, ví dụ, hình ảnh & phát âm TTS.", "Tạo Flashcard", T.accent, T.primary, true],
    ["Luyện thi", "Bộ câu hỏi Quiz", "Trắc nghiệm, Đúng/Sai, Tự luận, Đọc hiểu & Audio.", "Tạo Quiz", T.violetBg, T.violet, false],
    ["Chuyên sâu", "Bộ Ngữ pháp", "Mẫu câu, ý nghĩa, cách dùng & tự động link vào Quiz.", "Tạo Ngữ pháp", T.emeraldBg, T.emerald, false],
  ].forEach(([b, t, d, cta, bg, fg, hi], i) => {
    const x = 276 + i * 380;
    s12.rect(x, 186, 362, 232, { fill: T.surface, stroke: hi ? T.primary : T.border, sw: hi ? 2 : 1, r: 18 });
    s12.badge(x + 22, 208, b, bg, fg, 92, 26);
    s12.text(x + 22, 250, t, { size: 18, weight: 800, color: T.text });
    s12.text(x + 22, 286, d, { w: 318, size: 13, color: T.sub });
    s12.button(x + 22, 352, 318, 44, cta, hi ? T.primary : T.accent, hi ? T.white : T.primary);
  });
  s12.rect(276, 448, 1124, 240, { fill: T.surface, stroke: T.border, r: 18 });
  s12.text(304, 470, "Trình soạn thảo thẻ nhanh (Bulk / Inline Editor)", { size: 17, weight: 800, color: T.text });
  s12.rect(304, 514, 520, 46, { fill: T.bg, stroke: T.border, r: 10 });
  s12.text(322, 528, "Thuật ngữ: 経験 (けいけん)", { size: 14, weight: 600, color: T.text });
  s12.rect(844, 514, 528, 46, { fill: T.bg, stroke: T.border, r: 10 });
  s12.text(862, 528, "Định nghĩa: Kinh nghiệm", { size: 14, weight: 600, color: T.text });
  s12.rect(304, 578, 1068, 46, { fill: T.bg, stroke: T.border, r: 10 });
  s12.text(322, 592, "Câu ví dụ: 日本で働いた経験があります。", { size: 13.5, color: T.sub });

  revn = await updateFile(cookie, file.id, revn, vern, pb.changes);
  console.log("Page 3 (Study, Review, Exam, Live, Create) seeded (revn =", revn, ")");
}

// ── PAGE 4: CLASSES, LMS, MANGA/VIDEO, WALLET, ADMIN (08, 13–16) ───────────
{
  const pb = new PageBuilder(pageIds.classesAdmin);

  // 08 Classes Hub
  const s8 = pb.board("08 · Không gian Lớp học (Classes Hub)", 100, 100, 1440, 960, T.bg);
  s8.appChrome("classes");
  s8.text(276, 92, "KHÔNG GIAN LỚP HỌC", { size: 11, weight: 800, color: T.primary });
  s8.text(276, 114, "Lớp học", { size: 28, weight: 800, color: T.text });
  s8.text(276, 154, "Tổ chức lớp học, giao học phần & bài tập, chạy Live Quiz và theo dõi tiến độ học viên.", { size: 14, color: T.sub });
  s8.button(1082, 114, 156, 42, "Tham gia bằng mã", T.surface, T.text, T.border);
  s8.button(1250, 114, 150, 42, "+ Tạo lớp học", T.primary, T.white);
  [
    ["Tổng số lớp", "4 lớp", T.primary], ["Đang giảng dạy", "2 lớp", T.violet],
    ["Tổng học viên", "68 thành viên", T.emerald], ["Học phần đã giao", "19 bộ học", T.amber],
  ].forEach(([l, v, c], i) => {
    const x = 276 + i * 286;
    s8.rect(x, 198, 268, 94, { fill: T.surface, stroke: T.border, r: 16 });
    s8.rect(x + 20, 214, 38, 4, { fill: c, r: 2 });
    s8.text(x + 20, 226, l, { size: 12, weight: 600, color: T.sub });
    s8.text(x + 20, 252, v, { size: 20, weight: 800, color: T.text });
  });
  s8.badge(276, 318, "Tất cả (4)", T.primary, T.white, 92, 34);
  s8.badge(378, 318, "Đang dạy (2)", T.surface, T.sub, 106, 34);
  s8.badge(494, 318, "Đang học (2)", T.surface, T.sub, 106, 34);
  [
    ["JL", "Luyện thi JLPT N3 — Khóa K12", "Chủ lớp", "28 thành viên · 9 học phần", "N3K12A", T.primary],
    ["TO", "TOEIC 750+ Intensive", "Giáo viên", "22 thành viên · 6 học phần", "TC750B", T.violet],
    ["GT", "Tiếng Nhật Giao Tiếp Thực Tế", "Học viên", "18 thành viên · 4 học phần", "GTJP26", T.emerald],
  ].forEach(([av, t, r, s, code, c], i) => {
    const x = 276 + i * 380;
    s8.rect(x, 374, 362, 232, { fill: T.surface, stroke: T.border, r: 18 });
    s8.rect(x, 374, 362, 76, { fill: c, r: 16 });
    s8.rect(x + 20, 390, 44, 44, { fill: T.white, opacity: 0.22, r: 12 });
    s8.text(x + 20, 402, av, { w: 44, size: 16, weight: 800, color: T.white, align: "center" });
    s8.badge(x + 264, 400, r, T.white, c, 78, 24);
    s8.text(x + 20, 468, t, { w: 322, size: 16, weight: 800, color: T.text });
    s8.text(x + 20, 504, s, { size: 12.5, color: T.sub });
    s8.rect(x + 20, 544, 322, 1, { fill: T.border, r: 0 });
    s8.badge(x + 20, 558, "Mã: " + code, T.muted, T.text, 108, 28);
    s8.text(x + 240, 563, "Vào lớp →", { w: 102, size: 13, weight: 700, color: T.primary, align: "right" });
  });

  // 13 Class Detail LMS
  const s13 = pb.board("13 · Chi tiết Lớp học (LMS Modules & XP)", 1660, 100, 1440, 960, T.bg);
  s13.appChrome("classes");
  s13.rect(276, 92, 1124, 104, { fill: T.emerald, r: 20 });
  s13.text(308, 112, "MÃ MỜI: N3K12A  ·  28 THÀNH VIÊN", { size: 11.5, weight: 800, color: "#d1fae5" });
  s13.text(308, 138, "Luyện thi JLPT N3 — Khóa K12", { size: 26, weight: 800, color: T.white });
  s13.button(1042, 124, 162, 42, "⚡ Mở Live Quiz", T.white, T.emerald);
  s13.button(1216, 124, 158, 42, "📊 Dashboard lớp", "#065f46", T.white);
  s13.rect(276, 214, 620, 42, { fill: T.muted, r: 12 });
  s13.text(286, 226, "Bảng tin", { w: 86, size: 13, weight: 600, color: T.sub, align: "center" });
  s13.rect(384, 218, 136, 34, { fill: T.surface, r: 9 });
  s13.text(384, 226, "Modules lộ trình", { w: 136, size: 13, weight: 800, color: T.text, align: "center" });
  s13.text(530, 226, "Học phần", { w: 88, size: 13, weight: 600, color: T.sub, align: "center" });
  s13.text(628, 226, "Bài tập", { w: 80, size: 13, weight: 600, color: T.sub, align: "center" });
  s13.text(718, 226, "Video", { w: 72, size: 13, weight: 600, color: T.sub, align: "center" });
  s13.text(798, 226, "Bảng điểm", { w: 90, size: 13, weight: 600, color: T.sub, align: "center" });
  s13.rect(276, 276, 780, 420, { fill: T.surface, stroke: T.border, r: 18 });
  s13.text(304, 298, "Module 1: Tuần 1 — Nền tảng Kanji & Ngữ pháp", { size: 18, weight: 800, color: T.text });
  s13.badge(918, 296, "Hoàn thành 2/3", T.emeraldBg, T.emerald, 114, 26);
  [
    ["✅ [Flashcard] 300 Kanji N3 Tuần 1", "95% điểm", T.accent, T.primary],
    ["✅ [Video] Bài giảng phân biệt 〜につれて / 〜にしたがって", "18:40", T.muted, T.sub],
    ["⏳ [Bài tập] Dịch 10 câu ngữ pháp bài 1", "Hạn: Thứ 6", T.amberBg, T.amber],
  ].forEach(([t, b, bg, fg], i) => {
    const y = 348 + i * 86;
    s13.rect(304, y, 724, 68, { fill: T.bg, stroke: T.border, r: 12 });
    s13.text(324, y + 24, t, { size: 14, weight: 700, color: T.text });
    s13.badge(914, y + 20, b, bg, fg, 96, 28);
  });
  s13.rect(1078, 276, 322, 420, { fill: T.surface, stroke: T.border, r: 18 });
  s13.text(1104, 298, "🎯 Mục tiêu tuần này", { size: 16, weight: 800, color: T.text });
  s13.text(1104, 336, "450 / 500 XP (90%)", { size: 14, weight: 700, color: T.primary });
  s13.rect(1104, 366, 270, 10, { fill: T.muted, r: 5 });
  s13.rect(1104, 366, 243, 10, { fill: T.primary, r: 5 });
  s13.text(1104, 410, "🏆 Top chăm chỉ tuần", { size: 16, weight: 800, color: T.text });
  s13.text(1104, 446, "1. Minh Anh — 620 XP\n2. Gia Huy — 540 XP\n3. Mỹ Lam — 450 XP", { w: 260, size: 14, weight: 600, color: T.text });

  // 14 Manga & Video Immersion
  const s14 = pb.board("14 · Truyện Manga OCR & Video Phụ đề", 3220, 100, 1440, 960, T.bg);
  s14.appChrome("manga");
  s14.text(276, 94, "Kho Truyện & Video học tập", { size: 28, weight: 800, color: T.text });
  s14.text(276, 134, "Chạm vào bất kỳ từ nào trong truyện OCR hoặc phụ đề video để lưu nhanh về bộ Flashcard.", { size: 14, color: T.sub });
  s14.button(1182, 102, 218, 42, "+ Tải tập truyện / Video", T.primary, T.white);
  s14.rect(276, 186, 548, 520, { fill: T.surface, stroke: T.border, r: 18 });
  s14.badge(302, 212, "📖 Manga OCR Reader", T.accent, T.primary, 160, 26);
  s14.badge(644, 212, "Trang 14 / 180", T.emeraldBg, T.emerald, 152, 26);
  s14.rect(302, 258, 496, 220, { fill: T.muted, stroke: T.border, r: 14 });
  s14.rect(390, 314, 320, 62, { fill: T.surface, stroke: T.primary, sw: 2, r: 12 });
  s14.text(390, 332, "「今日は特別な日だね！」", { w: 320, size: 19, weight: 800, color: T.text, align: "center" });
  s14.rect(302, 500, 496, 176, { fill: T.bg, stroke: T.border, r: 14 });
  s14.text(324, 520, "特別 (とくべつ)", { size: 18, weight: 800, color: T.text });
  s14.button(620, 514, 158, 36, "+ Lưu vào [Temp] N3", T.primary, T.white);
  s14.text(324, 560, "Đặc biệt (Tính từ -na)", { size: 14, weight: 600, color: T.text });
  s14.text(324, 590, "Xuất hiện 14 lần trong thư viện truyện của bạn · Có sẵn ví dụ ngữ cảnh", { w: 452, size: 12.5, color: T.sub });

  s14.rect(848, 186, 552, 520, { fill: T.surface, stroke: T.border, r: 18 });
  s14.badge(874, 212, "🎬 Video Phụ đề tương tác", T.violetBg, T.violet, 188, 26);
  s14.rect(874, 258, 500, 260, { fill: T.dark, r: 14 });
  s14.text(874, 356, "▶  08:24 / 22:15", { w: 500, size: 22, weight: 800, color: T.white, align: "center" });
  s14.rect(954, 456, 340, 42, { fill: "#000000", opacity: 0.75, r: 8 });
  s14.text(954, 467, "試験の準備はもう終わりましたか？", { w: 340, size: 14.5, weight: 700, color: T.white, align: "center" });
  s14.text(874, 540, "Phụ đề đồng bộ (Bấm để lặp câu Shadowing)", { size: 15, weight: 800, color: T.text });
  s14.rect(874, 576, 500, 48, { fill: T.accent, stroke: T.primary, r: 10 });
  s14.text(894, 591, "08:22  試験の準備はもう終わりましたか？", { size: 13.5, weight: 700, color: T.primary });
  s14.rect(874, 636, 500, 48, { fill: T.bg, stroke: T.border, r: 10 });
  s14.text(894, 651, "08:27  はい、昨日すべて復習しました。", { size: 13.5, color: T.sub });

  // 15 Wallet & Settings (Row 2)
  const s15 = pb.board("15 · Ví SePay VietQR & Hồ sơ cá nhân", 100, 1200, 1440, 960, T.bg);
  s15.appChrome("wallet");
  s15.rect(276, 92, 548, 232, { fill: T.primaryDark, r: 20 });
  s15.text(308, 114, "HQUIZLET WALLET · SEPAY VIETQR", { size: 11.5, weight: 800, color: "#a5b4fc" });
  s15.text(308, 144, "Số dư khả dụng", { size: 13.5, color: "#e0e7ff" });
  s15.text(308, 174, "250.000₫", { size: 36, weight: 800, color: T.white });
  s15.text(308, 274, "Tự động cộng sau 5–15 giây qua SePay Webhook", { size: 12.5, color: "#c7d2fe" });
  s15.button(662, 260, 134, 42, "+ Nạp tiền QR", T.white, T.primary);
  s15.rect(848, 92, 552, 232, { fill: T.surface, stroke: T.border, r: 20 });
  s15.text(876, 114, "Hồ sơ tài khoản", { size: 18, weight: 800, color: T.text });
  s15.badge(1254, 112, "✓ Đã xác thực", T.emeraldBg, T.emerald, 118, 26);
  s15.text(876, 152, "Email: nh2515901.1@gmail.com  ·  Liên kết Google OAuth", { size: 13, color: T.sub });
  s15.rect(876, 184, 496, 44, { fill: T.bg, stroke: T.border, r: 10 });
  s15.text(894, 196, "Mỹ Lam Trương", { size: 14, weight: 600, color: T.text });
  s15.button(876, 254, 148, 42, "Lưu hồ sơ", T.primary, T.white);
  s15.rect(276, 352, 1124, 340, { fill: T.surface, stroke: T.border, r: 18 });
  s15.text(304, 376, "Lịch sử giao dịch gần đây", { size: 18, weight: 800, color: T.text });
  [
    ["30/12/2026 19:20", "Nạp tiền qua VietQR (Mã: HQ20261230)", "Nạp tiền", "+300.000₫", T.emeraldBg, T.emerald],
    ["29/12/2026 21:05", "Mở khóa bộ đề JLPT N3 VIP 2010–2025", "Mua học phần", "-50.000₫", T.violetBg, T.rose],
  ].forEach(([dt, note, tp, amt, bg, fg], i) => {
    const y = 424 + i * 74;
    s15.rect(304, y, 1068, 58, { fill: T.bg, stroke: T.border, r: 12 });
    s15.text(324, y + 20, dt, { size: 12.5, color: T.sub });
    s15.text(490, y + 20, note, { size: 13.5, weight: 700, color: T.text });
    s15.badge(1040, y + 16, tp, bg, fg, 114, 26);
    s15.text(1220, y + 20, amt, { w: 132, size: 14.5, weight: 800, color: fg, align: "right" });
  });

  // 16 Admin Console (Row 2)
  const s16 = pb.board("16 · Quản trị hệ thống (Admin Console)", 1660, 1200, 1440, 960, T.bg);
  s16.appChrome("admin");
  s16.text(276, 92, "HỆ THỐNG · PLATFORM ADMIN", { size: 11, weight: 800, color: T.primary });
  s16.text(276, 114, "Tổng quan quản trị", { size: 28, weight: 800, color: T.text });
  s16.rect(820, 112, 580, 42, { fill: T.muted, r: 12 });
  s16.rect(824, 116, 116, 34, { fill: T.surface, r: 9 });
  s16.text(824, 125, "Tổng quan", { w: 116, size: 12.5, weight: 800, color: T.text, align: "center" });
  s16.text(944, 125, "Người dùng", { w: 116, size: 12.5, weight: 600, color: T.sub, align: "center" });
  s16.text(1060, 125, "IAM Roles", { w: 108, size: 12.5, weight: 600, color: T.sub, align: "center" });
  s16.text(1170, 125, "Thanh toán", { w: 114, size: 12.5, weight: 600, color: T.sub, align: "center" });
  s16.text(1286, 125, "Audit Log", { w: 106, size: 12.5, weight: 600, color: T.sub, align: "center" });
  [
    ["Tổng người dùng", "1.284", "+18% tuần này", T.emeraldBg, T.emerald],
    ["Active 7 ngày", "412", "32% MAU", T.accent, T.primary],
    ["Doanh thu tháng", "18,4M₫", "SePay Auto", T.amberBg, T.amber],
    ["Cảnh báo bảo mật", "0", "Rate limit OK", T.emeraldBg, T.emerald],
  ].forEach(([l, v, b, bg, fg], i) => {
    const x = 276 + i * 286;
    s16.rect(x, 180, 268, 114, { fill: T.surface, stroke: T.border, r: 16 });
    s16.text(x + 20, 196, l, { size: 12, weight: 600, color: T.sub });
    s16.text(x + 20, 220, v, { size: 24, weight: 800, color: T.text });
    s16.badge(x + 20, 258, b, bg, fg, 114, 24);
  });
  s16.rect(276, 322, 1124, 390, { fill: T.surface, stroke: T.border, r: 18 });
  s16.text(304, 346, "Nhật ký kiểm toán (Audit Log mới nhất)", { size: 18, weight: 800, color: T.text });
  [
    ["19:45:12", "Admin #1", "iam:AssignRole", "user:42 → Teacher", "ALLOW", T.emeraldBg, T.emerald],
    ["19:32:04", "System", "auth:GoogleOAuth", "user:89 (Linked Gmail)", "ALLOW", T.emeraldBg, T.emerald],
    ["19:20:11", "System", "auth:RegisterOTP", "user:90 (Verified OTP)", "ALLOW", T.emeraldBg, T.emerald],
    ["19:10:55", "User #51", "dashboard:ViewAdmin", "platform", "DENY", T.roseBg, T.rose],
  ].forEach(([tm, ac, act, res, st, bg, fg], i) => {
    const y = 392 + i * 68;
    s16.rect(304, y, 1068, 54, { fill: T.bg, stroke: T.border, r: 10 });
    s16.text(324, y + 18, tm, { size: 12.5, color: T.sub });
    s16.text(440, y + 18, ac, { size: 13, weight: 700, color: T.text });
    s16.text(590, y + 18, act, { size: 13, weight: 700, color: T.primary });
    s16.text(820, y + 18, res, { size: 13, color: T.sub });
    s16.badge(1272, y + 14, st, bg, fg, 80, 26);
  });

  revn = await updateFile(cookie, file.id, revn, vern, pb.changes);
  console.log("Page 4 (Classes, LMS, Manga/Video, Wallet, Admin) seeded (revn =", revn, ")");
}

const workspaceUrl = `${BASE}/#/workspace?team-id=${teamId}&file-id=${file.id}&page-id=${pageIds.foundations}`;
console.log("\n✅ DONE! Open Penpot Workspace:");
console.log("   URL:", workspaceUrl);
console.log("   File ID:", file.id);
console.log("   Team ID:", teamId);
console.log("   Project ID:", proj.id);
