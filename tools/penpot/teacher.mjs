export const teacherPage = "ac62a780-cc19-48a5-8aa0-1518443b3205";
export const teacherTitle = "05 · Giáo viên & phân quyền";

export function drawTeacher(pb, T) {
  const {
    primary: blue,
    accent: tint,
    text: ink,
    white,
    border,
    emerald: green,
    emeraldBg: mint,
    rose,
    roseBg: pink,
  } = T;
  const gray = "#596682";
  const titles = [
    "Hôm nay",
    "Thành viên",
    "Vai trò và quyền",
    "Quyền hệ thống",
  ];
  for (const [i, title] of titles.entries()) {
    const admin = i === 3;
    const b = pb.board(
      17 + i + " · " + title,
      80 + 1560 * (i % 2),
      80 + 1080 * Math.floor(i / 2),
      1440,
      960,
    );
    const box = (
      x,
      y,
      w,
      h,
      fill = white,
      r = 14,
      stroke = border,
      name = "Panel",
    ) => b.rect(x, y, w, h, { fill, r, stroke, name });
    const txt = (x, y, s, size = 14, color = ink, weight = 500, w) =>
      b.text(x, y, s, {
        size,
        color,
        weight,
        w: w ?? Math.ceil(s.length * size * 0.76 + 16),
      });
    const head = (x, y, s) => txt(x, y, s, 19, ink, 700);
    const sub = (x, y, s) => txt(x, y, s, 13, gray);
    const btn = (x, y, w, s, active = true) =>
      b.button(
        x,
        y,
        w,
        44,
        s,
        active ? blue : white,
        active ? white : blue,
        active ? "" : border,
      );
    const chip = (x, y, s, w = 100, bg = tint, fg = blue) =>
      b.badge(x, y, s, bg, fg, w);
    const line = (x, y, w) => box(x, y, w, 1, border, 0, "", "Divider");
    const avatar = (x, y, s, bg = tint, fg = blue) =>
      b.button(x, y, 40, 40, s, bg, fg);
    box(0, 0, 236, 960, white, 0);
    avatar(24, 24, "HQ", blue, white);
    txt(76, 30, "HQuizlet", 21, ink, 800);
    txt(26, 109, admin ? "QUẢN TRỊ" : "GIẢNG DẠY", 12, gray, 700);
    (admin
      ? ["Tổng quan", "Người dùng", "Phân quyền", "Nhật ký"]
      : ["Hôm nay", "Lớp học", "Bài tập", "Thư viện", "Báo cáo"]
    ).forEach((s, j) => {
      const on = j === (admin ? 2 : i ? 1 : 0),
        y = 140 + j * 52;
      if (on) box(14, y, 208, 44, tint, 10, "");
      txt(30, y + 13, ["◫", "▤", "☷", "▥", "▦"][j], 16, on ? blue : gray);
      txt(62, y + 12, s, 15, on ? blue : ink, on ? 700 : 500);
    });
    if (!admin) {
      line(24, 430, 188);
      txt(26, 460, "LỚP CỦA TÔI", 12, gray, 700);
      ["JLPT N3 · 01", "JLPT N4 · 02", "Kaiwa · A1"].forEach((s, j) => {
        box(28, 511 + j * 46, 10, 10, [blue, green, T.violet][j], 4, "");
        txt(50, 506 + j * 46, s, 14, j === 0 && i ? blue : ink, 600);
      });
    }
    line(24, 854, 188);
    avatar(24, 882, admin ? "QT" : "MA");
    txt(76, 881, admin ? "Quản trị viên" : "Trần Minh Anh", 14, ink, 700);
    sub(76, 905, admin ? "Hệ thống" : "Giáo viên");
    sub(
      280,
      38,
      admin
        ? "Quản trị    /    Phân quyền"
        : i
          ? "Lớp học    /    JLPT N3 · 01    /    Phân quyền"
          : "Không gian giáo viên    /    Thứ tư, 30 tháng 12",
    );
    txt(
      280,
      78,
      admin
        ? "Phân quyền hệ thống"
        : i
          ? "Phân quyền lớp JLPT N3 · 01"
          : "Chào cô Minh Anh!",
      30,
      ink,
      800,
    );
    if (!i) {
      btn(1064, 78, 132, "+ Tạo lớp", false);
      btn(1212, 78, 180, "+ Giao bài tập");
      sub(280, 129, "Có 12 bài cần chấm và 3 yêu cầu tham gia lớp.");
      [
        ["Bài cần chấm", "12", "Chấm bài  →", blue, tint],
        ["Yêu cầu vào lớp", "03", "Duyệt yêu cầu  →", T.violet, T.violetBg],
        ["Học viên đang học", "86", "Xem báo cáo  →", green, mint],
      ].forEach(([s, n, a, c, bg], j) => {
        const x = 280 + 378 * j;
        box(x, 180, 356, 132);
        txt(x + 24, 202, s, 15, gray, 600);
        txt(x + 24, 240, n, 34, ink, 800);
        b.button(x + 158, 242, 174, 42, a, bg, c);
      });
      head(280, 360, "Lớp đang dạy");
      head(1048, 360, "Lịch hôm nay");
      box(1048, 408, 344, 476);
      [
        ["08:00", "Ôn tập Kanji", "JLPT N4 · 02", "Đã kết thúc"],
        ["15:30", "Luyện đọc hiểu", "JLPT N3 · 01", "Mở lớp trực tiếp"],
        ["20:00", "Hạn nộp bài hội thoại", "Kaiwa · A1", "Xem bài tập"],
      ].forEach(([t, s, l, a], j) => {
        const y = 436 + j * 150;
        txt(1072, y, t, 14, j ? blue : gray, 700);
        txt(1140, y, s, 15, ink, 700);
        sub(1140, y + 28, l);
        chip(1140, y + 62, a, 148, j ? tint : T.muted, j ? blue : gray);
        if (j < 2) line(1072, y + 118, 296);
      });
      [
        ["JLPT N3 · 01", "Đọc hiểu tuần 8", 24, 32, blue],
        ["JLPT N4 · 02", "Kanji cơ bản", 27, 30, green],
        ["Kaiwa · A1", "Hội thoại", 12, 24, T.violet],
      ].forEach(([l, s, n, m, c], j) => {
        const y = 408 + j * 166;
        box(280, y, 744, 144);
        avatar(304, y + 22, ["N3", "N4", "A1"][j], c, white);
        head(360, y + 20, l);
        sub(360, y + 49, m + " học viên");
        btn(700, y + 22, 144, "Phân quyền", false);
        btn(858, y + 22, 142, "Vào lớp");
        sub(304, y + 96, s + "   ·   " + n + "/" + m + " đã nộp");
        box(620, y + 101, 380, 8, T.muted, 4, "");
        box(620, y + 101, (380 * n) / m, 8, c, 4, "", "Tiến độ");
      });
      continue;
    }
    if (!admin) {
      ["Thành viên (32)", "Vai trò và quyền (5)"].forEach((s, j) =>
        txt(282 + j * 184, 151, s, 15, i === j + 1 ? blue : gray, 700),
      );
      line(280, 190, 1112);
      box(280 + 184 * (i - 1), 188, 156, 3, blue, 1, "");
    } else
      sub(
        280,
        134,
        "Quyền áp dụng trên toàn hệ thống. Để thay đổi quyền trong một lớp, hãy mở lớp đó.",
      );
    if (i === 2) {
      btn(1212, 78, 180, "+ Tạo vai trò");
      box(280, 218, 316, 682);
      head(304, 244, "Vai trò trong lớp");
      ["Chủ lớp", "Giáo viên", "Trợ giảng", "Học viên", "Nhóm trưởng"].forEach(
        (s, j) => {
          const y = 296 + j * 90;
          if (j === 2) box(296, y, 284, 76, tint, 10, blue);
          txt(312, y + 12, s, 15, j === 2 ? blue : ink, 700);
          sub(312, y + 40, [1, 1, 2, 28, 4][j] + " thành viên");
          if ([0, 1, 3].includes(j))
            chip(464, y + 12, "Mặc định", 96, T.muted, gray);
        },
      );
      sub(304, 808, "Vai trò mặc định chỉ có thể xem.");
      sub(304, 834, "Tạo vai trò mới để tùy chỉnh.");
      box(620, 218, 772, 682);
      head(648, 244, "Chỉnh sửa vai trò");
      txt(648, 296, "Tên vai trò", 13, gray, 600);
      txt(904, 296, "Mô tả", 13, gray, 600);
      box(648, 322, 240, 46);
      box(904, 322, 460, 46);
      txt(664, 335, "Trợ giảng");
      txt(920, 335, "Hỗ trợ giao bài và chấm bài trong lớp");
      sub(
        648,
        396,
        "Không cấp vẫn cho phép nhận quyền từ vai trò khác. Từ chối luôn được ưu tiên.",
      );
      ["Quyền", "Không cấp", "Cho phép", "Từ chối"].forEach((s, j) =>
        txt([648, 976, 1124, 1274][j], 454, s, 13, gray, 700),
      );
      [
        "Xem bài nộp",
        "Chấm bài",
        "Tạo bài tập",
        "Xóa bài tập",
        "Quản lý thành viên",
      ].forEach((s, j) => {
        const y = 494 + j * 54;
        line(648, y, 716);
        txt(648, y + 16, s);
        [1010, 1156, 1296].forEach((x, k) => {
          const on = k === [1, 1, 0, 2, 0][j],
            c = k === 2 ? rose : blue;
          box(x, y + 16, 20, 20, white, 10, on ? c : "#abb5cb", "Radio");
          if (on) box(x + 5, y + 21, 10, 10, c, 5, "");
        });
      });
      txt(648, 816, "Áp dụng cho 2 trợ giảng", 14, T.primaryDark, 700);
      btn(1084, 804, 100, "Hủy", false);
      btn(1200, 804, 164, "Lưu thay đổi");
      continue;
    }
    box(280, 218, 594, 682);
    box(898, 218, 494, 682);
    head(304, 244, admin ? "Tài khoản" : "Thành viên lớp");
    box(304, 292, 352, 46, T.bg, 10);
    sub(320, 306, "Tìm theo tên hoặc email");
    btn(668, 292, 182, "Mọi vai trò   ▾", false);
    const names = [
      "Nguyễn Thu Hà",
      "Lê Đức Minh",
      "Phạm Ngọc Lan",
      "Vũ Hoàng Nam",
      "Đỗ Thanh Mai",
      "Bùi Gia Huy",
    ];
    names.forEach((n, j) => {
      const y = 360 + j * 76;
      if (!j) box(296, y, 562, 70, tint, 10, blue);
      avatar(
        312,
        y + 15,
        ["TH", "ĐM", "NL", "HN", "TM", "GH"][j],
        j ? T.muted : white,
      );
      txt(368, y + 12, n, 15, ink, 700);
      sub(
        368,
        y + 38,
        ["ha", "minh", "lan", "nam", "mai", "huy"][j] + "@example.com",
      );
      chip(
        694,
        y + 22,
        j === 1 ? "Giáo viên" : j === 3 && !admin ? "Trợ giảng" : "Học viên",
        140,
        j === 1 ? mint : white,
        j === 1 ? green : gray,
      );
    });
    sub(
      304,
      854,
      admin ? "1–6 trong 1.284 tài khoản" : "1–6 trong 32 thành viên",
    );
    txt(696, 850, "‹     1     2     3     ›", 15, blue, 700);
    head(924, 244, "Gán vai trò");
    chip(
      1212,
      244,
      admin ? "Toàn hệ thống" : "Chỉ lớp này",
      152,
      admin ? pink : mint,
      admin ? rose : green,
    );
    txt(924, 294, names[0], 17, ink, 700);
    sub(924, 322, "ha@example.com");
    const roles = admin
      ? ["Học viên", "Giáo viên", "Quản trị viên"]
      : ["Học viên", "Trợ giảng", "Giáo viên"];
    roles.forEach((s, j) => {
      const y = 368 + 76 * j;
      box(924, y, 442, 66, j === 1 ? tint : white, 10, j === 1 ? blue : border);
      box(
        940,
        y + 22,
        22,
        22,
        j < 2 ? blue : white,
        5,
        j < 2 ? blue : border,
        "Checkbox",
      );
      if (j < 2) txt(944, y + 22, "✓", 15, white, 700);
      txt(978, y + 9, s, 14, ink, 700);
      sub(
        978,
        y + 34,
        (admin
          ? [
              "Học và làm bài",
              "Tạo và quản lý lớp học",
              "Quản lý người dùng và hệ thống",
            ]
          : [
              "Xem học liệu và nộp bài",
              "Xem bài nộp và chấm bài",
              "Quản lý nội dung và thành viên",
            ])[j],
      );
      if (j === 0) chip(1246, y + 9, "Hiện có", 100, T.muted, gray);
    });
    box(924, 616, 442, 142, admin ? pink : mint, 12, "");
    txt(944, 636, "Sau khi lưu   ·   + " + roles[1], 15, ink, 700);
    txt(
      944,
      672,
      admin
        ? "Hà có thể tạo lớp trên nền tảng."
        : "Hà có thể xem và chấm bài của cả lớp.",
      14,
    );
    txt(
      944,
      708,
      admin
        ? "Quyền học viên được giữ nguyên."
        : "Xem tất cả quyền có hiệu lực   ›",
      14,
      admin ? rose : green,
      700,
    );
    line(924, 788, 442);
    btn(924, 816, 124, "Hủy", false);
    btn(1064, 816, 302, "Xác nhận gán vai trò");
  }
}
