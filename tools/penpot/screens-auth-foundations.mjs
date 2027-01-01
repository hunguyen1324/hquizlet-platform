// tools/penpot/screens-auth-foundations.mjs
// Page 0: Soft UI Foundations, Component Library, IA v2.0 Reorganization Map
// Page 1: Auth 3-state Sliding Neumorphism Card (faithful to CodePen ricardoolivaalonso/pen/YzyaRPN)

import { N, SHADOW, linGrad, sh } from "./neu-builder.mjs";

export function buildFoundationsPage(pb) {
  // ── Board 00a: Foundations — Palette, Dual Shadows & Typography ────────
  const b0 = pb.board("00a · Foundations — Soft UI Palette & Shadows", 80, 80, 1440, 960, N.bg);
  b0.badge(48, 36, "DESIGN SYSTEM v2.0", N.primarySoft, N.primary, 152, 26);
  b0.text(48, 72, "HQuizlet Soft UI · Foundations", {
    w: 780,
    size: 32,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
  });
  b0.text(48, 114, "Lấy cảm hứng từ CodePen Neumorphism (YzyaRPN) kết hợp tương phản chuẩn SaaS hiện đại (WCAG AA).", {
    w: 880,
    size: 14,
    color: N.muted,
  });

  // Section 1: Color Tokens
  b0.text(48, 162, "01 · BẢNG MÀU CỐT LÕI (SOFT UI PALETTE)", {
    size: 11,
    weight: 800,
    font: "Montserrat",
    ls: 1,
    color: N.muted,
  });
  const swatches = [
    ["Canvas / Surface", "#ECF0F3", N.bg, true],
    ["Shadow Dark", "#D1D9E6", N.shadowDark, false],
    ["Highlight Light", "#F9F9F9", N.shadowLight, true],
    ["Primary Royal", "#4B70E2", N.primary, false],
    ["Primary Deep", "#395BD0", N.primaryDeep, false],
    ["Heading Ink", "#181818", N.ink, false],
    ["Body Muted", "#64748B", N.muted, false],
    ["Emerald Study", "#10B981", N.emerald, false],
    ["Violet Quiz", "#7C3AED", N.violet, false],
    ["Amber Streak", "#F59E0B", N.amber, false],
  ];
  swatches.forEach(([label, hex, col, border], i) => {
    const colIdx = i % 5;
    const rowIdx = Math.floor(i / 5);
    const sx = 48 + colIdx * 272;
    const sy = 192 + rowIdx * 116;
    b0.neuCard(sx, sy, 252, 96, { name: `SwatchCard/${label}`, r: 18 });
    b0.rect(sx + 14, sy + 16, 64, 64, {
      name: `Swatch/${hex}`,
      fill: col,
      r: 14,
      stroke: border ? N.shadowDark : "",
      shadows: [sh("drop-shadow", N.shadowDark, 3, 3, 6, 0, 0.65)],
    });
    b0.text(sx + 92, sy + 26, label, { w: 148, size: 13.5, weight: 700, color: N.ink });
    b0.text(sx + 92, sy + 50, hex, { w: 148, size: 12.5, weight: 600, font: "Montserrat", color: N.muted });
  });

  // Section 2: Elevation & Shadow Physics
  b0.text(48, 444, "02 · HỆ THỐNG ĐỔ BÓNG KÉP (DUAL NEUMORPHIC LIGHTING)", {
    size: 11,
    weight: 800,
    font: "Montserrat",
    ls: 1,
    color: N.muted,
  });
  const elevations = [
    ["Extruded Card", "10px 10px 16px #D1D9E6\n-10px -10px 16px #F9F9F9", "card"],
    ["Inset Input Well", "inset 3px 3px 6px #D1D9E6\ninset -3px -3px 6px #F9F9F9", "inset"],
    ["Primary CTA Glow", "0 8px 18px #4B70E2 (34%)\n+ Dual soft highlight", "cta"],
    ["Switch Orb (YzyaRPN)", "inset 8px 8px 12px #D1D9E6\ninset -8px -8px 12px #F9F9F9", "orb"],
  ];
  elevations.forEach(([title, spec, kind], i) => {
    const ex = 48 + i * 340;
    const ey = 474;
    if (kind === "card") {
      b0.neuCard(ex, ey, 316, 172, { r: 22, shadows: SHADOW.mainCard() });
    } else if (kind === "inset") {
      b0.neuInset(ex, ey, 316, 172, { r: 22 });
    } else if (kind === "cta") {
      b0.neuCard(ex, ey, 316, 172, { r: 22 });
      b0.neuButton(ex + 58, ey + 28, 200, 48, "ĐĂNG NHẬP", "primary");
    } else {
      const cf = b0.clipFrame(ex, ey, 316, 172, { fill: N.bg, r: 22, shadows: SHADOW.card() });
      cf.circle(-40, 68, 160, { fill: N.bg, shadows: SHADOW.insetDeep() });
      cf.circle(200, -45, 130, { fill: N.bg, shadows: SHADOW.insetDeep() });
    }
    const ty = kind === "cta" ? ey + 96 : ey + 92;
    b0.text(ex + 22, ty, title, { w: 272, size: 14.5, weight: 800, font: "Montserrat", color: N.ink });
    b0.text(ex + 22, ty + 24, spec, { w: 272, size: 11.5, color: N.muted });
  });

  // Section 3: Typography Scale
  b0.text(48, 676, "03 · TYPOGRAPHY (MONTSERRAT HEADINGS + INTER UI BODY)", {
    size: 11,
    weight: 800,
    font: "Montserrat",
    ls: 1,
    color: N.muted,
  });
  b0.neuCard(48, 704, 1344, 212, { r: 22 });
  const typeRows = [
    ["Display / Auth Hero", "Montserrat 800 · 34px", "Chào mừng trở lại!", 30, 800, "Montserrat", 726],
    ["Section Heading", "Montserrat 800 · 22px", "Tiếp tục hành trình JLPT N3", 21, 800, "Montserrat", 778],
    ["Card Title", "Montserrat 700 · 16px", "KANJI N3 — 600 chữ Hán cốt lõi", 16, 700, "Montserrat", 820],
    ["Body & Controls", "Inter 500 · 14px", "Ôn tập thông minh tự động lên lịch các thẻ sắp quên theo đường cong trí nhớ.", 14, 500, "Inter", 856],
    ["Eyebrow / Meta", "Montserrat 800 · 11px", "HỌC TẬP CHÍNH · 24 THẺ ĐẾN HẠN · CẬP NHẬT 5 PHÚT TRƯỚC", 11, 800, "Montserrat", 888],
  ];
  typeRows.forEach(([role, spec, sample, size, weight, font, y]) => {
    b0.text(74, y, role, { w: 180, size: 12, weight: 700, color: N.primary });
    b0.text(262, y, spec, { w: 190, size: 12, weight: 600, color: N.muted });
    b0.text(468, y - Math.max(0, Math.round((size - 14) / 3)), sample, { w: 880, size, weight, font, color: N.ink });
  });

  // ── Board 00b: Soft UI Component Library ───────────────────────────────
  const b1 = pb.board("00b · Component Library — Soft UI Kit", 1620, 80, 1440, 960, N.bg);
  b1.badge(48, 36, "COMPONENTS", N.violetBg, N.violet, 114, 26);
  b1.text(48, 72, "Thư viện Component Soft UI dùng chung toàn app", {
    w: 900,
    size: 30,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
  });

  // Panel 1: Buttons & Pills
  b1.neuCard(48, 134, 650, 268, { r: 24 });
  b1.text(74, 158, "Buttons & Segmented Controls", { size: 15, weight: 800, font: "Montserrat", color: N.ink });
  b1.neuButton(74, 198, 196, 48, "ĐĂNG NHẬP", "primary");
  b1.neuButton(288, 198, 180, 48, "Học tiếp →", "soft", { color: N.primary });
  b1.neuButton(486, 198, 184, 48, "Tạo học phần", "ghost");
  b1.neuButton(74, 266, 310, 48, "Tiếp tục với Google", "google");
  b1.neuButton(404, 266, 130, 48, "Xóa bộ thẻ", "danger");
  b1.segmented(74, 336, ["Tất cả", "Flashcard", "Quiz", "Ngữ pháp"], 1, 118, 42);

  // Panel 2: Inputs & 6-digit OTP Cells
  b1.neuCard(730, 134, 662, 268, { r: 24 });
  b1.text(756, 158, "Inset Inputs & 6-Digit OTP Verification", { size: 15, weight: 800, font: "Montserrat", color: N.ink });
  b1.neuInput(756, 198, 300, 46, "nh2515901@gmail.com", { icon: "✉️", value: "nh2515901@gmail.com" });
  b1.neuInput(1074, 198, 290, 46, "Mật khẩu...", { icon: "🔒" });
  b1.text(756, 266, "Mã OTP xác thực 6 chữ số (Inset Neumorphic Cells):", { size: 12.5, weight: 600, color: N.muted });
  ["4", "8", "2", "9", "1", "5"].forEach((d, idx) => {
    const ox = 756 + idx * 78;
    b1.neuInset(ox, 296, 62, 68, { r: 16 });
    if (idx === 5) {
      b1.rect(ox, 296, 62, 68, { r: 16, stroke: N.primary, sw: 2 });
    }
    b1.text(ox, 316, d, { w: 62, size: 24, weight: 800, font: "Montserrat", color: N.ink, align: "center" });
  });

  // Panel 3: StudySet Card v2 + Progress Ring + 3D Flashcard Preview
  b1.text(48, 434, "DATA DISPLAY · CARDS, PROGRESS RING & 3D FLASHCARD", {
    size: 11,
    weight: 800,
    font: "Montserrat",
    ls: 1,
    color: N.muted,
  });
  b1.studyCard(48, 466, 396, 210, {
    type: "Flashcard",
    title: "KANJI N3 — 600 chữ Hán cốt lõi",
    subtitle: "Gồm âm On/Kun, ví dụ câu và âm thanh bản xứ",
    count: "600 thẻ",
    pct: 72,
    tagBg: N.primarySoft,
    tagColor: N.primary,
    owner: "NH",
  });
  b1.studyCard(468, 466, 396, 210, {
    type: "Quiz · JLPT",
    title: "Đề thi thử JLPT N3 · 12/2025",
    subtitle: "Từ vựng, ngữ pháp, đọc hiểu kèm giải thích chi tiết",
    count: "45 câu",
    pct: 85,
    tagBg: N.violetBg,
    tagColor: N.violet,
    owner: "GV",
  });

  // Progress Ring card
  b1.neuCard(888, 466, 504, 210, { r: 24 });
  b1.progressRing(922, 496, 150, "76%", "Mục tiêu ngày", N.primary);
  b1.text(1098, 504, "Tiến độ hôm nay", { w: 260, size: 17, weight: 800, font: "Montserrat", color: N.ink });
  b1.text(1098, 532, "19 / 25 thẻ ôn tập đã hoàn thành.\nCòn 6 thẻ đến hạn trong hôm nay.", {
    w: 264,
    size: 13,
    color: N.muted,
  });
  b1.neuButton(1098, 600, 194, 44, "Ôn nốt 6 thẻ →", "primary", { size: 12.5 });

  // Status Badges & Toast Row
  b1.neuCard(48, 704, 1344, 208, { r: 24 });
  b1.text(74, 728, "Semantic Badges, Mastery Tags & Toast Feedback", {
    size: 15,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
  });
  const badges = [
    ["Flashcard", N.primarySoft, N.primary, 96],
    ["Quiz · Thi thử", N.violetBg, N.violet, 114],
    ["Ngữ pháp", N.emeraldBg, N.emeraldDark, 96],
    ["Đã xác thực Email", N.emeraldBg, N.emeraldDark, 140],
    ["Liên kết Google", N.cyanBg, "#0369a1", 126],
    ["Sắp hết hạn", N.amberBg, N.amberDark, 104],
    ["Khóa đề thi", N.roseBg, N.rose, 104],
  ];
  let bx = 74;
  for (const [lbl, bg, fg, bw] of badges) {
    b1.badge(bx, 768, lbl, bg, fg, bw, 28);
    bx += bw + 14;
  }
  // Sample soft toast
  b1.neuCard(74, 824, 540, 62, { fill: N.white, r: 16 });
  b1.circle(92, 839, 32, { fill: N.emeraldBg });
  b1.text(92, 847, "✓", { w: 32, size: 15, weight: 800, color: N.emeraldDark, align: "center" });
  b1.text(138, 836, "Đã gửi mã xác thực 6 số tới nh2515901@gmail.com", { w: 460, size: 13.5, weight: 700, color: N.ink });
  b1.text(138, 858, "Kiểm tra hộp thư đến hoặc thư mục Spam (hiệu lực 10 phút).", { w: 460, size: 11.5, color: N.muted });

  // ── Board 00c: IA v2.0 Reorganization Map (Before vs After) ────────────
  const b2 = pb.board("00c · Sơ đồ sắp xếp tính năng (IA v2.0)", 3160, 80, 1440, 960, N.bg);
  b2.badge(48, 36, "UX ARCHITECTURE", N.emeraldBg, N.emeraldDark, 146, 26);
  b2.text(48, 72, "Tái cấu trúc màn hình & phân phối tính năng hợp lý", {
    w: 980,
    size: 30,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
  });
  b2.text(48, 114, "Giải quyết dứt điểm tình trạng dàn trải 11 mục sidebar, lặp danh sách thẻ trong thư mục và màn hình rối mắt.", {
    w: 980,
    size: 14,
    color: N.muted,
  });

  // Left: BEFORE (Problems)
  b2.neuCard(48, 166, 620, 744, { r: 24 });
  b2.badge(76, 194, "TRƯỚC ĐÂY · VẤN ĐỀ UX", N.roseBg, N.rose, 178, 28);
  b2.text(76, 236, "Vì sao giao diện cũ rối & khó dùng?", { w: 560, size: 20, weight: 800, font: "Montserrat", color: N.ink });
  const problems = [
    ["1. Sidebar nhồi 11 mục ngang hàng", "Trang chủ, Thư viện, Ôn tập, Lớp học, Live Quiz, Tiến độ, Manga, Video, Bài đăng, Ví, Quản trị dàn dọc không phân tầng."],
    ["2. Lặp danh sách thẻ vô lý ở Thư mục", "Đang mở thư mục N3 đã có danh sách đề/thẻ ở trên, phía dưới lại đổ thêm toàn bộ học phần bên ngoài gây nhiễu."],
    ["3. Trang chủ bị trùng vai trò với Thư viện", "Trang chủ hiển thị lại nguyên lưới học phần thay vì tập trung vào 1 việc duy nhất: 'Hôm nay cần học gì tiếp?'."],
    ["4. Màn hình học/thi bị sidebar chiếm chỗ", "Khi đang lật Flashcard hoặc làm bài thi JLPT, thanh menu trái vẫn mở làm phân tâm và bóp hẹp khu vực đọc."],
    ["5. Card quá nhiều nút & thiếu phân cấp bóng", "Mỗi thẻ có viền xám phẳng lì + 3–4 nút ngang nhau, mắt người dùng không biết đâu là hành động chính."],
  ];
  problems.forEach(([t, d], i) => {
    const py = 286 + i * 116;
    b2.neuInset(76, py, 564, 98, { r: 16 });
    b2.text(98, py + 16, t, { w: 520, size: 14, weight: 800, color: N.rose });
    b2.text(98, py + 42, d, { w: 520, size: 12.5, color: N.ink2 });
  });

  // Right: AFTER (5 Pillars Solution)
  b2.neuCard(704, 166, 688, 744, { r: 24 });
  b2.badge(732, 194, "SAU KHI TỐI ƯU · 5 TRỤ CỘT + FOCUS MODE", N.emeraldBg, N.emeraldDark, 290, 28);
  b2.text(732, 236, "Kiến trúc mới tinh gọn & mạch lạc", { w: 620, size: 20, weight: 800, font: "Montserrat", color: N.ink });
  const solutions = [
    ["1. Auth Sliding Card (CodePen YzyaRPN)", "1 khung duy nhất trượt mượt Đăng nhập ↔ Đăng ký + Google OAuth + bước nhập 6 ô OTP tách bạch ngay trong thẻ."],
    ["2. Nhóm Học tập chính (5 mục Sidebar gọn)", "Trang chủ (Tiếp tục học + Streak) · Thư viện (Học phần | Thư mục) · Ôn tập SRS · Lớp học LMS · Live Quiz."],
    ["3. Thư mục Tập trung (Zero Duplication)", "Mở Thư mục N3 chỉ hiện đúng học liệu của N3 + bộ lọc Flashcard/Quiz. Bỏ hoàn toàn danh sách thừa bên dưới."],
    ["4. Gom Ngữ cảnh & Tiện ích hợp lý", "Gộp Truyện Manga OCR + Video phụ đề thành 1 khu 'Truyện & Video'; ghim 'Hồ sơ & Ví SePay' + 'Quản trị' xuống chân sidebar."],
    ["5. Focus Mode tự thu gọn Sidebar", "Màn hình Flashcard 3D, Phòng thi JLPT và Live Quiz Arena tự ẩn sidebar, dành 100% không gian cho nội dung học & thi."],
  ];
  solutions.forEach(([t, d], i) => {
    const sy = 286 + i * 116;
    b2.neuCard(732, sy, 632, 98, { fill: N.bg, r: 16 });
    b2.circle(750, sy + 28, 36, { fill: N.primarySoft });
    b2.text(750, sy + 37, String(i + 1), { w: 36, size: 15, weight: 800, font: "Montserrat", color: N.primary, align: "center" });
    b2.text(800, sy + 16, t, { w: 546, size: 14, weight: 800, color: N.ink });
    b2.text(800, sy + 42, d, { w: 546, size: 12.5, color: N.muted });
  });
}

