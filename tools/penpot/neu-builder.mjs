// tools/penpot/neu-builder.mjs
// High-craft Soft UI / Modern Neumorphism Penpot Transit Builder
// Inspired by Ricardo Oliva Alonso's CodePen (YzyaRPN) + modern SaaS CodePen craft.

import crypto from "node:crypto";

export { EMAIL, PASSWORD };
export const BASE = process.env.PENPOT_URL || "http://localhost:9010";
export const RPC = `${BASE}/api/rpc/command`;
import { EMAIL, PASSWORD, checkLogin } from "./credentials.mjs";

export const ZERO_UUID = "00000000-0000-0000-0000-000000000000";

export const N = {
  // Exact YzyaRPN Neumorphism Core
  bg: "#ecf0f3",
  bgSoft: "#f3f6f9",
  card: "#f5f7fa",
  white: "#ffffff",
  shadowDark: "#d1d9e6",
  shadowDeep: "#c1ccdc",
  shadowLight: "#f9f9f9",
  borderSoft: "#e2e8f0",

  // Brand Royal Blue (YzyaRPN #4B70E2 + harmonized indigo)
  primary: "#4b70e2",
  primaryDeep: "#395bd0",
  primaryGlow: "#6384f0",
  primarySoft: "#e4ebfd",
  indigo: "#5b5ce6",

  // High-Contrast Ink (WCAG readable on #ecf0f3)
  ink: "#181818",
  ink2: "#334155",
  muted: "#64748b",
  hint: "#a0a5a8",

  // Semantic Accents
  emerald: "#10b981",
  emeraldDark: "#047857",
  emeraldBg: "#dff7ee",
  violet: "#7c3aed",
  violetBg: "#ede9fe",
  amber: "#f59e0b",
  amberDark: "#b45309",
  amberBg: "#fef3c7",
  rose: "#e11d48",
  roseBg: "#ffe4e8",
  cyan: "#0ea5e9",
  cyanBg: "#e0f2fe",

  // Dark Glass-Neumorphism (Live Quiz Arena)
  darkBg: "#0f1629",
  darkCard: "#172038",
  darkCard2: "#1e2946",
  darkShadow: "#070b15",
  darkLight: "#253358",
  darkText: "#f1f5f9",
  darkMuted: "#94a3b8",
};

export const tmap = (obj) => {
  const out = ["^ "];
  for (const [k, v] of Object.entries(obj)) {
    out.push(k.startsWith("~:") || k.startsWith("~u") ? k : `~:${k}`, v);
  }
  return out;
};
export const tu = (id) => `~u${id}`;
export const tk = (k) => `~:${k}`;
export const selrect = (x, y, w, h) =>
  tmap({ x, y, width: w, height: h, x1: x, y1: y, x2: x + w, y2: y + h });
export const pts = (x, y, w, h) => [
  tmap({ x, y }),
  tmap({ x: x + w, y }),
  tmap({ x: x + w, y: y + h }),
  tmap({ x, y: y + h }),
];
export const mat = () => tmap({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });

// Shadow helpers
export const sh = (style, color, ox, oy, blur, spread = 0, opacity = 1) =>
  tmap({
    id: tu(crypto.randomUUID()),
    style: tk(style),
    color: tmap({ color, opacity }),
    "offset-x": ox,
    "offset-y": oy,
    blur,
    spread,
    hidden: false,
  });

