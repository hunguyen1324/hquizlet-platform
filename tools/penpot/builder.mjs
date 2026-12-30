import crypto from 'node:crypto';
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

export { BASE, EMAIL, PASSWORD, T, tmap, tk, tu, rpcJson, updateFile, PageBuilder };
