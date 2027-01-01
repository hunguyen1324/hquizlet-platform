// tools/penpot/screens-core-app.mjs
// 14 Reorganized, High-Craft Soft UI / CodePen-Inspired App Screens for HQuizlet v2

import { N, SHADOW, linGrad, sh } from "./neu-builder.mjs";

// ── PAGE 2: HOME & SMART REVIEW (DAILY LEARNING HUB) ──────────────────────
export function buildDailyHubPage(pb) {
  // ── 02: HOME (Action-First — Zero Redundant Library Dump!) ─────────────
  const h = pb.board("02 · Trang chủ (Action-First Soft UI)", 80, 80, 1440, 960, N.bg);
  h.softShell("home");

  // Greeting
  h.text(280, 86, "Chào buổi tối, Minh Hùng 👋", { size: 24, weight: 800, font: "Montserrat", color: N.ink });
  h.text(280, 118, "Hôm nay bạn có 24 thẻ đến hạn ôn tập và 1 bộ Kanji đang học dở.", {
    w: 720,
    size: 13.5,
    color: N.muted,
  });

  // Hero "Continue Studying" Card (Left 720px) + Compact Weekly Activity Card (Right 380px)
  const hero = h.clipFrame(280, 156, 720, 212, {
    name: "HeroContinueCard",
    fill: N.bg,
    r: 24,
    shadows: SHADOW.mainCard(),
  });
  hero.circle(550, -70, 220, { fill: N.bg, shadows: SHADOW.insetDeep(), opacity: 0.7 });
  hero.badge(28, 24, "ĐANG HỌC DỞ · THƯ MỤC N3", N.primarySoft, N.primary, 198, 26);
  hero.text(28, 62, "KANJI N3 — 600 chữ Hán cốt lõi", {
    w: 440,
    size: 22,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
  });
  hero.text(28, 98, "Bạn đã thuộc 408 / 600 thẻ · Còn 20 thẻ trong phiên hiện tại", {
    w: 440,
    size: 13,
    color: N.muted,
  });
  hero.neuButton(28, 140, 198, 46, "Học tiếp ngay →", "primary", { size: 13 });
  hero.neuButton(242, 140, 150, 46, "Làm Quiz nhanh", "soft", { size: 12.5 });
  hero.progressRing(536, 36, 140, "68%", "408 / 600", N.primary);

  // Right Card: 7-Day Study Activity Bar Chart (CodePen Soft UI Chart!)
  h.neuCard(1024, 156, 386, 212, { name: "WeeklyActivityCard", r: 24 });
  h.text(1048, 178, "Nhịp học 7 ngày qua", { size: 15, weight: 800, font: "Montserrat", color: N.ink });
  h.badge(1284, 176, "+18% tuần này", N.emeraldBg, N.emeraldDark, 104, 24);
  const days = [
    ["T2", 42],
    ["T3", 68],
    ["T4", 54],
    ["T5", 88],
    ["T6", 74],
    ["T7", 96],
    ["CN", 60],
  ];
  days.forEach(([d, pct], idx) => {
    const bx = 1054 + idx * 48;
    const trackH = 102;
    const fillH = Math.round((trackH * pct) / 100);
    h.neuInset(bx, 222, 22, trackH, { r: 11 });
    h.rect(bx + 2, 222 + (trackH - fillH) + 2, 18, Math.max(18, fillH - 4), {
      gradient: idx === 5 ? linGrad(N.primary, N.violet, 0, 0, 0, 1) : linGrad(N.primaryGlow, N.primary, 0, 0, 0, 1),
      r: 9,
    });
    h.text(bx - 4, 334, d, { w: 30, size: 11, weight: 700, color: idx === 5 ? N.primary : N.muted, align: "center" });
  });

  // 3 Compact Soft KPI Tiles
  const kpis = [
    ["🔥", "14 ngày", "Chuỗi học liên tục", "Kỷ lục: 21 ngày", N.amberBg, N.amberDark],
    ["⏰", "24 thẻ", "Cần ôn tập hôm nay", "8 quá hạn · 16 mới đến hạn", N.roseBg, N.rose],
    ["✨", "1.240 thẻ", "Tổng thẻ đã ghi nhớ", "+86 thẻ trong 7 ngày qua", N.emeraldBg, N.emeraldDark],
  ];
  kpis.forEach(([ico, val, lbl, sub, bg, fg], i) => {
    const kx = 280 + i * 384;
    h.neuCard(kx, 392, 362, 108, { r: 20 });
    h.circle(kx + 20, 418, 56, { fill: bg });
    h.text(kx + 20, 434, ico, { w: 56, size: 22, align: "center" });
    h.text(kx + 92, 410, val, { w: 240, size: 22, weight: 800, font: "Montserrat", color: N.ink });
    h.text(kx + 92, 440, lbl, { w: 240, size: 13, weight: 700, color: N.ink2 });
    h.text(kx + 92, 462, sub, { w: 240, size: 11.5, color: fg });
  });

  // Recent 3 Study Sets (Clean horizontal row — NOT a full duplicate library!)
  h.text(280, 526, "Vừa học gần đây", { size: 18, weight: 800, font: "Montserrat", color: N.ink });
  h.text(1210, 530, "Xem toàn bộ Thư viện →", { w: 200, size: 12.5, weight: 700, color: N.primary, align: "right" });
  const recents = [
    {
      type: "Flashcard",
      title: "Từ vựng Mimikara Oboeru N3",
      subtitle: "Chương 4 · Đời sống & công việc hằng ngày",
      count: "180 thẻ",
      pct: 84,
      tagBg: N.primarySoft,
      tagColor: N.primary,
      owner: "NH",
    },
    {
      type: "Quiz · JLPT",
      title: "Test JLPT N3 · 12/2025",
      subtitle: "Từ vựng, ngữ pháp & đọc hiểu chuẩn đề thật",
      count: "45 câu",
      pct: 62,
      tagBg: N.violetBg,
      tagColor: N.violet,
      owner: "GV",
    },
    {
      type: "Ngữ pháp",
      title: "60 mẫu ngữ pháp Shinkanzen N3",
      subtitle: "Phân biệt cặp cấu trúc dễ nhầm kèm ví dụ",
      count: "60 mẫu",
      pct: 48,
      tagBg: N.emeraldBg,
      tagColor: N.emeraldDark,
      owner: "TH",
    },
  ];
  recents.forEach((item, i) => {
    h.studyCard(280 + i * 384, 562, 362, 206, item);
  });

  // Smart Review & Quick Class Banner at bottom
  h.neuCard(280, 792, 1130, 124, { r: 22 });
  h.circle(306, 822, 64, { fill: N.primarySoft });
  h.text(306, 840, "🧠", { w: 64, size: 26, align: "center" });
  h.text(390, 816, "Phiên Ôn tập thông minh hôm nay đã sẵn sàng (24 thẻ)", {
    w: 640,
    size: 16.5,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
  });
  h.text(390, 846, "Thuật toán Spaced Repetition chọn lọc đúng những thẻ bạn sắp quên và hay sai nhất để tối ưu thời gian chỉ trong 10 phút.", {
    w: 680,
    size: 13,
    color: N.muted,
  });
  h.neuButton(1156, 830, 226, 48, "Bắt đầu ôn ngay →", "primary", { size: 13.5 });

  // ── 03: SMART REVIEW CENTER (SRS QUEUE) ────────────────────────────────
  const r = pb.board("03 · Ôn tập thông minh (Smart SRS Queue)", 1620, 80, 1440, 960, N.bg);
  r.softShell("review");
  r.badge(280, 84, "SPACED REPETITION · SRS", N.primarySoft, N.primary, 174, 24);
  r.text(280, 116, "Trung tâm Ôn tập thông minh", { size: 26, weight: 800, font: "Montserrat", color: N.ink });

  // Top Summary Hero Card with Daily Goal Ring + Start Session CTA
  r.neuCard(280, 166, 1130, 214, { r: 24, shadows: SHADOW.mainCard() });
  r.progressRing(318, 198, 150, "18/30", "Thẻ hôm nay", N.primary);
  r.text(500, 204, "Phiên ôn tập đề xuất · 12 phút", { size: 21, weight: 800, font: "Montserrat", color: N.ink });
  r.text(500, 238, "Gồm 8 thẻ quá hạn ưu tiên cao, 16 thẻ đến hạn hôm nay và 6 thẻ bạn trả lời sai ở bài thi thử gần nhất.", {
    w: 580,
    size: 13.5,
    color: N.muted,
  });
  r.neuButton(500, 300, 250, 48, "Bắt đầu ôn 24 thẻ →", "primary", { size: 13.5 });
  r.neuButton(768, 300, 220, 48, "Tạo bộ thẻ từ câu hay sai", "soft", { size: 12.5, color: N.primary });

  // 3 Priority Queue Buckets
  const buckets = [
    ["QUÁ HẠN", "8 thẻ", "Cần ôn ngay để không quên", N.roseBg, N.rose, 92],
    ["ĐẾN HẠN HÔM NAY", "16 thẻ", "Chu kỳ ghi nhớ 3–7 ngày", N.amberBg, N.amberDark, 64],
    ["HAY SAI NHẤT", "6 thẻ", "Sai ≥ 2 lần trong Quiz tuần qua", N.violetBg, N.violet, 45],
  ];
  buckets.forEach(([tag, count, desc, bg, fg, pct], i) => {
    const bx = 280 + i * 384;
    r.neuCard(bx, 406, 362, 162, { r: 22 });
    r.badge(bx + 22, 426, tag, bg, fg, 144, 24);
    r.text(bx + 22, 462, count, { w: 180, size: 26, weight: 800, font: "Montserrat", color: N.ink });
    r.text(bx + 22, 498, desc, { w: 318, size: 12.5, color: N.muted });
    r.progressBar(bx + 22, 534, 318, 8, pct, fg, fg);
  });

  // Mastery Heatmap + Weak Cards List
  r.neuCard(280, 594, 544, 322, { r: 24 });
  r.text(306, 618, "Bản đồ ghi nhớ 8 tuần (Mastery Heatmap)", { size: 15.5, weight: 800, font: "Montserrat", color: N.ink });
  r.text(306, 644, "Mỗi ô biểu thị mức độ hoàn thành mục tiêu SRS hằng ngày", { w: 480, size: 12, color: N.muted });
  const heatCols = [N.bg, "#d4e0fb", "#9cb4f5", N.primary, N.primaryDeep];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 14; col++) {
      const lvl = (row * 5 + col * 3 + 2) % 5;
      const hx = 308 + col * 35;
      const hy = 682 + row * 35;
      if (lvl === 0) {
        r.neuInset(hx, hy, 26, 26, { r: 7 });
      } else {
        r.rect(hx, hy, 26, 26, { fill: heatCols[lvl], r: 7 });
      }
    }
  }
  r.text(308, 872, "Ít hơn", { size: 11, color: N.muted });
  heatCols.forEach((c, idx) => {
    r.rect(358 + idx * 24, 870, 16, 16, { fill: c, r: 4, stroke: idx === 0 ? N.shadowDark : "" });
  });
  r.text(486, 872, "Nhiều hơn", { size: 11, color: N.muted });

  // Right: Weak Cards to Drill Now
  r.neuCard(850, 594, 560, 322, { r: 24 });
  r.text(876, 618, "Thẻ cần chú ý nhất", { size: 15.5, weight: 800, font: "Montserrat", color: N.ink });
  const weakCards = [
    ["挑戦 (ちょうせん)", "Thử thách, thách thức", "Sai 3 lần", N.roseBg, N.rose],
    ["〜わけにはいかない", "Không thể (vì lý do đạo lý/xã hội)", "Sai 2 lần", N.roseBg, N.rose],
    ["解決 (かいけつ)", "Giải quyết vấn đề", "Quá hạn 2 ngày", N.amberBg, N.amberDark],
    ["影響 (えいきょう)", "Ảnh hưởng, tác động", "Đến hạn hôm nay", N.primarySoft, N.primary],
  ];
  weakCards.forEach(([term, def, st, bg, fg], idx) => {
    const wy = 660 + idx * 60;
    r.neuInset(876, wy, 508, 48, { r: 14 });
    r.text(894, wy + 13, term, { w: 185, size: 13.5, weight: 700, color: N.ink });
    r.text(1082, wy + 14, def, { w: 185, size: 12, color: N.muted });
    r.badge(1270, wy + 12, st, bg, fg, 102, 24);
  });
}