export const SHADOW = {
  // Exact YzyaRPN outer card shadow
  mainCard: () => [
    sh("drop-shadow", N.shadowDark, 10, 10, 16, 0, 1),
    sh("drop-shadow", N.shadowLight, -10, -10, 16, 0, 1),
  ],
  // Soft elevated UI card (dashboard / library)
  card: () => [
    sh("drop-shadow", N.shadowDark, 6, 6, 14, 0, 0.85),
    sh("drop-shadow", N.white, -6, -6, 14, 0, 0.9),
  ],
  // Subtle lifted tile / pill
  pill: () => [
    sh("drop-shadow", N.shadowDark, 4, 4, 8, 0, 0.85),
    sh("drop-shadow", N.white, -4, -4, 8, 0, 0.95),
  ],
  // Inset input / recessed well (exact YzyaRPN)
  inset: () => [
    sh("inner-shadow", N.shadowDark, 3, 3, 6, 0, 0.95),
    sh("inner-shadow", N.shadowLight, -3, -3, 6, 0, 1),
  ],
  // Deep inset circle (.switch__circle)
  insetDeep: () => [
    sh("inner-shadow", N.shadowDark, 8, 8, 12, 0, 1),
    sh("inner-shadow", N.shadowLight, -8, -8, 12, 0, 1),
  ],
  // Sliding switch panel divider shadow
  switchPanel: () => [
    sh("drop-shadow", N.shadowDark, 4, 4, 12, 0, 1),
    sh("drop-shadow", N.shadowLight, -4, -4, 12, 0, 1),
  ],
  // Primary CTA royal-blue glow + light top highlight
  primaryBtn: () => [
    sh("drop-shadow", N.primary, 0, 8, 18, 0, 0.34),
    sh("drop-shadow", N.shadowDark, 6, 6, 12, 0, 0.7),
    sh("drop-shadow", N.shadowLight, -4, -4, 10, 0, 0.85),
  ],
  // Hero elevated 3D flashcard
  hero3D: () => [
    sh("drop-shadow", N.shadowDeep, 14, 16, 28, 0, 0.8),
    sh("drop-shadow", N.white, -10, -10, 22, 0, 0.95),
  ],
  // Dark neumorphic card (Live Quiz Arena)
  darkCard: () => [
    sh("drop-shadow", N.darkShadow, 8, 8, 20, 0, 0.85),
    sh("drop-shadow", N.darkLight, -5, -5, 14, 0, 0.45),
  ],
};

export const linGrad = (c1, c2, sx = 0, sy = 0, ex = 1, ey = 1, o1 = 1, o2 = 1) =>
  tmap({
    "fill-opacity": 1,
    "fill-color-gradient": tmap({
      type: tk("linear"),
      "start-x": sx,
      "start-y": sy,
      "end-x": ex,
      "end-y": ey,
      width: 1,
      stops: [
        tmap({ color: c1, opacity: o1, offset: 0 }),
        tmap({ color: c2, opacity: o2, offset: 1 }),
      ],
    }),
  });

export async function rpcJson(cmd, body = {}, cookie = "") {
  checkLogin(cmd, body);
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
  try {
    data = JSON.parse(text);
  } catch {}
  return { ok: res.ok, status: res.status, data, cookie: nextCookie };
}

export async function updateFile(cookie, fileId, revn, vern, changes) {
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
  return parsed.lagged?.length ? parsed.lagged[parsed.lagged.length - 1].revn : revn + 1;
}

function makeFills(opts) {
  if (opts.gradient) return [opts.gradient];
  if (opts.fill) return [tmap({ "fill-color": opts.fill, "fill-opacity": opts.opacity ?? 1 })];
  return [];
}

function makeStrokes(opts) {
  if (!opts.stroke) return [];
  return [
    tmap({
      "stroke-color": opts.stroke,
      "stroke-opacity": opts.strokeOpacity ?? 1,
      "stroke-width": opts.sw ?? 1,
      "stroke-style": tk(opts.strokeStyle || "solid"),
      "stroke-alignment": tk(opts.strokeAlign || "inner"),
    }),
  ];
}

function unpackRadii(r) {
  if (Array.isArray(r)) return [r[0] ?? 0, r[1] ?? 0, r[2] ?? 0, r[3] ?? 0];
  const v = r ?? 12;
  return [v, v, v, v];
}

export class PageBuilder {
  constructor(pageId) {
    this.pageId = pageId;
    this.changes = [];
  }

  board(name, x, y, w, h, fill = N.bg) {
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
          x,
          y,
          width: w,
          height: h,
          rotation: 0,
          "show-content": false,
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
    return new FrameCtx(this, id, x, y, w, h);
  }
}

export class FrameCtx {
  constructor(pb, frameId, ox, oy, w, h) {
    this.pb = pb;
    this.frameId = frameId;
    this.ox = ox;
    this.oy = oy;
    this.w = w;
    this.h = h;
  }

