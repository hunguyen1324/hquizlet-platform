// tools/penpot/seed-v2-redesign.mjs
// Pushes "HQuizlet v2 · Soft UI (CodePen Redesign)" into local Penpot (http://localhost:9010):
// - 24 Soft UI Color Library tokens (exact YzyaRPN palette + WCAG high-contrast inks + semantic accents)
// - 10 Montserrat + Inter Typography styles
// - 6 Pages · 20 High-Craft Native Penpot Artboards with real dual shadows, circles, clip-frames & gradients

import crypto from "node:crypto";
import { BASE, EMAIL, PASSWORD, N, tmap, tk, tu, rpcJson, updateFile, PageBuilder } from "./neu-builder.mjs";
import { buildFoundationsPage, buildAuthPage } from "./screens-auth-foundations.mjs";
import { buildDailyHubPage, buildLibraryPage, buildFocusModesPage, buildClassesWalletAdminPage } from "./screens-core-app.mjs";

const FILE_NAME = "HQuizlet v2 · Soft UI (CodePen Redesign)";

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

// Keep previous v1 files intact for comparison; replace only previous runs of FILE_NAME
const existingFiles = (await rpcJson("get-project-files", { "project-id": proj.id }, cookie)).data || [];
for (const ef of existingFiles) {
  if (ef.name === FILE_NAME) {
    await rpcJson("delete-file", { id: ef.id }, cookie);
  }
}

const file = (
  await rpcJson(
    "create-file",
    {
      "project-id": proj.id,
      name: FILE_NAME,
      "is-shared": true,
    },
    cookie
  )
).data;

const fileDetail = (await rpcJson("get-file", { id: file.id }, cookie)).data;
let revn = fileDetail.revn;
const vern = fileDetail.vern ?? 0;

// Put Auth FIRST so when the user opens the file, they immediately see the redesigned YzyaRPN Auth screens!
const pageIds = {
  auth: fileDetail.data.pages[0],
  foundations: crypto.randomUUID(),
  dailyHub: crypto.randomUUID(),
  library: crypto.randomUUID(),
  focusModes: crypto.randomUUID(),
  classesAdmin: crypto.randomUUID(),
};

const initChanges = [
  tmap({ type: tk("mod-page"), id: tu(pageIds.auth), name: "🔐 01 · Auth (CodePen YzyaRPN)" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.foundations), name: "🎨 00 · Soft UI System & IA v2.0" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.dailyHub), name: "🏠 02 · Trang chủ & Ôn tập SRS" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.library), name: "📚 03 · Thư viện, Thư mục & Tạo mới" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.focusModes), name: "🎓 04 · Flashcard 3D, Thi & Live Quiz" }),
  tmap({ type: tk("add-page"), id: tu(pageIds.classesAdmin), name: "🏫 05 · Lớp học, Ngữ cảnh, Ví & Admin" }),
];

// Soft UI Color Library (24 tokens)
const palette = [
  ["SoftUI", "Canvas Surface", N.bg],
  ["SoftUI", "Elevated Light", N.card],
  ["SoftUI", "Pure White", N.white],
  ["SoftUI", "Shadow Dark", N.shadowDark],
  ["SoftUI", "Shadow Deep", N.shadowDeep],
  ["SoftUI", "Highlight Light", N.shadowLight],
  ["Brand", "Royal Blue (YzyaRPN)", N.primary],
  ["Brand", "Royal Blue Deep", N.primaryDeep],
  ["Brand", "Royal Blue Glow", N.primaryGlow],
  ["Brand", "Royal Blue Soft Tint", N.primarySoft],
  ["Brand", "Indigo Accent", N.indigo],
  ["Ink", "Heading Primary", N.ink],
  ["Ink", "Body Strong", N.ink2],
  ["Ink", "Body Muted", N.muted],
  ["Ink", "Placeholder Hint", N.hint],
  ["Semantic", "Emerald Study", N.emerald],
  ["Semantic", "Emerald Tint", N.emeraldBg],
  ["Semantic", "Violet Quiz", N.violet],
  ["Semantic", "Violet Tint", N.violetBg],
  ["Semantic", "Amber Streak", N.amber],
  ["Semantic", "Amber Tint", N.amberBg],
  ["Semantic", "Danger Rose", N.rose],
  ["DarkArena", "Arena Canvas", N.darkBg],
  ["DarkArena", "Arena Card", N.darkCard],
];

for (const [path, name, color] of palette) {
  initChanges.push(
    tmap({
      type: tk("add-color"),
      color: tmap({ id: tu(crypto.randomUUID()), name, path, color, opacity: 1 }),
    })
  );
}

// Typography Library (Montserrat Headings + Inter UI Body)
const typos = [
  ["Display / Auth Hero", "Montserrat", "gfont-montserrat", "34", "800", "1.2"],
  ["Heading / Page Title", "Montserrat", "gfont-montserrat", "26", "800", "1.25"],
  ["Heading / Section", "Montserrat", "gfont-montserrat", "20", "800", "1.3"],
  ["Heading / Card Title", "Montserrat", "gfont-montserrat", "16", "800", "1.35"],
  ["Button / Pill CTA", "Montserrat", "gfont-montserrat", "14", "700", "1.3"],
  ["Eyebrow / Uppercase", "Montserrat", "gfont-montserrat", "11", "800", "1.3"],
  ["Body / Default", "Inter", "gfont-inter", "14", "500", "1.55"],
  ["Body / Bold", "Inter", "gfont-inter", "14", "700", "1.45"],
  ["Caption / Meta", "Inter", "gfont-inter", "12.5", "600", "1.4"],
  ["Badge / Micro", "Inter", "gfont-inter", "11", "700", "1.3"],
];

for (const [name, fontFamily, fontId, fontSize, fontWeight, lineHeight] of typos) {
  initChanges.push(
    tmap({
      type: tk("add-typography"),
      typography: tmap({
        id: tu(crypto.randomUUID()),
        name,
        "font-id": fontId,
        "font-family": fontFamily,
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

// Build & push each page cleanly
const pageTasks = [
  ["Auth (YzyaRPN)", pageIds.auth, buildAuthPage],
  ["Foundations & IA", pageIds.foundations, buildFoundationsPage],
  ["Home & Smart Review", pageIds.dailyHub, buildDailyHubPage],
  ["Library, Folders & Creator", pageIds.library, buildLibraryPage],
  ["Focus Modes (3D / Exam / Live)", pageIds.focusModes, buildFocusModesPage],
  ["Classes, Immersion, Wallet & Admin", pageIds.classesAdmin, buildClassesWalletAdminPage],
];

let totalShapes = 0;
for (const [label, pid, fn] of pageTasks) {
  const pb = new PageBuilder(pid);
  fn(pb);
  revn = await updateFile(cookie, file.id, revn, vern, pb.changes);
  totalShapes += pb.changes.length;
  console.log(`✓ Pushed page "${label}" (${pb.changes.length} shapes, revn=${revn})`);
}

const directUrl = `${BASE}/#/workspace?team-id=${teamId}&file-id=${file.id}&page-id=${pageIds.auth}`;
console.log("\n=== PENPOT v2 SOFT UI REDESIGN READY ===");
console.log("File Name :", FILE_NAME);
console.log("File ID   :", file.id);
console.log("Total Shapes:", totalShapes);
console.log("Auth Page URL:", directUrl);
console.log("Foundations URL:", `${BASE}/#/workspace?team-id=${teamId}&file-id=${file.id}&page-id=${pageIds.foundations}`);