// ── PAGE 3: LIBRARY, FOLDERS & CREATOR (ZERO DUPLICATION!) ────────────────
export function buildLibraryPage(pb) {
  // ── 04: LIBRARY — ALL SETS ─────────────────────────────────────────────
  const l = pb.board("04 · Thư viện (Tất cả học phần)", 80, 80, 1440, 960, N.bg);
  l.softShell("library", { searchPlaceholder: "Tìm nhanh trong Thư viện của bạn..." });

  l.text(280, 86, "Thư viện học liệu", { size: 26, weight: 800, font: "Montserrat", color: N.ink });
  l.text(280, 120, "Quản lý gọn gàng tất cả Học phần và Thư mục của bạn tại một nơi duy nhất.", {
    w: 620,
    size: 13.5,
    color: N.muted,
  });

  // Top-level View Switcher: Học phần | Thư mục | Yêu thích
  l.segmented(1038, 92, ["Học phần (18)", "Thư mục (4)", "Yêu thích"], 0, 122, 44);

  // Clean Filter Bar (Inset bar + Type Pills + Sort)
  l.neuCard(280, 162, 1130, 68, { r: 20 });
  l.segmented(298, 175, ["Tất cả", "Flashcard", "Quiz", "Ngữ pháp"], 0, 104, 42);
  l.neuInput(744, 175, 420, 42, "Lọc theo tiêu đề, chủ đề N3, TOEIC...", { icon: "🔎", r: 21 });
  l.neuButton(1184, 175, 206, 42, "Sắp xếp: Mới nhất ▾", "soft", { size: 12.5 });

  // 3x2 Airy Soft UI Study Set Grid (6 clean cards, NO 4 cluttered buttons per card!)
  const libSets = [
    { type: "Flashcard", title: "KANJI N3 (3.188 thẻ)", subtitle: "Toàn bộ chữ Hán JLPT N3 kèm âm Hán Việt", count: "3.188 thẻ", pct: 68, tagBg: N.primarySoft, tagColor: N.primary },
    { type: "Quiz · JLPT", title: "Test JLPT N3 · 12/2025", subtitle: "Vocabulary + Grammar + Reading full test", count: "45 câu", pct: 85, tagBg: N.violetBg, tagColor: N.violet },
    { type: "Quiz · JLPT", title: "Test JLPT N3 · 12/2023", subtitle: "Đề thi chính thức kèm giải thích chi tiết", count: "42 câu", pct: 74, tagBg: N.violetBg, tagColor: N.violet },
    { type: "Ngữ pháp", title: "Shinkanzen Master N3", subtitle: "Tổng hợp mẫu câu chuyển tiếp & điều kiện", count: "88 mẫu", pct: 52, tagBg: N.emeraldBg, tagColor: N.emeraldDark },
    { type: "Flashcard", title: "[Temp] N3 · Từ đã tra", subtitle: "Bộ từ vựng tự động lưu khi làm đề & đọc Manga", count: "34 thẻ", pct: 30, tagBg: N.amberBg, tagColor: N.amberDark },
    { type: "Quiz · JLPT", title: "Test JLPT N3 · 07/2017", subtitle: "Bộ đề luyện phản xạ đọc hiểu tốc độ cao", count: "40 câu", pct: 90, tagBg: N.violetBg, tagColor: N.violet },
  ];
  libSets.forEach((s, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    l.studyCard(280 + col * 384, 258 + row * 230, 362, 206, s);
  });

  // Bottom clean pagination pill
  l.neuInset(690, 742, 310, 46, { r: 23 });
  l.text(712, 756, "← Trước", { size: 12.5, weight: 700, color: N.muted });
  l.circle(810, 749, 32, { fill: N.primary });
  l.text(810, 757, "1", { w: 32, size: 13, weight: 800, color: N.white, align: "center" });
  l.text(856, 757, "2   3", { size: 13, weight: 700, color: N.ink2 });
  l.text(922, 756, "Sau →", { size: 12.5, weight: 700, color: N.primary });

  // ── 05: LIBRARY — FOLDERS TAB ──────────────────────────────────────────
  const f = pb.board("05 · Thư viện — Tab Thư mục (Folders)", 1620, 80, 1440, 960, N.bg);
  f.softShell("library");
  f.text(280, 86, "Thư viện học liệu", { size: 26, weight: 800, font: "Montserrat", color: N.ink });
  f.text(280, 120, "Gom nhóm học phần theo kỳ thi, giáo trình hoặc môn học để luyện tập tập trung.", {
    w: 620,
    size: 13.5,
    color: N.muted,
  });
  f.segmented(1038, 92, ["Học phần (18)", "Thư mục (4)", "Yêu thích"], 1, 122, 44);
  f.neuButton(280, 166, 174, 44, "+ Tạo thư mục mới", "primary", { size: 13 });

  const folders = [
    ["🇯🇵", "N3", "Tiếng Nhật JLPT N3 · Từ vựng, Kanji & Đề thi 2011–2025", "9 học phần", 72, N.primarySoft, N.primary],
    ["📘", "Ngữ pháp Minna & Shinkanzen", "Tổng hợp toàn bộ mẫu ngữ pháp N4 → N3", "4 học phần", 58, N.emeraldBg, N.emeraldDark],
    ["🎧", "Luyện nghe & Đọc hiểu N3", "Bài tập nghe kèm phụ đề và câu hỏi trắc nghiệm", "3 học phần", 41, N.violetBg, N.violet],
    ["⚡", "TOEIC 750+ Cấp tốc", "Từ vựng Part 5–7 và bộ đề luyện thi hàng tuần", "5 học phần", 84, N.amberBg, N.amberDark],
  ];
  folders.forEach(([ico, name, desc, count, pct, bg, fg], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const fx = 280 + col * 578;
    const fy = 238 + row * 238;
    f.neuCard(fx, fy, 552, 212, { name: `FolderCard/${name}`, r: 24 });
    f.circle(fx + 26, fy + 26, 56, { fill: bg, shadows: SHADOW.pill() });
    f.text(fx + 26, fy + 40, ico, { w: 56, size: 22, align: "center" });
    f.badge(fx + 420, fy + 30, count, bg, fg, 106, 26);
    f.text(fx + 98, fy + 28, name, { w: 300, size: 19, weight: 800, font: "Montserrat", color: N.ink });
    f.text(fx + 98, fy + 58, desc, { w: 420, size: 13, color: N.muted });
    f.progressBar(fx + 26, fy + 142, 500, 10, pct, fg, fg);
    f.text(fx + 26, fy + 166, `Tiến độ trung bình: ${pct}%`, { w: 280, size: 12, weight: 700, color: N.muted });
    f.text(fx + 410, fy + 166, "Mở thư mục →", { w: 116, size: 12.5, weight: 700, color: N.primary, align: "right" });
  });

  // ── 06: FOLDER DETAIL (N3 — FOCUS MODE · NO DUPLICATE SETS BELOW!) ────
  const fd = pb.board("06 · Chi tiết Thư mục N3 (Focus Mode — Không lặp thẻ)", 3160, 80, 1440, 960, N.bg);
  fd.softShell("library");

  // Clean Breadcrumb
  fd.text(280, 84, "Thư viện   /   Thư mục   /   N3", { size: 12.5, weight: 700, color: N.primary });

  // Unified Compact Folder Header Card
  fd.neuCard(280, 114, 1130, 126, { r: 24, shadows: SHADOW.mainCard() });
  fd.circle(306, 142, 68, { fill: N.primarySoft, shadows: SHADOW.pill() });
  fd.text(306, 160, "📁", { w: 68, size: 28, align: "center" });
  fd.text(394, 138, "Thư mục N3", { size: 24, weight: 800, font: "Montserrat", color: N.ink });
  fd.badge(568, 142, "9 học phần · 72% hoàn thành", N.emeraldBg, N.emeraldDark, 210, 26);
  fd.text(394, 174, "Tiếng Nhật JLPT N3 — Tập trung toàn bộ bộ thẻ và đề thi nằm trong thư mục này (đã bỏ danh sách học phần thừa bên dưới).", {
    w: 580,
    size: 13,
    color: N.muted,
  });
  fd.neuButton(1008, 152, 162, 44, "+ Thêm học phần", "primary", { size: 12.5 });
  fd.neuButton(1184, 152, 110, 44, "Liên kết", "soft", { size: 12.5 });
  fd.neuButton(1308, 152, 76, 44, "Sửa", "soft", { size: 12.5 });

  // Filter inside N3 ONLY
  fd.segmented(280, 266, ["Tất cả (9)", "Flashcard (2)", "Quiz (7)"], 0, 126, 42);
  fd.neuInput(700, 266, 360, 42, "Tìm trong thư mục N3...", { icon: "🔍", r: 21 });
  fd.badge(1148, 274, "✓ Chế độ tập trung · Chỉ hiện bộ thuộc N3", N.emeraldBg, N.emeraldDark, 262, 26);

  // Clean 3x2 grid of N3 sets ONLY (No duplicate "Học phần" section below!)
  const n3Sets = [
    { type: "Flashcard", title: "KANJI N3", subtitle: "3.188 thẻ · Đang học dở chương 12", count: "3.188 thẻ", pct: 68, tagBg: N.primarySoft, tagColor: N.primary },
    { type: "Flashcard", title: "[Temp] N3", subtitle: "Bộ từ vựng tự tạo khi phân tích câu hỏi", count: "34 thẻ", pct: 35, tagBg: N.amberBg, tagColor: N.amberDark },
    { type: "Quiz · JLPT", title: "Test JLPT N3 · 12/2025", subtitle: "Vocabulary + Grammar + Read", count: "45 câu", pct: 86, tagBg: N.violetBg, tagColor: N.violet },
    { type: "Quiz · JLPT", title: "Test JLPT N3 · 12/2023", subtitle: "Vocabulary + Grammar + Read", count: "42 câu", pct: 74, tagBg: N.violetBg, tagColor: N.violet },
    { type: "Quiz · JLPT", title: "Test JLPT N3 · 07/2017", subtitle: "Vocabulary + Grammar + Read", count: "40 câu", pct: 90, tagBg: N.violetBg, tagColor: N.violet },
    { type: "Quiz · JLPT", title: "Test JLPT N3 · 07/2016", subtitle: "Vocabulary + Grammar + Read", count: "40 câu", pct: 62, tagBg: N.violetBg, tagColor: N.violet },
  ];
  n3Sets.forEach((s, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    fd.studyCard(280 + col * 384, 336 + row * 230, 362, 206, s);
  });

  // Footer note affirming zero duplication
  fd.neuInset(280, 812, 1130, 88, { r: 18 });
  fd.text(308, 832, "✨ Gọn gàng hơn trước: Khi bạn xem chi tiết Thư mục N3, màn hình chỉ tập trung vào học liệu của N3.", {
    w: 980,
    size: 13.5,
    weight: 700,
    color: N.ink2,
  });
  fd.text(308, 858, "Muốn thêm học phần bên ngoài vào N3? Chỉ cần bấm nút '+ Thêm học phần' hoặc 'Liên kết' ngay thanh trên.", {
    w: 980,
    size: 12.5,
    color: N.muted,
  });

  // ── 07: CREATOR & EXCEL IMPORT STUDIO ──────────────────────────────────
  const cr = pb.board("07 · Tạo Học phần & Import Excel (Creator Studio)", 4700, 80, 1440, 960, N.bg);
  cr.focusTopbar("← Thư viện", "Tạo học phần mới", "Đã lưu nháp 2s trước");
  cr.neuButton(1274, 16, 138, 40, "Xuất bản →", "primary", { size: 13 });

  // 3 Tactile Mode Selector Cards
  const modes = [
    ["🃏", "Bộ Flashcard", "Thuật ngữ, định nghĩa, ví dụ & âm thanh", true],
    ["📝", "Đề thi Quiz / JLPT", "Câu hỏi trắc nghiệm, audio & giải thích", false],
    ["📊", "Import Excel / CSV", "Tải file mẫu .xlsx và tạo hàng trăm thẻ 1 lần", false],
  ];
  modes.forEach(([ico, t, d, act], i) => {
    const mx = 48 + i * 456;
    if (act) {
      cr.neuCard(mx, 98, 432, 92, { r: 20, stroke: N.primary, sw: 2 });
    } else {
      cr.neuInset(mx, 98, 432, 92, { r: 20 });
    }
    cr.circle(mx + 20, 118, 52, { fill: act ? N.primarySoft : N.bg, shadows: SHADOW.pill() });
    cr.text(mx + 20, 132, ico, { w: 52, size: 20, align: "center" });
    cr.text(mx + 88, 118, t, { w: 320, size: 15, weight: 800, font: "Montserrat", color: act ? N.primary : N.ink });
    cr.text(mx + 88, 144, d, { w: 320, size: 12, color: N.muted });
  });

  // Left: Metadata + Card Editor (800px)
  cr.neuCard(48, 218, 820, 696, { r: 24 });
  cr.text(76, 242, "Thông tin học phần", { size: 16, weight: 800, font: "Montserrat", color: N.ink });
  cr.neuInput(76, 276, 480, 46, "Tiêu đề học phần", { value: "Từ vựng JLPT N3 — Bài 14 (Công sở)", r: 16 });
  cr.neuInput(574, 276, 266, 46, "Thư mục", { value: "📁 Thư mục: N3 ▾", r: 16 });
  cr.neuInput(76, 336, 764, 44, "Mô tả ngắn gọn về bộ thẻ...", { value: "Tổng hợp 40 từ vựng giao tiếp trong môi trường công ty Nhật Bản", r: 16 });

  cr.text(76, 404, "Danh sách thẻ (3 / 40)", { size: 15, weight: 800, font: "Montserrat", color: N.ink });
  cr.neuButton(694, 396, 146, 36, "+ Thêm thẻ mới", "ghost", { size: 12 });

  const editCards = [
    ["1", "挑戦 (ちょうせん)", "Thử thách, dấn thân vào mục tiêu mới"],
    ["2", "締切 (しめきり)", "Hạn chót nộp bài / deadline"],
    ["3", "確認 (かくにん)", "Xác nhận, kiểm tra lại thông tin"],
  ];
  editCards.forEach(([num, term, def], idx) => {
    const cy = 448 + idx * 144;
    cr.neuCard(76, cy, 764, 126, { r: 18 });
    cr.circle(94, cy + 16, 28, { fill: N.primarySoft });
    cr.text(94, cy + 23, num, { w: 28, size: 12, weight: 800, color: N.primary, align: "center" });
    cr.text(134, cy + 21, "THẺ GHI NHỚ", { size: 10.5, weight: 800, color: N.hint });
    cr.text(756, cy + 21, "🔊  📷  🗑", { w: 70, size: 13, color: N.muted, align: "right" });
    cr.neuInput(94, cy + 56, 344, 48, "Thuật ngữ...", { value: term, r: 14 });
    cr.neuInput(458, cy + 56, 364, 48, "Định nghĩa...", { value: def, r: 14 });
  });

  // Right: Live 3D Preview + Drag-Drop Excel Quick Import (500px)
  cr.neuCard(896, 218, 496, 370, { r: 24 });
  cr.badge(922, 242, "XEM TRƯỚC TRỰC TIẾP", N.primarySoft, N.primary, 162, 24);
  cr.neuCard(930, 288, 428, 224, { r: 22, shadows: SHADOW.hero3D() });
  cr.text(930, 344, "挑戦", { w: 428, size: 46, weight: 800, font: "Montserrat", color: N.ink, align: "center" });
  cr.text(930, 408, "ちょうせん", { w: 428, size: 16, weight: 600, color: N.primary, align: "center" });
  cr.text(930, 444, "Thử thách, dấn thân vào mục tiêu mới", { w: 428, size: 13.5, color: N.muted, align: "center" });
  cr.text(930, 536, "Tự động đồng bộ phát âm tiếng Nhật (TTS) & lưu vào N3", {
    w: 428,
    size: 12,
    color: N.muted,
    align: "center",
  });

  // Drag-and-drop Excel Import zone
  cr.neuInset(896, 616, 496, 298, { r: 24 });
  cr.rect(918, 638, 452, 254, { r: 18, stroke: N.primary, strokeStyle: "dashed", sw: 2, strokeOpacity: 0.45 });
  cr.circle(1110, 668, 64, { fill: N.bg, shadows: SHADOW.pill() });
  cr.text(1110, 686, "📥", { w: 64, size: 26, align: "center" });
  cr.text(944, 748, "Kéo thả file Excel (.xlsx) hoặc CSV vào đây", {
    w: 400,
    size: 15,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
    align: "center",
  });
  cr.text(944, 776, "Hỗ trợ nhập nhanh tới 5.000 thẻ / câu hỏi chỉ trong 1 giây.", {
    w: 400,
    size: 12.5,
    color: N.muted,
    align: "center",
  });
  cr.neuButton(1038, 822, 212, 42, "Tải file mẫu Excel (.xlsx)", "soft", { size: 12.5, color: N.primary });
}