  /** Nested frame with clip-content (`show-content: false`) for clean overflow masking */
  clipFrame(rx, ry, w, h, opts = {}) {
    const id = crypto.randomUUID();
    const x = this.ox + rx;
    const y = this.oy + ry;
    const [r1, r2, r3, r4] = unpackRadii(opts.r ?? 16);
    const obj = {
      id: tu(id),
      name: opts.name || "ClipFrame",
      type: tk("frame"),
      x,
      y,
      width: w,
      height: h,
      r1,
      r2,
      r3,
      r4,
      rotation: 0,
      "show-content": opts.clip === false ? true : false,
      selrect: selrect(x, y, w, h),
      points: pts(x, y, w, h),
      transform: mat(),
      "transform-inverse": mat(),
      "parent-id": tu(this.frameId),
      "frame-id": tu(this.frameId),
      fills: makeFills(opts),
      strokes: makeStrokes(opts),
      shapes: [],
    };
    if (opts.shadows?.length) obj.shadow = opts.shadows;
    this.pb.changes.push(
      tmap({
        type: tk("add-obj"),
        id: tu(id),
        "page-id": tu(this.pb.pageId),
        "frame-id": tu(this.frameId),
        "parent-id": tu(this.frameId),
        obj: tmap(obj),
      })
    );
    return new FrameCtx(this.pb, id, x, y, w, h);
  }

  rect(rx, ry, w, h, opts = {}) {
    const id = crypto.randomUUID();
    const x = this.ox + rx;
    const y = this.oy + ry;
    const [r1, r2, r3, r4] = unpackRadii(opts.r ?? 12);
    const obj = {
      id: tu(id),
      name: opts.name || "Box",
      type: tk("rect"),
      x,
      y,
      width: w,
      height: h,
      r1,
      r2,
      r3,
      r4,
      rotation: 0,
      selrect: selrect(x, y, w, h),
      points: pts(x, y, w, h),
      transform: mat(),
      "transform-inverse": mat(),
      "parent-id": tu(this.frameId),
      "frame-id": tu(this.frameId),
      fills: makeFills(opts),
      strokes: makeStrokes(opts),
    };
    if (opts.shadows?.length) obj.shadow = opts.shadows;
    this.pb.changes.push(
      tmap({
        type: tk("add-obj"),
        id: tu(id),
        "page-id": tu(this.pb.pageId),
        "frame-id": tu(this.frameId),
        "parent-id": tu(this.frameId),
        obj: tmap(obj),
      })
    );
    return id;
  }