// ── PAGE 1: AUTH SCREENS (Faithful to CodePen ricardoolivaalonso/pen/YzyaRPN) ──

function drawAuthBackdrop(b, caption) {
  // Subtle ambient neumorphic rings on the #ECF0F3 full-bleed canvas
  b.circle(-160, -140, 420, { name: "BgOrbTL", fill: N.bg, shadows: SHADOW.insetDeep(), opacity: 0.65 });
  b.circle(1180, 620, 440, { name: "BgOrbBR", fill: N.bg, shadows: SHADOW.insetDeep(), opacity: 0.65 });
  // Brand pill top-left
  b.rect(48, 34, 38, 38, { gradient: linGrad(N.primary, N.primaryDeep), r: 12, shadows: SHADOW.primaryBtn() });
  b.text(48, 42, "H", { w: 38, size: 19, weight: 900, font: "Montserrat", color: N.white, align: "center" });
  b.text(98, 42, "HQuizlet", { size: 18, weight: 800, font: "Montserrat", color: N.ink });
  b.badge(1148, 38, caption, N.primarySoft, N.primary, 244, 28);
}

export function buildAuthPage(pb) {
  // ── 01a: SIGN IN (Switch panel on RIGHT, Form on LEFT — YzyaRPN state 1) ──
  const a1 = pb.board("01a · Auth — Đăng nhập (CodePen YzyaRPN)", 80, 80, 1440, 900, N.bg);
  drawAuthBackdrop(a1, "YzyaRPN · Trạng thái 1: Đăng nhập");

  // Main 1000x600 floating Neumorphic Card (centered at x=220, y=150)
  const main1 = a1.clipFrame(220, 150, 1000, 600, {
    name: "MainAuthCard_1000x600",
    fill: N.bg,
    r: 18,
    shadows: SHADOW.mainCard(),
  });

  // LEFT 600px: Sign In Form (.b-container)
  main1.text(0, 64, "Đăng nhập HQuizlet", {
    w: 600,
    size: 30,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
    align: "center",
  });

  // Prominent Soft-UI Google OAuth Button + Social quick circle row
  main1.neuButton(125, 126, 350, 48, "Tiếp tục với Google", "google");

  // Subtle divider "hoặc dùng tài khoản email" (single-line centered)
  main1.rect(125, 200, 78, 1, { fill: N.shadowDark, r: 0 });
  main1.text(208, 192, "hoặc dùng tài khoản email", { w: 184, size: 12, color: N.hint, align: "center" });
  main1.rect(397, 200, 78, 1, { fill: N.shadowDark, r: 0 });

  // Exact YzyaRPN inset pill inputs (350 x 46)
  main1.neuInput(125, 230, 350, 48, "Email của bạn", { icon: "✉️", value: "nh2515901@gmail.com", r: 24 });
  main1.neuInput(125, 296, 350, 48, "Mật khẩu", { icon: "🔒", value: "••••••••••••", r: 24 });

  // Forgot password link (underlined, exact YzyaRPN touch)
  main1.text(0, 370, "Quên mật khẩu của bạn?", { w: 600, size: 13, weight: 600, color: N.ink2, align: "center" });
  main1.rect(226, 391, 148, 1, { fill: N.hint, r: 0 });

  // Signature #4B70E2 Pill CTA Button (200x52, radius 26)
  main1.neuButton(200, 434, 200, 52, "ĐĂNG NHẬP", "primary", { size: 14, ls: 1.2 });
  main1.text(0, 514, "Bảo mật bằng Google OAuth2 & Xác thực Email OTP", {
    w: 600,
    size: 11.5,
    color: N.hint,
    align: "center",
  });

  // RIGHT 400px: Sliding Switch Panel (.switch) with clipped .switch__circle orbs!
  const sw1 = main1.clipFrame(600, 0, 400, 600, {
    name: "SwitchPanel_Right",
    fill: N.bg,
    r: [0, 18, 18, 0],
    shadows: SHADOW.switchPanel(),
  });
  // Exact YzyaRPN decorative inset circles!
  sw1.circle(-180, 350, 440, { name: "switch__circle", fill: N.bg, shadows: SHADOW.insetDeep() });
  sw1.circle(190, -130, 300, { name: "switch__circle--t", fill: N.bg, shadows: SHADOW.insetDeep() });

  sw1.text(36, 178, "Xin chào bạn mới!", {
    w: 328,
    size: 30,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
    align: "center",
  });
  sw1.text(44, 238, "Tạo tài khoản miễn phí để học Flashcard thông minh, luyện đề JLPT và tham gia lớp học cùng bạn bè.", {
    w: 312,
    size: 13.5,
    lineHeight: 1.65,
    color: N.muted,
    align: "center",
  });
  sw1.neuButton(106, 352, 188, 52, "ĐĂNG KÝ", "primary", { size: 14, ls: 1.2 });
  sw1.text(44, 428, "← Trượt sang trái để mở biểu mẫu Đăng ký", {
    w: 312,
    size: 11,
    color: N.hint,
    align: "center",
  });

  // ── 01b: SIGN UP STEP 1 (Switch panel slid to LEFT — YzyaRPN state 2) ──
  const a2 = pb.board("01b · Auth — Đăng ký Bước 1 (Slide Left · YzyaRPN)", 1620, 80, 1440, 900, N.bg);
  drawAuthBackdrop(a2, "YzyaRPN · Trạng thái 2: Đăng ký");

  const main2 = a2.clipFrame(220, 150, 1000, 600, {
    name: "MainAuthCard_SignUp",
    fill: N.bg,
    r: 18,
    shadows: SHADOW.mainCard(),
  });

  // LEFT 400px: Sliding Switch Panel (.switch slid to left: 0)
  const sw2 = main2.clipFrame(0, 0, 400, 600, {
    name: "SwitchPanel_Left",
    fill: N.bg,
    r: [18, 0, 0, 18],
    shadows: SHADOW.switchPanel(),
  });
  sw2.circle(-160, 360, 440, { name: "switch__circle", fill: N.bg, shadows: SHADOW.insetDeep() });
  sw2.circle(210, -130, 300, { name: "switch__circle--t", fill: N.bg, shadows: SHADOW.insetDeep() });

  sw2.text(36, 178, "Chào mừng trở lại!", {
    w: 328,
    size: 30,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
    align: "center",
  });
  sw2.text(44, 238, "Đã có tài khoản HQuizlet? Đăng nhập ngay để tiếp tục chuỗi ngày học và bộ thẻ của bạn.", {
    w: 312,
    size: 13.5,
    lineHeight: 1.65,
    color: N.muted,
    align: "center",
  });
  sw2.neuButton(106, 352, 188, 52, "ĐĂNG NHẬP", "primary", { size: 14, ls: 1.2 });

  // RIGHT 600px: Create Account Form (Step 1 of 2)
  main2.text(400, 44, "Tạo tài khoản mới", {
    w: 600,
    size: 28,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
    align: "center",
  });
  main2.neuButton(525, 96, 350, 44, "Đăng ký nhanh bằng Google", "google");
  main2.text(400, 154, "hoặc điền thông tin để nhận mã xác thực email", {
    w: 600,
    size: 12,
    color: N.hint,
    align: "center",
  });

  // Role Selector Segmented Soft Pill (Student / Teacher)
  main2.segmented(546, 184, ["🎓 Học sinh", "👩‍🏫 Giáo viên"], 0, 150, 40);

  // Inset inputs
  main2.neuInput(525, 240, 350, 44, "Họ và tên hiển thị", { icon: "👤", value: "Nguyễn Minh Hùng", r: 22 });
  main2.neuInput(525, 298, 350, 44, "Địa chỉ Email", { icon: "✉️", value: "nh2515901@gmail.com", r: 22 });
  main2.neuInput(525, 356, 350, 44, "Mật khẩu (tối thiểu 8 ký tự)", { icon: "🔒", value: "••••••••••••", r: 22 });

  // Primary CTA
  main2.neuButton(575, 428, 250, 52, "GỬI MÃ XÁC THỰC →", "primary", { size: 13.5, ls: 0.9 });
  main2.text(400, 502, "Bước 1/2 · Mã OTP 6 chữ số sẽ được gửi qua Email trước khi tạo tài khoản", {
    w: 600,
    size: 11.5,
    color: N.muted,
    align: "center",
  });

  // ── 01c: SIGN UP STEP 2 — EMAIL OTP 6 DIGITS (YzyaRPN) ────────────────
  const a3 = pb.board("01c · Auth — Đăng ký Bước 2: Mã OTP 6 số", 3160, 80, 1440, 900, N.bg);
  drawAuthBackdrop(a3, "YzyaRPN · Bước 2: Xác thực OTP");

  const main3 = a3.clipFrame(220, 150, 1000, 600, {
    name: "MainAuthCard_OTP",
    fill: N.bg,
    r: 18,
    shadows: SHADOW.mainCard(),
  });

  // LEFT 400px: Switch Panel showing 2-step progress cleanly
  const sw3 = main3.clipFrame(0, 0, 400, 600, {
    name: "SwitchPanel_OTPStepper",
    fill: N.bg,
    r: [18, 0, 0, 18],
    shadows: SHADOW.switchPanel(),
  });
  sw3.circle(-160, 360, 440, { fill: N.bg, shadows: SHADOW.insetDeep() });
  sw3.circle(210, -130, 300, { fill: N.bg, shadows: SHADOW.insetDeep() });

  sw3.badge(128, 124, "BƯỚC 2 / 2", N.emeraldBg, N.emeraldDark, 144, 28);
  sw3.text(36, 170, "Xác thực Email", {
    w: 328,
    size: 28,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
    align: "center",
  });
  sw3.text(44, 216, "Bảo vệ tài khoản của bạn bằng mã xác thực dùng 1 lần gửi trực tiếp về hộp thư.", {
    w: 312,
    size: 13,
    lineHeight: 1.6,
    color: N.muted,
    align: "center",
  });

  // Vertical Stepper pills inside Left Switch panel
  sw3.neuCard(56, 296, 288, 52, { r: 16 });
  sw3.circle(70, 308, 28, { fill: N.emeraldBg });
  sw3.text(70, 315, "✓", { w: 28, size: 13, weight: 800, color: N.emeraldDark, align: "center" });
  sw3.text(110, 313, "1. Nhập thông tin tài khoản", { w: 220, size: 13, weight: 700, color: N.emeraldDark });

  sw3.neuInset(56, 364, 288, 56, { r: 16 });
  sw3.circle(70, 378, 28, { fill: N.primary });
  sw3.text(70, 385, "2", { w: 28, size: 13, weight: 800, color: N.white, align: "center" });
  sw3.text(110, 383, "2. Nhập mã OTP 6 chữ số", { w: 220, size: 13, weight: 800, color: N.primary });

  sw3.neuButton(106, 464, 188, 44, "← Đổi email khác", "soft", { size: 12.5 });

  // RIGHT 600px: 6-digit OTP Entry
  main3.circle(668, 56, 64, { fill: N.bg, shadows: SHADOW.card() });
  main3.text(668, 74, "✉️", { w: 64, size: 24, align: "center" });

  main3.text(400, 140, "Nhập mã xác thực 6 số", {
    w: 600,
    size: 26,
    weight: 800,
    font: "Montserrat",
    color: N.ink,
    align: "center",
  });
  main3.text(440, 182, "Chúng tôi vừa gửi mã OTP đến địa chỉ:", { w: 520, size: 13, color: N.muted, align: "center" });
  main3.badge(584, 212, "nh2515901@gmail.com", N.primarySoft, N.primary, 232, 30);

  // 6 Tactile Inset OTP Boxes
  ["4", "8", "2", "9", "1", "5"].forEach((d, idx) => {
    const ox = 472 + idx * 78;
    main3.neuInset(ox, 276, 64, 74, { name: `OTP_${idx + 1}`, r: 16 });
    if (idx === 5) {
      main3.rect(ox, 276, 64, 74, { r: 16, stroke: N.primary, sw: 2 });
    }
    main3.text(ox, 298, d, { w: 64, size: 26, weight: 800, font: "Montserrat", color: N.ink, align: "center" });
  });

  main3.text(440, 374, "Chưa nhận được mã? Gửi lại sau 00:42 · Kiểm tra thêm thư mục Spam", {
    w: 520,
    size: 12,
    color: N.muted,
    align: "center",
  });

  main3.neuButton(550, 424, 300, 52, "XÁC NHẬN & TẠO TÀI KHOẢN", "primary", { size: 13.5, ls: 0.8 });
  main3.text(440, 498, "Mã có hiệu lực trong 10 phút · Tối đa 5 lần nhập sai", {
    w: 520,
    size: 11.5,
    color: N.hint,
    align: "center",
  });
}