// ── PAGE 4: DISTRACTION-FREE FOCUS MODES (3D FLASHCARD, EXAM, LIVE ARENA) ─
export function buildFocusModesPage(pb) {
  // ── 08: STUDY DETAIL & 3D FLASHCARD STAGE (Sidebar Collapsed!) ─────────
  const s = pb.board("08 · Chi tiết Học phần & Flashcard 3D (Focus Mode)", 80, 80, 1440, 960, N.bg);
  s.focusTopbar("← Thư mục N3", "KANJI N3 — 600 chữ Hán cốt lõi", "68% đã thuộc");
  s.neuButton(1156, 16, 114, 40, "Chia sẻ", "soft", { size: 12.5 });
  s.neuButton(1284, 16, 128, 40, "Chỉnh sửa", "soft", { size: 12.5, color: N.primary });

  // 4 Clean Learning Mode Pills (centered)
  s.segmented(430, 96, ["🃏 Thẻ ghi nhớ", "✍️ Luyện viết", "📝 Kiểm tra", "🧩 Ghép thẻ"], 0, 142, 46);

  // Centerpiece Tactile 3D Flashcard Stage (CodePen 3D Depth Stack!)
  // Stacked card peeking beneath for authentic physical deck depth
  s.neuCard(348, 204, 744, 386, { name: "DeckShadowCard", fill: N.bg, r: 28, shadows: SHADOW.card() });
  // Main elevated hero flashcard
  s.neuCard(320, 174, 800, 396, { name: "Hero3DFlashcard", fill: N.bg, r: 30, shadows: SHADOW.hero3D() });
  s.badge(352, 204, "THẺ 14 / 600 · MẶT TRƯỚC", N.primarySoft, N.primary, 196, 26);
  // Audio + Star tactile orb buttons
  s.circle(1000, 198, 42, { fill: N.bg, shadows: SHADOW.pill() });
  s.text(1000, 210, "🔊", { w: 42, size: 16, align: "center" });
  s.circle(1054, 198, 42, { fill: N.bg, shadows: SHADOW.pill() });
  s.text(1054, 210, "⭐", { w: 42, size: 16, align: "center" });

  // Giant Crisp Kanji + Furigana
  s.text(320, 278, "挑戦", { w: 800, size: 88, weight: 800, font: "Montserrat", color: N.ink, align: "center" });
  s.text(320, 394, "ちょうせん  ·  CHALLENGE", {
    w: 800,
    size: 18,
    weight: 700,
    font: "Montserrat",
    color: N.primary,
    align: "center",
  });
  s.neuInset(540, 444, 360, 40, { r: 20 });
  s.text(540, 456, "Nhấn Space hoặc bấm vào thẻ để lật mặt sau ↻", {
    w: 360,
    size: 12,
    weight: 600,
    color: N.muted,
    align: "center",
  });

  // Progress bar + Tactile SRS Action Controls below card
  s.progressBar(320, 616, 800, 8, 24, N.primary, N.violet);
  s.neuButton(368, 646, 150, 48, "← Thẻ trước", "soft", { size: 13 });
  s.neuButton(538, 646, 174, 48, "✕ Chưa nhớ (1)", "danger", { size: 13 });
  s.neuButton(730, 646, 184, 48, "✓ Đã thuộc (2)", "primary", { size: 13 });
  s.neuButton(934, 646, 150, 48, "Thẻ sau →", "soft", { size: 13 });

  // Clean Collapsible Term Preview Below
  s.text(140, 728, "Thuật ngữ trong học phần này (600)", { size: 16.5, weight: 800, font: "Montserrat", color: N.ink });
  s.segmented(1042, 720, ["Tất cả", "Đang học", "Đã thuộc"], 0, 84, 36);
  const terms = [
    ["挑戦 (ちょうせん)", "Thử thách, thách thức", "新しい仕事に挑戦する。", "Đang học", N.amberBg, N.amberDark],
    ["解決 (かいけつ)", "Giải quyết vấn đề", "問題を早く解決したい。", "Đã thuộc", N.emeraldBg, N.emeraldDark],
  ];
  terms.forEach(([k, m, ex, st, bg, fg], idx) => {
    const ty = 774 + idx * 78;
    s.neuCard(140, ty, 1160, 64, { r: 18 });
    s.text(168, ty + 20, k, { w: 220, size: 15, weight: 800, color: N.ink });
    s.text(406, ty + 20, m, { w: 280, size: 14, weight: 600, color: N.ink2 });
    s.text(704, ty + 21, ex, { w: 380, size: 13, color: N.muted });
    s.badge(1174, ty + 20, st, bg, fg, 98, 24);
  });

  // ── 09: PROTECTED EXAM PLAYER (JLPT / TOEIC — Sidebar Collapsed!) ─────
  const ex = pb.board("09 · Phòng thi (Protected Exam Player)", 1620, 80, 1440, 960, N.bg);
  ex.focusTopbar("← Thoát thi", "Đề thi thử JLPT N3 · 12/2025", "Câu 14 / 45");
  // Countdown Pill + Submit CTA
  ex.neuInset(1046, 16, 134, 40, { r: 20 });
  ex.text(1046, 27, "⏱ 34:18", { w: 134, size: 15, weight: 800, font: "Montserrat", color: N.rose, align: "center" });
  ex.neuButton(1200, 16, 208, 40, "Nộp bài thi →", "primary", { size: 13 });

  // Left Main Question Stage (920px)
  ex.neuCard(48, 102, 948, 814, { r: 26, shadows: SHADOW.mainCard() });
  ex.badge(80, 130, "CÂU 14 · NGỮ PHÁP & NGHE HIỂU", N.violetBg, N.violet, 220, 26);
  ex.neuButton(830, 126, 134, 34, "🚩 Đánh dấu", "soft", { size: 12, color: N.amberDark });

  // Soft Audio Player Bar (for Listening questions)
  ex.neuInset(80, 174, 884, 58, { r: 18 });
  ex.circle(94, 185, 36, { gradient: linGrad(N.primary, N.primaryDeep) });
  ex.text(94, 194, "▶", { w: 36, size: 14, color: N.white, align: "center" });
  ex.text(146, 194, "00:18 / 01:05", { size: 12.5, weight: 700, font: "Montserrat", color: N.ink });
  ex.progressBar(258, 199, 590, 8, 32, N.primary, N.violet);
  ex.badge(872, 191, "1.0x", N.bg, N.ink2, 70, 24);

  // Question Prompt
  ex.text(80, 258, "明日は大切な会議があるので、遅れる（　　　）。", {
    w: 880,
    size: 22,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
  });
  ex.text(80, 296, "Chọn đáp án đúng nhất điền vào chỗ trống trong câu trên:", { w: 720, size: 13.5, color: N.muted });

  // 4 Tactile Soft UI Option Cards (A, B, C, D)
  const opts = [
    ["A", "わけにはいかない", true, "Đáp án đang chọn"],
    ["B", "はずがない", false, ""],
    ["C", "ことにしている", false, ""],
    ["D", "わけではない", false, ""],
  ];
  opts.forEach(([letter, txt, selected, note], idx) => {
    const oy = 344 + idx * 78;
    if (selected) {
      ex.neuCard(80, oy, 884, 62, { fill: N.primarySoft, r: 18, stroke: N.primary, sw: 2 });
      ex.circle(98, oy + 13, 36, { fill: N.primary });
      ex.text(98, oy + 22, letter, { w: 36, size: 14, weight: 800, font: "Montserrat", color: N.white, align: "center" });
      ex.text(152, oy + 21, txt, { w: 500, size: 16, weight: 800, color: N.primary });
      ex.badge(784, oy + 19, note, N.white, N.primary, 158, 24);
    } else {
      ex.neuCard(80, oy, 884, 62, { r: 18 });
      ex.circle(98, oy + 13, 36, { fill: N.bg, shadows: SHADOW.inset() });
      ex.text(98, oy + 22, letter, { w: 36, size: 14, weight: 800, font: "Montserrat", color: N.ink2, align: "center" });
      ex.text(152, oy + 21, txt, { w: 500, size: 16, weight: 600, color: N.ink });
    }
  });

  // Inline Quick Explanation & Save-to-Vocab Callout
  ex.neuInset(80, 678, 884, 134, { r: 18 });
  ex.badge(102, 696, "💡 GỢI Ý & GIẢI THÍCH NGỮ PHÁP", N.emeraldBg, N.emeraldDark, 232, 24);
  ex.text(102, 730, "V-る + わけにはいかない = Không thể làm gì vì lý do trách nhiệm / quy chuẩn xã hội.", {
    w: 840,
    size: 13.5,
    weight: 700,
    color: N.ink,
  });
  ex.text(102, 756, "Dịch: Vì ngày mai có cuộc họp quan trọng nên tôi không thể đi trễ được.", {
    w: 620,
    size: 13,
    color: N.muted,
  });
  ex.neuButton(758, 744, 184, 38, "+ Lưu vào [Temp] N3", "ghost", { size: 12 });

  // Bottom Prev/Next Navigation
  ex.neuButton(80, 840, 156, 46, "← Câu trước", "soft", { size: 13 });
  ex.neuButton(808, 840, 156, 46, "Câu sau →", "primary", { size: 13 });

  // Right Compact Question Palette (368px)
  ex.neuCard(1024, 102, 368, 814, { r: 26 });
  ex.text(1052, 130, "Bảng câu hỏi (45)", { size: 16, weight: 800, font: "Montserrat", color: N.ink });
  ex.text(1052, 156, "Đã làm 14/45 · Đánh dấu 2 câu", { size: 12.5, color: N.muted });
  ex.progressBar(1052, 186, 312, 8, 31, N.primary, N.emerald);

  for (let q = 1; q <= 35; q++) {
    const col = (q - 1) % 5;
    const row = Math.floor((q - 1) / 5);
    const qx = 1052 + col * 64;
    const qy = 222 + row * 58;
    const isCur = q === 14;
    const isDone = q < 14;
    const isFlag = q === 5 || q === 11;
    if (isCur) {
      ex.rect(qx, qy, 50, 44, { gradient: linGrad(N.primary, N.primaryDeep), r: 12, shadows: SHADOW.primaryBtn() });
      ex.text(qx, qy + 13, String(q), { w: 50, size: 13.5, weight: 800, color: N.white, align: "center" });
    } else if (isFlag) {
      ex.rect(qx, qy, 50, 44, { fill: N.amberBg, r: 12, stroke: N.amber });
      ex.text(qx, qy + 13, String(q), { w: 50, size: 13.5, weight: 800, color: N.amberDark, align: "center" });
    } else if (isDone) {
      ex.rect(qx, qy, 50, 44, { fill: N.primarySoft, r: 12 });
      ex.text(qx, qy + 13, String(q), { w: 50, size: 13.5, weight: 700, color: N.primary, align: "center" });
    } else {
      ex.neuInset(qx, qy, 50, 44, { r: 12 });
      ex.text(qx, qy + 13, String(q), { w: 50, size: 13, weight: 600, color: N.muted, align: "center" });
    }
  }
  ex.badge(1052, 668, "Đang làm", N.primary, N.white, 84, 24);
  ex.badge(1148, 668, "Đã trả lời", N.primarySoft, N.primary, 86, 24);
  ex.badge(1246, 668, "Đánh dấu", N.amberBg, N.amberDark, 86, 24);

  // ── 10: LIVE QUIZ ARENA (DARK GLASS-NEUMORPHISM — CODEPEN ENERGY!) ─────
  const lv = pb.board("10 · Live Quiz Arena (Dark Glass-Neumorphism)", 3160, 80, 1440, 960, N.darkBg);
  // Ambient glowing indigo & violet backdrop orbs
  lv.circle(-120, -140, 480, { fill: N.primary, opacity: 0.14 });
  lv.circle(1100, 620, 520, { fill: N.violet, opacity: 0.16 });

  // Top Bar
  lv.rect(0, 0, 1440, 74, { fill: N.darkCard, opacity: 0.9, r: 0 });
  lv.badge(48, 22, "⚡ LIVE SSE · ĐANG DIỄN RA", "#1e3a8a", "#93c5fd", 206, 30);
  lv.text(276, 25, "Đấu trường Kanji N3 — Lớp Sáng T3/T5", { size: 18, weight: 800, font: "Montserrat", color: N.darkText });
  lv.badge(1060, 22, "👥 28 người chơi", N.darkCard2, N.darkText, 144, 30);
  lv.neuButton(1224, 17, 168, 40, "Kết thúc phiên", "danger", { size: 12.5 });

  // Left: Room PIN + Active Question + 4 Vibrant Answer Tiles (860px)
  lv.rect(48, 108, 864, 152, { fill: N.darkCard, r: 24, stroke: N.darkLight, shadows: SHADOW.darkCard() });
  lv.text(80, 130, "MÃ PHÒNG THAM GIA (PIN)", { size: 11, weight: 800, font: "Montserrat", ls: 1, color: N.darkMuted });
  lv.text(80, 158, "842  910", { size: 48, weight: 900, font: "Montserrat", color: N.white });
  lv.text(80, 220, "Tham gia tại hquizlet.h2quiz.workers.dev/live", { size: 13, color: "#93c5fd" });
  lv.rect(744, 128, 116, 112, { fill: N.white, r: 16 });
  lv.text(744, 172, "QR CODE", { w: 116, size: 12, weight: 800, color: N.ink, align: "center" });

  // Active Question Dark Card + Timer Ring
  lv.rect(48, 286, 864, 624, { fill: N.darkCard, r: 28, stroke: N.darkLight, shadows: SHADOW.darkCard() });
  lv.badge(80, 316, "CÂU 06 / 15 · NHÂN ĐÔI ĐIỂM", "#312e81", "#c4b5fd", 214, 28);
  lv.circle(788, 304, 84, { fill: N.darkCard2, stroke: N.amber, sw: 6 });
  lv.text(788, 330, "12s", { w: 84, size: 22, weight: 900, font: "Montserrat", color: N.amber, align: "center" });
  lv.text(80, 378, "Nghĩa đúng của từ 「影響 (えいきょう)」 là gì?", {
    w: 680,
    size: 26,
    weight: 800,
    font: "Montserrat",
    color: N.white,
  });

  // 4 High-Contrast Arena Answer Cards
  const ans = [
    ["A", "Ảnh hưởng, tác động", "#2563eb", "#1d4ed8", "19 chọn"],
    ["B", "Kinh nghiệm sống", "#7c3aed", "#6d28d9", "4 chọn"],
    ["C", "Giải quyết sự cố", "#059669", "#047857", "3 chọn"],
    ["D", "Chuẩn bị kế hoạch", "#d97706", "#b45309", "2 chọn"],
  ];
  ans.forEach(([k, txt, c1, c2, cnt], i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const ax = 80 + col * 412;
    const ay = 476 + row * 144;
    lv.rect(ax, ay, 388, 120, { gradient: linGrad(c1, c2), r: 22, shadows: SHADOW.darkCard() });
    lv.circle(ax + 22, ay + 36, 48, { fill: N.white, opacity: 0.2 });
    lv.text(ax + 22, ay + 48, k, { w: 48, size: 20, weight: 900, font: "Montserrat", color: N.white, align: "center" });
    lv.text(ax + 86, ay + 38, txt, { w: 280, size: 17, weight: 800, color: N.white });
    lv.text(ax + 86, ay + 72, cnt, { w: 200, size: 12.5, weight: 600, color: N.white, opacity: 0.85 });
  });
  lv.neuButton(80, 790, 260, 52, "Khóa đáp án & Hiện kết quả", "dark", { size: 13.5 });
  lv.neuButton(364, 790, 190, 52, "Câu tiếp theo →", "soft", { size: 13, color: N.ink });

  // Right: Real-time Top-5 Podium Leaderboard (452px)
  lv.rect(940, 108, 452, 802, { fill: N.darkCard, r: 28, stroke: N.darkLight, shadows: SHADOW.darkCard() });
  lv.text(972, 138, "🏆 Bảng xếp hạng trực tiếp", { size: 18, weight: 800, font: "Montserrat", color: N.white });
  lv.text(972, 168, "Cập nhật tức thì qua SSE · NATS Pub/Sub", { size: 12.5, color: N.darkMuted });

  // Mini Podium Top 3
  const podium = [
    ["2", "Thu Hà", "4.820", 1004, 272, 102, 128, "#94a3b8"],
    ["1", "Minh Hùng", "5.340", 1118, 224, 110, 176, N.amber],
    ["3", "Gia Huy", "4.590", 1240, 296, 102, 104, "#d97706"],
  ];
  podium.forEach(([rank, name, pts, px, py, pw, ph, col]) => {
    lv.text(px, py - 46, name, { w: pw, size: 12.5, weight: 700, color: N.white, align: "center" });
    lv.text(px, py - 24, pts + " đ", { w: pw, size: 11.5, weight: 700, color: col, align: "center" });
    lv.rect(px, py, pw, ph, { fill: N.darkCard2, r: [16, 16, 6, 6], stroke: col, sw: 2 });
    lv.text(px, py + Math.round(ph / 2) - 16, "#" + rank, { w: pw, size: 26, weight: 900, font: "Montserrat", color: col, align: "center" });
  });

  // Leaderboard rows 1–6
  const lb = [
    ["#1", "Nguyễn Minh Hùng", "6/6 đúng · 🔥 6", "5.340"],
    ["#2", "Nguyễn Thu Hà", "6/6 đúng · 🔥 4", "4.820"],
    ["#3", "Bùi Gia Huy", "5/6 đúng · 🔥 3", "4.590"],
    ["#4", "Phạm Ngọc Lan", "5/6 đúng · 🔥 2", "4.210"],
    ["#5", "Lê Đức Minh", "4/6 đúng", "3.880"],
  ];
  lb.forEach(([rk, nm, sub, sc], idx) => {
    const ry = 438 + idx * 84;
    lv.rect(972, ry, 388, 68, { fill: N.darkCard2, r: 16, stroke: idx === 0 ? N.amber : N.darkLight });
    lv.text(990, ry + 22, rk, { w: 38, size: 15, weight: 900, font: "Montserrat", color: idx === 0 ? N.amber : "#93c5fd" });
    lv.text(1036, ry + 14, nm, { w: 210, size: 14, weight: 700, color: N.white });
    lv.text(1036, ry + 38, sub, { w: 210, size: 11.5, color: N.darkMuted });
    lv.text(1260, ry + 22, sc + " đ", { w: 84, size: 15, weight: 800, font: "Montserrat", color: N.white, align: "right" });
  });
}