  circle(rx, ry, d, opts = {}) {
    const id = crypto.randomUUID();
    const x = this.ox + rx;
    const y = this.oy + ry;
    const w = opts.w ?? d;
    const h = opts.h ?? d;
    const obj = {
      id: tu(id),
      name: opts.name || "Circle",
      type: tk("circle"),
      x,
      y,
      width: w,
      height: h,
      rotation: 0,
      selrect: selrect(x, y, w, h),
      points: pts(x, y, w, h),
      transform: mat(),
      "transform-inverse": mat(),
      "parent-id": tu(this.frameId),
      "frame-id": tu(this.frameId),
      fills: makeFills(opts),
      strokes: makeStrokes(opts),
    };
    if (opts.shadows?.length) obj.shadow = opts.shadows;
    this.pb.changes.push(
      tmap({
        type: tk("add-obj"),
        id: tu(id),
        "page-id": tu(this.pb.pageId),
        "frame-id": tu(this.frameId),
        "parent-id": tu(this.frameId),
        obj: tmap(obj),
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
    const fontFamily = opts.font || "Inter";
    const fontId = fontFamily === "Montserrat" ? "gfont-montserrat" : "gfont-inter";
    const w = opts.w ?? Math.max(40, Math.round(String(str).length * size * 0.62));
    const h = opts.h ?? Math.round(size * (opts.lineHeight ?? 1.4));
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
          name: opts.name || String(str).slice(0, 30),
          type: tk("text"),
          x,
          y,
          width: w,
          height: h,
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
                        "font-family": fontFamily,
                        "font-id": fontId,
                        "font-variant-id": variant,
                        "font-size": String(size),
                        "font-weight": weight,
                        "font-style": "normal",
                        "line-height": String(opts.lineHeight ?? 1.4),
                        "letter-spacing": String(opts.ls ?? 0),
                        fills: [tmap({ "fill-color": opts.color || N.ink, "fill-opacity": opts.opacity ?? 1 })],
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

  // ── High-Craft Soft UI Macros ──────────────────────────────────────────

  neuCard(x, y, w, h, opts = {}) {
    return this.rect(x, y, w, h, {
      name: opts.name || "SoftCard",
      fill: opts.fill || N.bg,
      gradient: opts.gradient,
      r: opts.r ?? 20,
      stroke: opts.stroke ?? N.white,
      strokeOpacity: opts.strokeOpacity ?? 0.65,
      sw: opts.sw ?? 1,
      shadows: opts.shadows || SHADOW.card(),
    });
  }

  neuInset(x, y, w, h, opts = {}) {
    return this.rect(x, y, w, h, {
      name: opts.name || "InsetWell",
      fill: opts.fill || N.bg,
      r: opts.r ?? 14,
      shadows: opts.shadows || SHADOW.inset(),
    });
  }

  neuInput(x, y, w, h, placeholder, opts = {}) {
    this.neuInset(x, y, w, h, { name: `Input/${placeholder}`, r: opts.r ?? Math.round(h / 2) });
    if (opts.icon) {
      this.text(x + 18, y + Math.round((h - 16) / 2), opts.icon, {
        w: 22,
        size: 14,
        color: N.muted,
        align: "center",
      });
    }
    const tx = opts.icon ? x + 46 : x + 22;
    this.text(tx, y + Math.round((h - 18) / 2), opts.value || placeholder, {
      w: w - (tx - x) - 18,
      size: 13.5,
      weight: opts.value ? 600 : 400,
      color: opts.value ? N.ink : N.hint,
    });
  }

  neuButton(x, y, w, h, label, variant = "primary", opts = {}) {
    const r = opts.r ?? Math.round(h / 2);
    if (variant === "primary") {
      this.rect(x, y, w, h, {
        name: `BtnPrimary/${label}`,
        gradient: linGrad(N.primary, N.primaryDeep, 0, 0, 1, 1),
        r,
        shadows: SHADOW.primaryBtn(),
      });
      this.text(x + 10, y + Math.round((h - 18) / 2), label, {
        w: w - 20,
        size: opts.size ?? 13.5,
        weight: 700,
        font: opts.font || "Montserrat",
        ls: opts.ls ?? 0.6,
        color: N.white,
        align: "center",
      });
    } else if (variant === "google") {
      this.rect(x, y, w, h, {
        name: `BtnGoogle/${label}`,
        fill: N.bg,
        r,
        stroke: N.white,
        strokeOpacity: 0.8,
        shadows: SHADOW.pill(),
      });
      this.circle(x + 14, y + Math.round((h - 28) / 2), 28, {
        name: "GoogleOrb",
        fill: N.white,
        shadows: [sh("drop-shadow", N.shadowDark, 2, 2, 5, 0, 0.7)],
      });
      this.text(x + 14, y + Math.round((h - 18) / 2), "G", {
        w: 28,
        size: 15,
        weight: 800,
        font: "Montserrat",
        color: "#4285F4",
        align: "center",
      });
      this.text(x + 48, y + Math.round((h - 18) / 2), label, {
        w: w - 64,
        size: 13.5,
        weight: 700,
        color: N.ink,
        align: "center",
      });
    } else if (variant === "soft") {
      this.rect(x, y, w, h, {
        name: `BtnSoft/${label}`,
        fill: N.bg,
        r,
        stroke: N.white,
        strokeOpacity: 0.7,
        shadows: SHADOW.pill(),
      });
      this.text(x + 10, y + Math.round((h - 18) / 2), label, {
        w: w - 20,
        size: opts.size ?? 13,
        weight: 700,
        color: opts.color || N.ink2,
        align: "center",
      });
    } else if (variant === "ghost") {
      this.rect(x, y, w, h, {
        name: `BtnGhost/${label}`,
        fill: N.primarySoft,
        r,
      });
      this.text(x + 10, y + Math.round((h - 18) / 2), label, {
        w: w - 20,
        size: opts.size ?? 13,
        weight: 700,
        color: N.primary,
        align: "center",
      });
    } else if (variant === "danger") {
      this.rect(x, y, w, h, {
        name: `BtnDanger/${label}`,
        fill: N.roseBg,
        r,
        stroke: "#fecdd3",
      });
      this.text(x + 10, y + Math.round((h - 18) / 2), label, {
        w: w - 20,
        size: opts.size ?? 13,
        weight: 700,
        color: N.rose,
        align: "center",
      });
    } else if (variant === "dark") {
      this.rect(x, y, w, h, {
        name: `BtnDark/${label}`,
        gradient: linGrad(N.primary, N.violet, 0, 0, 1, 1),
        r,
        shadows: [sh("drop-shadow", N.primary, 0, 8, 22, 0, 0.45)],
      });
      this.text(x + 10, y + Math.round((h - 18) / 2), label, {
        w: w - 20,
        size: opts.size ?? 14,
        weight: 800,
        font: "Montserrat",
        color: N.white,
        align: "center",
      });
    }
  }

  badge(x, y, label, bg, fg, w = 88, h = 24) {
    this.rect(x, y, w, h, { name: `Badge/${label}`, fill: bg, r: Math.round(h / 2) });
    this.text(x + 6, y + Math.round((h - 14) / 2), label, {
      w: w - 12,
      size: 11,
      weight: 700,
      color: fg,
      align: "center",
    });
  }

  /** Segmented Soft UI Pill Control (recessed well + raised active pill) */
  segmented(x, y, items, activeIdx, itemW = 112, h = 42) {
    const totalW = items.length * itemW + 8;
    this.neuInset(x, y, totalW, h, { name: "SegmentedWell", r: Math.round(h / 2) });
    items.forEach((label, i) => {
      const ix = x + 4 + i * itemW;
      const isAct = i === activeIdx;
      if (isAct) {
        this.rect(ix, y + 4, itemW, h - 8, {
          name: `SegActive/${label}`,
          fill: N.white,
          r: Math.round((h - 8) / 2),
          shadows: [sh("drop-shadow", N.shadowDark, 3, 3, 7, 0, 0.85)],
        });
      }
      this.text(ix + 6, y + Math.round((h - 16) / 2), label, {
        w: itemW - 12,
        size: 12.5,
        weight: isAct ? 700 : 600,
        color: isAct ? N.primary : N.muted,
        align: "center",
      });
    });
    return totalW;
  }

  /** Tactile Progress Bar (inset track + royal-blue gradient fill) */
  progressBar(x, y, w, h, pct, color1 = N.primary, color2 = N.primaryGlow) {
    const r = Math.round(h / 2);
    this.neuInset(x, y, w, h, { name: "ProgressTrack", r });
    const fw = Math.max(h, Math.round((w * Math.min(100, Math.max(0, pct))) / 100));
    this.rect(x, y, fw, h, {
      name: "ProgressFill",
      gradient: linGrad(color1, color2, 0, 0, 1, 0),
      r,
    });
  }

  /** Soft UI Circular Progress Gauge (concentric extruded + inset + accent ring) */
  progressRing(x, y, d, pctText, subText, accent = N.primary) {
    // Outer soft extruded disc
    this.circle(x, y, d, {
      name: "RingOuter",
      fill: N.bg,
      shadows: SHADOW.card(),
    });
    // Accent ring halo
    const pad1 = 10;
    this.circle(x + pad1, y + pad1, d - pad1 * 2, {
      name: "RingAccent",
      fill: N.bg,
      stroke: accent,
      sw: 9,
      strokeOpacity: 0.9,
    });
    // Inner soft disc
    const pad2 = 22;
    this.circle(x + pad2, y + pad2, d - pad2 * 2, {
      name: "RingInner",
      fill: N.bg,
      shadows: SHADOW.inset(),
    });
    this.text(x, y + Math.round(d * 0.34), pctText, {
      w: d,
      size: Math.round(d * 0.2),
      weight: 800,
      font: "Montserrat",
      color: N.ink,
      align: "center",
    });
    if (subText) {
      this.text(x, y + Math.round(d * 0.58), subText, {
        w: d,
        size: 11,
        weight: 600,
        color: N.muted,
        align: "center",
      });
    }
  }

  /** Airy Soft UI Study Set Card v2 (clean, uncluttered, progress bar + single subtle CTA) */
  studyCard(x, y, w, h, { type, title, subtitle, count, pct, tagColor, tagBg, owner = "ML" }) {
    this.neuCard(x, y, w, h, { name: `SetCard/${title}`, r: 22 });
    // Top row: type badge + owner avatar orb
    this.badge(x + 20, y + 18, type, tagBg || N.primarySoft, tagColor || N.primary, 84, 24);
    this.circle(x + w - 48, y + 16, 28, {
      name: "OwnerOrb",
      fill: N.bg,
      shadows: SHADOW.pill(),
    });
    this.text(x + w - 48, y + 23, owner, {
      w: 28,
      size: 10.5,
      weight: 800,
      color: N.primary,
      align: "center",
    });

    // Title & subtitle
    this.text(x + 20, y + 54, title, {
      w: w - 40,
      size: 15.5,
      weight: 800,
      font: "Montserrat",
      color: N.ink,
    });
    this.text(x + 20, y + 84, subtitle, {
      w: w - 40,
      size: 12.5,
      weight: 400,
      color: N.muted,
    });

    // Progress track
    if (typeof pct === "number") {
      this.progressBar(x + 20, y + h - 54, w - 40, 8, pct, tagColor || N.primary, N.primaryGlow);
      this.text(x + 20, y + h - 36, `${count}  ·  ${pct}% đã thuộc`, {
        w: w - 110,
        size: 11.5,
        weight: 600,
        color: N.muted,
      });
    } else {
      this.text(x + 20, y + h - 36, count, {
        w: w - 110,
        size: 11.5,
        weight: 600,
        color: N.muted,
      });
    }
    this.text(x + w - 92, y + h - 36, "Học ngay →", {
      w: 72,
      size: 12,
      weight: 700,
      color: N.primary,
      align: "right",
    });
  }

  /** Reorganized 5-Pillar Soft UI Shell (244px Rail + Clean Top Command Bar) */
  softShell(activeKey, { searchPlaceholder = "Tìm học phần, thư mục, lớp học..." } = {}) {
    // Subtle sidebar surface panel
    this.rect(0, 0, 244, this.h, {
      name: "SoftSidebar",
      fill: N.bg,
      shadows: [sh("drop-shadow", N.shadowDark, 6, 0, 16, 0, 0.7)],
    });

    // Brand Logo Header
    this.rect(22, 20, 38, 38, {
      name: "BrandMark",
      gradient: linGrad(N.primary, N.primaryDeep),
      r: 12,
      shadows: SHADOW.primaryBtn(),
    });
    this.text(22, 28, "H", { w: 38, size: 19, weight: 900, font: "Montserrat", color: N.white, align: "center" });
    this.text(70, 24, "HQuizlet", { size: 18, weight: 800, font: "Montserrat", color: N.ink });
    this.text(70, 45, "Soft Learning Studio", { size: 10.5, weight: 600, color: N.hint });

    // Pillar 1: Core Learning (5 items ONLY!)
    this.text(26, 86, "HỌC TẬP CHÍNH", { size: 10, weight: 800, font: "Montserrat", ls: 0.9, color: N.hint });
    const coreNav = [
      ["home", "🏠", "Trang chủ", 110],
      ["library", "📚", "Thư viện", 160],
      ["review", "🧠", "Ôn tập thông minh", 210],
      ["classes", "🏫", "Lớp học", 260],
      ["live", "⚡", "Live Quiz", 310],
    ];
    for (const [key, ico, label, y] of coreNav) {
      const act = key === activeKey;
      if (act) {
        // Inset recessed pill for active item (signature Neumorphism state!)
        this.neuInset(16, y, 212, 42, { name: `NavActive/${label}`, r: 14 });
        this.rect(18, y + 10, 4, 22, { name: "ActiveBar", fill: N.primary, r: 2 });
      }
      this.text(30, y + 11, ico, { w: 22, size: 14, align: "center" });
      this.text(58, y + 12, label, {
        w: 158,
        size: 13.5,
        weight: act ? 700 : 600,
        color: act ? N.primary : N.ink2,
      });
    }

    // Pillar 2: Immersion (Consolidated!)
    this.rect(24, 372, 196, 1, { name: "NavDivider1", fill: N.shadowDark, opacity: 0.6, r: 0 });
    this.text(26, 390, "NGỮ CẢNH & KHÁM PHÁ", { size: 10, weight: 800, font: "Montserrat", ls: 0.9, color: N.hint });
    const immAct = activeKey === "immersion";
    if (immAct) {
      this.neuInset(16, 414, 212, 42, { name: "NavActive/TruyenVideo", r: 14 });
      this.rect(18, 424, 4, 22, { fill: N.primary, r: 2 });
    }
    this.text(30, 425, "🎬", { w: 22, size: 14, align: "center" });
    this.text(58, 426, "Truyện & Video", {
      w: 158,
      size: 13.5,
      weight: immAct ? 700 : 600,
      color: immAct ? N.primary : N.ink2,
    });

    // Quick Create Card embedded in Sidebar
    this.neuCard(18, 488, 208, 128, { name: "SidebarStreakCard", r: 18 });
    this.text(34, 504, "🔥 Chuỗi 14 ngày", { w: 176, size: 13, weight: 800, font: "Montserrat", color: N.ink });
    this.text(34, 526, "Còn 6 thẻ đạt mục tiêu ngày", { w: 176, size: 11.5, color: N.muted });
    this.progressBar(34, 566, 176, 8, 76, N.amber, "#fbbf24");
    this.text(34, 584, "76% hoàn thành", { w: 176, size: 11, weight: 700, color: N.amberDark });

    // Footer Utility Rail (Pinned cleanly at bottom)
    this.rect(24, this.h - 154, 196, 1, { fill: N.shadowDark, opacity: 0.6, r: 0 });
    const utilNav = [
      ["wallet", "💳", "Hồ sơ & Ví SePay", this.h - 138],
      ["admin", "🛡️", "Quản trị hệ thống", this.h - 88],
    ];
    for (const [key, ico, label, y] of utilNav) {
      const act = key === activeKey;
      if (act) {
        this.neuInset(16, y, 212, 40, { name: `NavActive/${label}`, r: 14 });
        this.rect(18, y + 9, 4, 22, { fill: N.primary, r: 2 });
      }
      this.text(30, y + 10, ico, { w: 22, size: 14, align: "center" });
      this.text(58, y + 11, label, {
        w: 158,
        size: 13,
        weight: act ? 700 : 600,
        color: act ? N.primary : N.muted,
      });
    }

    // Top Command Bar (clean, floating over canvas — no harsh border line!)
    this.neuInput(280, 18, 490, 44, searchPlaceholder, { icon: "🔍", r: 22 });
    this.rect(714, 27, 44, 26, { name: "ShortcutKeycap", fill: N.bg, r: 8, shadows: SHADOW.pill() });
    this.text(714, 33, "⌘K", { w: 44, size: 11, weight: 800, font: "Montserrat", color: N.muted, align: "center" });
    this.neuButton(1152, 18, 134, 44, "+ Tạo mới", "primary", { size: 13 });
    // Notification orb
    this.circle(1306, 18, 44, { name: "BellOrb", fill: N.bg, shadows: SHADOW.pill() });
    this.text(1306, 30, "🔔", { w: 44, size: 15, align: "center" });
    this.circle(1337, 25, 9, { name: "NotifDot", fill: N.rose });
    // User Avatar orb
    this.circle(1366, 18, 44, { name: "UserAvatarOrb", fill: N.bg, shadows: SHADOW.pill() });
    this.circle(1371, 23, 34, { name: "UserAvatarFill", gradient: linGrad(N.primary, N.violet) });
    this.text(1371, 32, "NH", { w: 34, size: 12, weight: 800, font: "Montserrat", color: N.white, align: "center" });
  }

  /** Distraction-Free Focus Header (for Study 3D, Protected Exam, Creator) */
  focusTopbar(backLabel, title, rightBadge = "") {
    this.rect(0, 0, this.w, 72, {
      name: "FocusTopbar",
      fill: N.bg,
      shadows: [sh("drop-shadow", N.shadowDark, 0, 4, 12, 0, 0.7)],
    });
    this.neuButton(28, 16, 132, 40, backLabel, "soft", { size: 12.5 });
    this.text(184, 24, title, { w: 720, size: 18, weight: 800, font: "Montserrat", color: N.ink });
    if (rightBadge) {
      this.badge(this.w - 300, 22, rightBadge, N.primarySoft, N.primary, 136, 28);
    }
  }
}