// ── PAGE 5: CLASSES LMS, IMMERSION, WALLET & ADMIN ────────────────────────
export function buildClassesWalletAdminPage(pb) {
  // ── 11: CLASSES HUB ────────────────────────────────────────────────────
  const c = pb.board("11 · Không gian Lớp học (Classes Hub)", 80, 80, 1440, 960, N.bg);
  c.softShell("classes");
  c.text(280, 86, "Không gian Lớp học", { size: 26, weight: 800, font: "Montserrat", color: N.ink });
  c.text(280, 120, "Theo dõi lộ trình học, bài tập về nhà và video bài giảng riêng cùng giáo viên.", {
    w: 620,
    size: 13.5,
    color: N.muted,
  });
  c.segmented(1096, 92, ["Lớp đang học (3)", "Lớp tôi dạy (2)"], 0, 152, 44);

  // Join-by-code Soft Bar
  c.neuCard(280, 166, 1130, 74, { r: 22 });
  c.text(308, 193, "Tham gia lớp mới bằng mã mời:", { size: 14, weight: 700, color: N.ink });
  c.neuInput(568, 181, 340, 44, "Nhập mã lớp (VD: N3-SANG-2026)...", { icon: "🔑", r: 22 });
  c.neuButton(926, 181, 148, 44, "Tham gia →", "primary", { size: 13 });
  c.neuButton(1214, 181, 174, 44, "+ Tạo lớp học", "soft", { size: 13, color: N.primary });

  // Class Cards Grid
  const cls = [
    ["JLPT N3 · Sáng T3/T5", "GV. Phạm Thanh Hương", "32 học viên · 8 Modules · 14 Video", "Hạn nộp bài đọc hiểu: 20:00 tối nay", 74, N.primarySoft, N.primary],
    ["Kaiwa Giao tiếp cuối tuần", "GV. Sato Kenji", "18 học viên · 6 Modules · 10 Video", "Buổi Live Quiz lúc 19:30 thứ 7", 60, N.emeraldBg, N.emeraldDark],
    ["Luyện đề N3 Cấp tốc", "GV. Nguyễn Đức Anh", "45 học viên · 12 Đề thi chuẩn", "Đã hoàn thành 9 / 12 đề", 82, N.violetBg, N.violet],
  ];
  cls.forEach(([title, teacher, stats, nextDue, pct, bg, fg], i) => {
    const cx = 280 + i * 384;
    c.neuCard(cx, 272, 362, 312, { r: 24 });
    c.rect(cx + 16, 288, 330, 86, { gradient: linGrad(fg, N.primaryDeep), r: 18 });
    c.badge(cx + 32, 304, "ĐANG DIỄN RA", N.white, fg, 114, 24);
    c.text(cx + 32, 336, title, { w: 298, size: 17, weight: 800, font: "Montserrat", color: N.white });
    c.text(cx + 22, 392, teacher, { w: 318, size: 13.5, weight: 700, color: N.ink });
    c.text(cx + 22, 416, stats, { w: 318, size: 12.5, color: N.muted });
    c.progressBar(cx + 22, 456, 318, 8, pct, fg, fg);
    c.text(cx + 22, 474, `Hoàn thành lộ trình: ${pct}%`, { size: 12, weight: 700, color: fg });
    c.neuInset(cx + 22, 508, 318, 54, { r: 14 });
    c.text(cx + 36, 526, "📌 " + nextDue, { w: 290, size: 12, weight: 600, color: N.ink2 });
  });

  // Upcoming Assignments Summary Strip
  c.neuCard(280, 616, 1130, 296, { r: 24 });
  c.text(308, 642, "Bài tập & Lịch học sắp tới (Tất cả lớp)", { size: 16.5, weight: 800, font: "Montserrat", color: N.ink });
  const dues = [
    ["Đọc hiểu Bài 12 · JLPT N3", "Lớp JLPT N3 · Sáng T3/T5", "Hạn: 20:00 hôm nay", "Chưa nộp", N.roseBg, N.rose],
    ["Luyện phát âm Hội thoại công sở", "Lớp Kaiwa cuối tuần", "Hạn: Thứ 7 · 18:00", "Đang làm", N.amberBg, N.amberDark],
    ["Đề thi thử JLPT N3 · 12/2025", "Lớp Luyện đề Cấp tốc", "Đã nộp · 92/100 điểm", "Hoàn thành", N.emeraldBg, N.emeraldDark],
  ];
  dues.forEach(([t, cl, d, st, bg, fg], idx) => {
    const dy = 686 + idx * 68;
    c.neuInset(308, dy, 1074, 54, { r: 16 });
    c.text(330, dy + 17, t, { w: 360, size: 14, weight: 700, color: N.ink });
    c.text(704, dy + 18, cl, { w: 230, size: 12.5, color: N.muted });
    c.text(946, dy + 18, d, { w: 200, size: 12.5, weight: 700, color: fg });
    c.badge(1254, dy + 15, st, bg, fg, 106, 24);
  });

  // ── 12: CLASS DETAIL (LMS WORKSPACE · 4 LOGICAL TABS) ─────────────────
  const cd = pb.board("12 · Chi tiết Lớp học (LMS Workspace · 4 Tabs)", 1620, 80, 1440, 960, N.bg);
  cd.softShell("classes");
  cd.text(280, 84, "Lớp học   /   JLPT N3 · Sáng T3/T5", { size: 12.5, weight: 700, color: N.primary });

  // Hero Class Banner + 4 Clean Segmented Tabs
  cd.neuCard(280, 114, 1130, 128, { r: 24, shadows: SHADOW.mainCard() });
  cd.text(308, 138, "JLPT N3 · Sáng T3/T5", { size: 24, weight: 800, font: "Montserrat", color: N.ink });
  cd.text(308, 174, "GV. Phạm Thanh Hương  ·  32 học viên  ·  Mục tiêu: Đỗ JLPT N3 tháng 7", { size: 13.5, color: N.muted });
  cd.neuButton(1062, 152, 162, 44, "⚡ Tạo Live Quiz", "primary", { size: 12.5 });
  cd.neuButton(1238, 152, 148, 44, "Mã mời QR", "soft", { size: 12.5 });

  cd.segmented(280, 266, ["📚 Lộ trình Modules", "📝 Bài tập (4)", "🎥 Video bài giảng", "🏆 Thành viên & XP"], 0, 184, 46);

  // Left: Structured Modules Accordion (730px)
  const mods = [
    ["Module 01 · Kanji & Từ vựng nền tảng", "Hoàn thành 4/4 mục", 100, N.emeraldDark, ["✓ Flashcard: 200 Kanji mở đầu", "✓ Video: Phương pháp nhớ bộ thủ (24 phút)", "✓ Quiz kiểm tra Module 01 · 95%"]],
    ["Module 02 · Ngữ pháp trọng tâm & Đọc hiểu", "Đang học · 2/4 mục", 50, N.primary, ["✓ Video: 15 mẫu câu chuyển tiếp N3 (32 phút)", "● Bài tập: Đọc hiểu bài 12 (Hạn 20:00 hôm nay)", "○ Đề luyện tập tổng hợp Module 02"]],
  ];
  mods.forEach(([mt, sub, pct, col, items], i) => {
    const my = 336 + i * 288;
    cd.neuCard(280, my, 740, 264, { r: 22 });
    cd.text(308, my + 22, mt, { w: 500, size: 16, weight: 800, font: "Montserrat", color: N.ink });
    cd.badge(842, my + 22, sub, col === N.primary ? N.primarySoft : N.emeraldBg, col, 154, 24);
    cd.progressBar(308, my + 56, 684, 8, pct, col, col);
    items.forEach((it, j) => {
      const iy = my + 84 + j * 54;
      cd.neuInset(308, iy, 684, 44, { r: 12 });
      cd.text(328, iy + 13, it, { w: 520, size: 13.5, weight: 600, color: it.startsWith("●") ? N.primary : N.ink2 });
      cd.text(900, iy + 13, "Mở →", { w: 72, size: 12.5, weight: 700, color: N.primary, align: "right" });
    });
  });

  // Right: Class XP Leaderboard & Weekly Goal (362px)
  cd.neuCard(1048, 336, 362, 552, { r: 24 });
  cd.text(1074, 362, "🏆 Bảng xếp hạng XP lớp", { size: 16, weight: 800, font: "Montserrat", color: N.ink });
  cd.text(1074, 388, "Tuần này · Top học viên chăm chỉ nhất", { size: 12, color: N.muted });
  const xpList = [
    ["1", "Nguyễn Minh Hùng", "2.480 XP", N.amberBg, N.amberDark],
    ["2", "Nguyễn Thu Hà", "2.210 XP", N.primarySoft, N.primary],
    ["3", "Bùi Gia Huy", "1.980 XP", N.emeraldBg, N.emeraldDark],
    ["4", "Phạm Ngọc Lan", "1.740 XP", N.bg, N.muted],
    ["5", "Lê Đức Minh", "1.620 XP", N.bg, N.muted],
  ];
  xpList.forEach(([rk, nm, xp, bg, fg], idx) => {
    const xy = 428 + idx * 64;
    cd.neuInset(1074, xy, 310, 50, { r: 14 });
    cd.circle(1086, xy + 10, 30, { fill: bg });
    cd.text(1086, xy + 17, rk, { w: 30, size: 12.5, weight: 800, color: fg, align: "center" });
    cd.text(1128, xy + 16, nm, { w: 160, size: 13, weight: 700, color: N.ink });
    cd.text(1296, xy + 16, xp, { w: 74, size: 12.5, weight: 800, color: N.primary, align: "right" });
  });
  cd.progressRing(1154, 754, 118, "84%", "Mục tiêu tuần", N.emerald);

  // ── 13: IMMERSION HUB — MANGA OCR & BILINGUAL VIDEO (CONSOLIDATED!) ────
  const im = pb.board("13 · Truyện Manga OCR & Video Song ngữ (Immersion Hub)", 3160, 80, 1440, 960, N.bg);
  im.softShell("immersion");
  im.text(280, 86, "Học qua Ngữ cảnh (Truyện & Video)", { size: 25, weight: 800, font: "Montserrat", color: N.ink });
  im.segmented(1042, 86, ["📖 Manga OCR", "🎬 Video Song ngữ"], 0, 180, 44);

  // Left: Interactive Manga Reader / Video Stage (720px)
  im.neuCard(280, 154, 720, 760, { r: 26, shadows: SHADOW.mainCard() });
  im.text(308, 178, "Yotsuba&! — Tập 01 · Chương 2 (Trang 14 / 32)", { size: 15.5, weight: 800, font: "Montserrat", color: N.ink });
  im.badge(864, 176, "OCR Sẵn sàng", N.emeraldBg, N.emeraldDark, 108, 24);
  // Stylized Manga Page Preview Frame
  im.rect(308, 218, 664, 608, { fill: N.white, r: 18, stroke: N.borderSoft });
  im.rect(334, 244, 296, 260, { fill: "#eef2f7", r: 12 });
  im.rect(650, 244, 296, 260, { fill: "#e8edf5", r: 12 });
  im.rect(334, 524, 612, 276, { fill: "#f1f5f9", r: 12 });
  // Highlighted OCR speech bubble
  im.neuCard(682, 276, 224, 96, { fill: N.white, r: 20, stroke: N.primary, sw: 2 });
  im.text(698, 296, "「新しい挑戦だね！」", { w: 192, size: 16, weight: 800, color: N.primary, align: "center" });
  im.text(698, 326, "Bấm vào chữ bất kỳ để tra từ", { w: 192, size: 11.5, color: N.muted, align: "center" });
  im.neuButton(308, 848, 146, 44, "← Trang trước", "soft", { size: 12.5 });
  im.neuButton(826, 848, 146, 44, "Trang sau →", "primary", { size: 12.5 });

  // Right: 1-Click Vocabulary Inspector & Save to Flashcard (386px)
  im.neuCard(1026, 154, 384, 760, { r: 26 });
  im.badge(1054, 182, "TRA TỪ TỨC THÌ · 1 CHẠM", N.primarySoft, N.primary, 186, 26);
  im.text(1054, 224, "挑戦", { size: 48, weight: 800, font: "Montserrat", color: N.ink });
  im.text(1054, 286, "ちょうせん  ·  Danh từ / Suru-verb", { size: 14, weight: 700, color: N.primary });
  im.circle(1332, 232, 46, { fill: N.bg, shadows: SHADOW.pill() });
  im.text(1332, 245, "🔊", { w: 46, size: 17, align: "center" });

  im.neuInset(1054, 326, 328, 118, { r: 16 });
  im.text(1074, 344, "Nghĩa tiếng Việt:", { size: 12, weight: 800, color: N.muted });
  im.text(1074, 368, "1. Thử thách, thách thức\n2. Dấn thân vào mục tiêu mới", { w: 290, size: 14, weight: 700, color: N.ink });

  im.text(1054, 468, "Câu ngữ cảnh trong truyện:", { size: 12.5, weight: 800, color: N.muted });
  im.neuCard(1054, 496, 328, 92, { r: 16 });
  im.text(1072, 514, "「新しい挑戦だね！」", { w: 292, size: 14.5, weight: 700, color: N.ink });
  im.text(1072, 542, "\"Đúng là một thử thách mới nhỉ!\"", { w: 292, size: 12.5, color: N.muted });

  im.neuButton(1054, 616, 328, 48, "+ Lưu vào bộ thẻ [Temp] N3", "primary", { size: 13 });
  im.text(1054, 690, "Từ vừa lưu trong phiên đọc (3):", { size: 12.5, weight: 800, color: N.muted });
  ["挑戦 · Thử thách", "準備 · Chuẩn bị", "景色 · Phong cảnh"].forEach((w, idx) => {
    im.neuInset(1054, 720 + idx * 54, 328, 42, { r: 12 });
    im.text(1074, 733 + idx * 54, "✓ " + w, { w: 288, size: 13, weight: 600, color: N.ink2 });
  });

  // ── 14: PROFILE, GOOGLE LINK & SEPAY VIETQR WALLET ────────────────────
  const wl = pb.board("14 · Hồ sơ cá nhân & Ví SePay VietQR", 4700, 80, 1440, 960, N.bg);
  wl.softShell("wallet");
  wl.text(280, 86, "Hồ sơ & Ví SePay", { size: 26, weight: 800, font: "Montserrat", color: N.ink });
  wl.text(280, 120, "Quản lý tài khoản Google, bảo mật và nạp số dư tự động qua VietQR SePay.", {
    w: 680,
    size: 13.5,
    color: N.muted,
  });

  // Left Settings Sub-Nav (270px)
  wl.neuCard(280, 166, 270, 316, { r: 22 });
  const subTabs = [
    ["💳 Ví & Nạp VietQR", true],
    ["👤 Hồ sơ & Google", false],
    ["🔒 Bảo mật & Phiên", false],
    ["📦 Học liệu đã mua", false],
  ];
  subTabs.forEach(([lbl, act], idx) => {
    const sy = 190 + idx * 66;
    if (act) wl.neuInset(300, sy, 230, 50, { r: 14 });
    wl.text(320, sy + 16, lbl, { w: 196, size: 13.5, weight: act ? 800 : 600, color: act ? N.primary : N.ink2 });
  });

  // Connected Google Badge Card below Sub-Nav
  wl.neuCard(280, 508, 270, 180, { r: 22 });
  wl.badge(304, 532, "✓ ĐÃ LIÊN KẾT GOOGLE", N.emeraldBg, N.emeraldDark, 178, 26);
  wl.text(304, 572, "nh2515901@gmail.com", { w: 224, size: 13.5, weight: 700, color: N.ink });
  wl.text(304, 598, "Email đã xác thực OTP · Đăng nhập 1 chạm đang bật.", { w: 224, size: 12, color: N.muted });

  // Right: Balance Hero + VietQR Card + Transaction History (832px)
  wl.neuCard(578, 166, 832, 164, { r: 24, shadows: SHADOW.mainCard() });
  wl.text(608, 192, "SỐ DƯ VÍ HQUIZLET", { size: 11, weight: 800, font: "Montserrat", ls: 1, color: N.muted });
  wl.text(608, 218, "250.000 ₫", { size: 36, weight: 900, font: "Montserrat", color: N.ink });
  wl.badge(608, 276, "Tự động cộng tiền sau 5–15 giây qua SePay Webhook", N.emeraldBg, N.emeraldDark, 336, 26);
  wl.neuButton(1156, 218, 224, 48, "+ Nạp thêm qua VietQR", "primary", { size: 13 });

  // VietQR Deposit Card
  wl.neuCard(578, 356, 832, 264, { r: 24 });
  wl.rect(608, 384, 196, 196, { fill: N.white, r: 18, stroke: N.primary, sw: 2 });
  wl.text(608, 468, "VIETQR · BIDV\nSePay", { w: 196, size: 15, weight: 800, font: "Montserrat", color: N.primary, align: "center" });
  wl.text(834, 388, "Quét mã QR để nạp 100.000 ₫", { size: 18, weight: 800, font: "Montserrat", color: N.ink });
  wl.text(834, 420, "Ngân hàng: BIDV  ·  Chủ TK: HQUIZLET PLATFORM", { size: 13, color: N.muted });
  wl.neuInset(834, 456, 540, 48, { r: 14 });
  wl.text(854, 471, "Nội dung CK:   HQZ20261230A8F", { w: 380, size: 14, weight: 800, font: "Montserrat", color: N.primary });
  wl.badge(1272, 468, "Sao chép", N.primarySoft, N.primary, 86, 24);
  wl.text(834, 524, "Đang chờ thanh toán... Hệ thống tự xác nhận ngay khi nhận giao dịch.", { w: 540, size: 12.5, color: N.amberDark });

  // Recent Transactions
  wl.neuCard(578, 646, 832, 266, { r: 24 });
  wl.text(608, 672, "Lịch sử giao dịch gần đây", { size: 16, weight: 800, font: "Montserrat", color: N.ink });
  const txs = [
    ["Nạp ví qua VietQR SePay", "30/12/2026 · 21:14", "+200.000 ₫", N.emeraldDark],
    ["Mở khóa Bộ đề JLPT N3 VIP (2011–2025)", "28/12/2026 · 14:20", "-50.000 ₫", N.rose],
    ["Nạp ví qua VietQR SePay", "20/12/2026 · 09:05", "+100.000 ₫", N.emeraldDark],
  ];
  txs.forEach(([t, dt, amt, col], idx) => {
    const ty = 714 + idx * 60;
    wl.neuInset(608, ty, 772, 46, { r: 14 });
    wl.text(628, ty + 14, t, { w: 410, size: 13.5, weight: 700, color: N.ink });
    wl.text(1046, ty + 15, dt, { w: 170, size: 12, color: N.muted });
    wl.text(1236, ty + 14, amt, { w: 124, size: 14, weight: 800, font: "Montserrat", color: col, align: "right" });
  });

  // ── 15: ADMIN CONSOLE (IAM, USERS & AUDIT LOG) ─────────────────────────
  const ad = pb.board("15 · Quản trị hệ thống (Admin Console IAM)", 6240, 80, 1440, 960, N.bg);
  ad.softShell("admin");
  ad.badge(280, 84, "PLATFORM ADMIN · IAM RBAC", N.roseBg, N.rose, 198, 24);
  ad.text(280, 114, "Bảng điều khiển Quản trị hệ thống", { size: 25, weight: 800, font: "Montserrat", color: N.ink });
  ad.segmented(884, 100, ["Tổng quan", "Người dùng", "Vai trò IAM", "Audit Log"], 1, 130, 42);

  // 4 Executive KPI Cards
  const akpis = [
    ["1.482", "Tổng người dùng", "+124 tuần này", N.primary],
    ["426", "Học phần công khai", "18 chờ duyệt", N.violet],
    ["18,4M ₫", "Doanh thu tháng", "100% SePay auto", N.emeraldDark],
    ["7/7 OK", "Trạng thái Services", "Gateway · Auth · Study...", N.emeraldDark],
  ];
  akpis.forEach(([v, l, sub, col], i) => {
    const kx = 280 + i * 288;
    ad.neuCard(kx, 168, 266, 112, { r: 20 });
    ad.text(kx + 22, 186, l, { size: 12, weight: 700, color: N.muted });
    ad.text(kx + 22, 212, v, { size: 26, weight: 900, font: "Montserrat", color: col });
    ad.text(kx + 22, 250, sub, { size: 11.5, color: N.ink2 });
  });

  // Clean Users & Roles Table
  ad.neuCard(280, 308, 1130, 604, { r: 24 });
  ad.text(308, 336, "Quản lý Người dùng & Phân quyền nền tảng", { size: 16.5, weight: 800, font: "Montserrat", color: N.ink });
  ad.neuInput(826, 326, 360, 42, "Tìm email, tên, vai trò...", { icon: "🔍", r: 21 });
  ad.neuButton(1204, 326, 178, 42, "+ Gán vai trò IAM", "primary", { size: 12.5 });

  // Table header
  ad.text(324, 396, "NGƯỜI DÙNG", { size: 11, weight: 800, color: N.hint });
  ad.text(680, 396, "XÁC THỰC", { size: 11, weight: 800, color: N.hint });
  ad.text(872, 396, "VAI TRÒ", { size: 11, weight: 800, color: N.hint });
  ad.text(1062, 396, "TRẠNG THÁI", { size: 11, weight: 800, color: N.hint });
  ad.text(1248, 396, "THAO TÁC", { size: 11, weight: 800, color: N.hint });

  const users = [
    ["Nguyễn Minh Hùng", "nh2515901@gmail.com", "Google + OTP", "PlatformAdmin", "Hoạt động", N.violetBg, N.violet, N.emeraldBg, N.emeraldDark],
    ["Phạm Thanh Hương", "huong.gv@hquizlet.vn", "Email OTP", "Teacher", "Hoạt động", N.primarySoft, N.primary, N.emeraldBg, N.emeraldDark],
    ["Nguyễn Thu Hà", "thuha.jp@gmail.com", "Google OAuth", "Student", "Hoạt động", N.cyanBg, "#0369a1", N.emeraldBg, N.emeraldDark],
    ["Lê Đức Minh", "minh.le@gmail.com", "Email OTP", "Student", "Hoạt động", N.cyanBg, "#0369a1", N.emeraldBg, N.emeraldDark],
    ["Tài khoản spam #92", "spam92@test.io", "Chưa xác thực", "Student", "Đã khóa", N.bg, N.muted, N.roseBg, N.rose],
  ];
  users.forEach(([nm, em, auth, role, st, rbg, rfg, sbg, sfg], idx) => {
    const uy = 428 + idx * 88;
    ad.neuInset(308, uy, 1074, 70, { r: 16 });
    ad.circle(326, uy + 15, 40, { fill: rbg });
    ad.text(326, uy + 26, nm.slice(0, 1), { w: 40, size: 15, weight: 800, font: "Montserrat", color: rfg, align: "center" });
    ad.text(380, uy + 14, nm, { w: 260, size: 14, weight: 700, color: N.ink });
    ad.text(380, uy + 38, em, { w: 260, size: 12, color: N.muted });
    ad.badge(672, uy + 22, auth, N.bg, N.ink2, 132, 26);
    ad.badge(864, uy + 22, role, rbg, rfg, 134, 26);
    ad.badge(1054, uy + 22, st, sbg, sfg, 112, 26);
    ad.neuButton(1236, uy + 17, 126, 36, "Chi tiết", "soft", { size: 12, color: N.primary });
  });
}
