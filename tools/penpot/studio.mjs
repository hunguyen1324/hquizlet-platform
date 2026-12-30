import { randomUUID } from "node:crypto";
import {
  BASE,
  EMAIL,
  PASSWORD,
  rpcJson,
  PageBuilder,
  updateFile,
  tmap,
  tu,
  tk,
} from "./builder.mjs";

const pages = [
  ["Bắt đầu", "Đăng nhập|Tạo tài khoản|Xác thực email|Quên mật khẩu"],
  [
    "Khám phá",
    "Trang chủ|Tìm kiếm|Thư viện|Thư mục|JLPT N3|Từ vựng bài 12|Tạo học phần|Nhập từ tệp|Mở khóa học phần",
  ],
  [
    "Luyện tập",
    "Ôn tập hôm nay|Thẻ ghi nhớ|Luyện viết|Ghép thẻ|Thiết lập bài thi|Thi thử JLPT|Kết quả bài thi|Tiến độ cá nhân|Lịch sử làm bài",
  ],
  [
    "Học qua ngữ cảnh",
    "Tra cứu Kanji|Mạng liên tưởng|Sổ từ vựng|Tủ truyện|Đọc truyện|Kho video|Học qua video|Lưu từ mới",
  ],
  [
    "Lớp học",
    "Lớp của tôi|Tham gia lớp|JLPT N3 · Sáng|Bảng tin|Tài liệu|Bài tập của tôi|Nộp bài|Điểm của tôi",
  ],
  [
    "Giảng dạy",
    "Hôm nay|Tạo lớp|Giao bài tập|Bài cần chấm|Chấm bài|Báo cáo lớp|Cần hỗ trợ|Thành viên|Gán vai trò|Vai trò và quyền|Tạo vai trò",
  ],
  [
    "Đấu trực tiếp",
    "Phòng chơi|Tạo phòng|Phòng chờ|Nhập mã phòng|Màn hình chủ phòng|Trả lời nhanh|Bảng xếp hạng",
  ],
  [
    "Tài khoản",
    "Hồ sơ cá nhân|Thông báo|Ví của tôi|Nạp tiền|Chờ thanh toán|Lịch sử giao dịch",
  ],
  [
    "Quản trị",
    "Tổng quan|Người dùng|Quyền hệ thống|Vai trò hệ thống|Nội dung|Quản lý lớp|Thanh toán|Nhật ký|Tình trạng dịch vụ",
  ],
].map(([name, list]) => [name, list.split("|")]);
const ink = "#112F32",
  green = "#096B58",
  light = "#DAF3E9",
  gray = "#52696D",
  paper = "#F5F7F4",
  white = "#FFFFFF",
  edge = "#DFE7E3",
  lime = "#D6F590",
  peach = "#FFE3D0",
  red = "#9E4226",
  lilac = "#EAE5FF",
  purple = "#554399";
const names = [
  "Nguyễn Thu Hà",
  "Lê Đức Minh",
  "Bùi Gia Huy",
  "Phạm Ngọc Lan",
  "Vũ Hoàng Nam",
];
const sets = [
  "Động từ trong công việc",
  "Kanji về thiên nhiên",
  "Mẫu câu giao tiếp",
  "Hành trình đến Kyoto",
  "Ngữ pháp thường gặp",
  "Đọc hiểu báo chí",
];
const classes = [
  "JLPT N3 · Sáng",
  "Kaiwa cuối tuần",
  "N4 căn bản",
  "N2 luyện đề",
  "Kanji mỗi ngày",
  "Tiếng Nhật du lịch",
];
const tasks = [
  "Đọc hiểu bài 12",
  "Viết đoạn tự giới thiệu",
  "Ôn tập Kanji tuần 4",
  "Nghe hội thoại",
  "Từ vựng nơi làm việc",
];
function render(pb, p, i) {
  const title = pages[p][1][i],
    id = p + "." + i;
  const b = pb.board(
    String(i + 1).padStart(2, "0") + " · " + title,
    80 + 1560 * (i % 3),
    80 + 1080 * Math.floor(i / 3),
    1440,
    960,
    paper,
  );
  const box = (x, y, w, h, fill = white, r = 18, stroke = "", name = "Khối") =>
    b.rect(x, y, w, h, { fill, r, stroke, name });
  const text = (
    x,
    y,
    s,
    z = 15,
    c = ink,
    v = 500,
    w = 1408 - x,
    align = "left",
  ) =>
    b.text(x, y, s, {
      size: z,
      color: c,
      weight: v,
      w,
      align,
      h: Math.ceil(z * 1.4),
    });
  const label = (x, y, s) => text(x, y, s, 14, gray);
  const h = (x, y, s) => text(x, y, s, 21, ink, 700);
  const center = (x, y, w, s, z = 15, c = ink, v = 600) =>
    text(x, y, s, z, c, v, w, "center");
  const pill = (x, y, w, s, bg = light, fg = green, height = 30) => {
    box(x, y, w, height, bg, height / 2, "", s);
    center(x, y + (height - 18) / 2, w, s, 13, fg, 700);
  };
  const btn = (x, y, w, s, alt = false) =>
    pill(x, y, w, s, alt ? light : green, alt ? green : white, 48);
  const card = (x, y, w, a) => box(x, y, w, a, white, 20, edge);
  const line = (x, y, w) => box(x, y, w, 1, edge, 0);
  const bar = (x, y, w, f, c = green) => {
    box(x, y, w, 8, edge, 4);
    box(x, y, w * f, 8, c, 4);
  };
  const field = (x, y, w, a, s) => {
    text(x, y, a, 14, ink, 600);
    box(x, y + 28, w, 54, paper, 12, edge);
    text(x + 18, y + 44, s, 15, gray);
  };
  const badge = (x, y, s, j = 0) =>
    pill(
      x,
      y,
      44,
      s,
      [light, peach, lilac][j % 3],
      [green, red, purple][j % 3],
      44,
    );
  const logo = (x, y) => {
    box(x, y, 38, 38, green, 12);
    box(x + 9, y + 9, 8, 20, lime, 3);
    box(x + 21, y + 9, 8, 14, white, 3);
    text(x + 50, y + 3, "HQuizlet", 23, ink, 800);
  };
  // Abstract landscape built from editable shapes
  function art(x, y, w, a, j = 0) {
    const [sky, sun, far, near] = [
      [light, "#FFA578", "#8BC7AC", green],
      [peach, "#F27C50", "#EAA87C", "#A14E3F"],
      [lilac, "#F9BB79", "#ADA2E6", purple],
    ][j % 3];
    const r = (u, v, m, n, c, k) =>
      box(x + u * w, y + v * a, m * w, n * a, c, k, "", "Phong cảnh");
    r(0, 0, 1, 1, sky, 18);
    box(x + w * 0.65, y + a * 0.12, a * 0.35, a * 0.35, sun, a, "", "Mặt trời");
    r(0.08, 0.24, 0.24, 0.035, white, 8);
    r(0.19, 0.32, 0.23, 0.035, white, 8);
    for (let k = 0; k < 13; k++) {
      const ht = 0.18 + 0.39 * Math.exp(-((k - 4) ** 2) / 10);
      r(0.025 + k * 0.074, 0.94 - ht, 0.073, ht, far, 40);
    }
    for (let k = 0; k < 13; k++) {
      const ht = 0.11 + 0.27 * Math.exp(-((k - 10) ** 2) / 11);
      r(0.025 + k * 0.074, 0.94 - ht, 0.073, ht, near, 40);
    }
  }
  function form(rows, action, note = "", side = "") {
    card(288, 206, 696, 686);
    h(324, 242, side || "Thông tin chi tiết");
    rows.forEach(([a, s], k) => field(324, 306 + k * 108, 624, a, s));
    line(324, 788, 624);
    btn(324, 812, 134, "Quay lại", true);
    btn(692, 812, 256, action);
    art(1012, 206, 380, 210, p % 3);
    h(1016, 458, "Lưu ý");
    text(1016, 504, note, 16, gray, 500, 352);
  }
  function list(
    rows,
    cols,
    action,
    filter = "Tất cả",
    query = "Tìm kiếm",
    offset = 206,
  ) {
    card(288, offset, 1104, 900 - offset);
    box(316, offset + 26, 442, 48, paper, 12, edge);
    label(338, offset + 40, query + "…");
    btn(776, offset + 26, 190, filter + "    ↓", true);
    btn(1104, offset + 26, 256, action);
    const y = offset + 106;
    cols.forEach((s, k) => text([328, 754, 990, 1210][k], y, s, 13, gray, 700));
    rows.forEach((row, k) => {
      const [a, d, e, f, g] = row,
        yy = y + 40 + k * 88;
      line(316, yy, 1048);
      badge(328, yy + 21, String(k + 1).padStart(2, "0"), k);
      text(388, yy + 18, a, 16, ink, 700);
      label(388, yy + 46, d);
      text(754, yy + 31, e);
      pill(
        990,
        yy + 27,
        160,
        f,
        k === 1 ? peach : light,
        k === 1 ? red : green,
      );
      text(1210, yy + 30, g + "  →", 14, green, 700);
    });
  }
  function grid(items, action, filter, desc) {
    btn(1152, 98, 240, action);
    text(288, 190, filter, 15, green, 700);
    line(288, 228, 1104);
    box(288, 225, 104, 4, green, 2);
    items.forEach((s, k) => {
      const x = 288 + (k % 3) * 376,
        y = 258 + Math.floor(k / 3) * 330;
      card(x, y, 352, 304);
      art(x + 14, y + 14, 324, 130, k + Math.floor(k / 3));
      text(x + 22, y + 164, s, 18, ink, 700);
      label(x + 22, y + 202, desc[k] || desc[0]);
      text(x + 22, y + 254, "Mở chi tiết   →", 14, green, 700);
    });
  }
  function stats(values, caption, rows) {
    values.forEach(([s, n, d], k) => {
      const x = 288 + k * 376;
      box(x, 208, 352, 148, [ink, light, lilac][k]);
      text(x + 24, 230, s, 15, k ? ink : white, 600);
      text(x + 24, 270, n, 36, k ? ink : lime, 700);
      text(x + 24, 320, d, 13, k ? gray : white);
    });
    card(288, 384, 672, 508);
    h(320, 416, caption);
    const vals = [0.3, 0.56, 0.4, 0.76, 0.61, 0.95, 0.79];
    vals.forEach((v, k) => {
      const x = 332 + 86 * k;
      box(x, 502, 52, 284, paper, 14);
      box(x, 786 - 284 * v, 52, 284 * v, k === 5 ? green : "#91CCB6", 14);
      center(
        x,
        806,
        52,
        ["T2", "T3", "T4", "T5", "T6", "T7", "CN"][k],
        14,
        gray,
      );
    });
    card(984, 384, 408, 508);
    h(1012, 416, rows[0]);
    rows.slice(1).forEach(([s, n, f], k) => {
      const y = 492 + k * 92;
      text(1012, y, s);
      text(1290, y, n, 14, green, 700);
      bar(1012, y + 38, 350, f);
    });
  }
  function focus(kicker, question, answers, action, note) {
    card(288, 204, 1104, 690);
    pill(332, 242, 194, kicker);
    text(1230, 250, "08 / 20", 15, gray, 700);
    bar(332, 308, 1014, 0.4);
    center(336, 378, 1008, question, 34, ink, 700);
    center(336, 456, 1008, note, 16, gray);
    answers.forEach((s, k) => {
      const x = 356 + (k % 2) * 496,
        y = 532 + Math.floor(k / 2) * 98;
      box(x, y, 472, 80, k === 1 ? light : paper, 16, k === 1 ? green : edge);
      badge(x + 18, y + 18, "ABCD"[k], k);
      text(x + 84, y + 26, s, 18, ink, 600);
    });
    btn(1034, 794, 282, action);
    btn(356, 794, 168, "Bỏ qua", true);
  }
  if (!p) {
    box(0, 0, 1440, 960, white, 0);
    logo(92, 66);
    box(736, 32, 672, 896, ink, 30);
    pill(798, 96, 176, "HỌC TIẾNG NHẬT", lime, ink);
    text(798, 186, "Mỗi ngày một chút.", 46, white, 700);
    text(798, 254, "Tiến xa từng bước.", 46, lime, 700);
    art(792, 402, 558, 414, 0);
    text(92, 202, title, 36, ink, 700);
    label(
      92,
      272,
      [
        "Tiếp tục hành trình học của bạn.",
        "Bắt đầu với tài khoản miễn phí.",
        "Nhập 6 số đã gửi đến ha@example.com.",
        "Nhận liên kết đặt lại mật khẩu qua email.",
      ][i],
    );
    if (i === 2) {
      "42681–".split("").forEach((s, k) => {
        box(92 + k * 86, 350, 70, 80, paper, 14, k === 5 ? green : edge);
        center(92 + k * 86, 372, 70, s, 26);
      });
      label(92, 466, "Gửi lại mã sau 00:28");
    } else {
      field(92, 332, 510, "Email", "ha@example.com");
      if (i !== 3) field(92, 442, 510, "Mật khẩu", "••••••••••••");
      if (i === 1) field(92, 552, 510, "Họ và tên", "Nguyễn Thu Hà");
      if (!i) text(452, 548, "Quên mật khẩu?", 15, green, 700);
    }
    const y = [604, 674, 538, 466][i];
    btn(
      92,
      y,
      510,
      ["Đăng nhập", "Tạo tài khoản", "Xác thực", "Gửi liên kết"][i],
    );
    if (!i) btn(92, y + 68, 510, "Tiếp tục với Google", true);
    center(
      92,
      y + (!i ? 154 : 82),
      510,
      !i ? "Chưa có tài khoản?   Đăng ký" : "Quay lại đăng nhập",
      15,
      green,
    );
    return;
  }
  box(0, 0, 240, 960, white, 0);
  logo(26, 34);
  const admin = p === 8,
    teacher = p === 5;
  const nav = admin
    ? pages[8][1].filter((s) => s !== "Quyền hệ thống")
    : [
        "Trang chủ",
        "Thư viện",
        "Ôn tập",
        "Kanji & media",
        "Lớp học",
        "Giảng dạy",
        "Đấu trực tiếp",
        "Tài khoản",
      ];
  text(
    30,
    130,
    admin ? "QUẢN TRỊ" : teacher ? "GIÁO VIÊN" : "KHÔNG GIAN HỌC",
    12,
    gray,
    700,
  );
  nav.forEach((s, k) => {
    const on = admin
      ? k === (i === 2 ? 1 : i > 2 ? i - 1 : i)
      : k === (p === 1 && i > 1 ? 1 : p === 1 ? 0 : p);
    const y = 170 + k * 60;
    if (on) box(16, y, 208, 48, ink, 14);
    const c = on ? lime : green;
    if (k % 3 === 0)
      for (let a = 0; a < 4; a++)
        box(32 + (a % 2) * 10, y + 15 + Math.floor(a / 2) * 10, 8, 8, c, 2);
    if (k % 3 === 1) {
      box(32, y + 16, 18, 17, c, 4);
      box(32, y + 13, 9, 6, c, 2);
    }
    if (k % 3 === 2) {
      box(32, y + 15, 18, 18, c, 10);
      box(37, y + 20, 8, 8, on ? ink : white, 4);
    }
    text(66, y + 14, s, 15, on ? white : ink, on ? 700 : 500);
  });
  line(24, 842, 192);
  badge(24, 874, admin ? "QT" : teacher ? "MA" : "TH");
  text(
    80,
    874,
    admin ? "Quản trị viên" : teacher ? "Trần Minh Anh" : "Nguyễn Thu Hà",
    15,
    ink,
    700,
  );
  label(80, 900, admin ? "Hệ thống" : teacher ? "Giáo viên" : "Học viên");
  label(288, 46, "HQuizlet      /      " + pages[p][0]);
  pill(
    1180,
    38,
    212,
    admin ? "Hệ thống" : teacher ? "JLPT N3 · Sáng" : "Chuỗi học  •  12 ngày",
  );
  text(288, 98, id === "1.0" ? "Chào Hà, học tiếp nhé!" : title, 34, ink, 700);
  const words = ["Cuộc họp", "Kế hoạch", "Báo cáo", "Kinh nghiệm"];
  const progress = [
    "Kỹ năng",
    ["Từ vựng", "84%", 0.84],
    ["Ngữ pháp", "72%", 0.72],
    ["Đọc hiểu", "65%", 0.65],
    ["Nghe hiểu", "56%", 0.56],
  ];
  const lessons = (items = sets) =>
    items
      .slice(0, 5)
      .map((s, k) => [
        s,
        "Nguyễn Thu Hà",
        24 + k * 6 + " thuật ngữ",
        ["Đang học", "Chưa học", "Đã học"][k % 3],
        "Mở",
      ]);
  const columns = ["Học phần", "Quy mô", "Tiến độ", "Thao tác"];
  switch (id) {
    case "1.0":
    case "5.0":
    case "4.2": {
      box(288, 198, 1104, 298, ink, 24);
      art(940, 218, 432, 258);
      pill(
        324,
        232,
        176,
        teacher ? "CẦN XỬ LÝ" : p === 4 ? "BÀI TẬP SẮP HẠN" : "TIẾP TỤC HỌC",
        lime,
        ink,
      );
      text(
        324,
        292,
        teacher ? "12 bài đang chờ chấm" : p === 4 ? tasks[0] : sets[0],
        30,
        white,
        700,
      );
      text(
        324,
        348,
        teacher
          ? "JLPT N3 · Sáng    /    Đọc hiểu bài 12"
          : p === 4
            ? "Nộp trước 20:00 hôm nay"
            : "JLPT N3    /    Đã học 18 trong 24 từ",
        16,
        white,
      );
      pill(
        324,
        404,
        208,
        teacher ? "Chấm bài   →" : p === 4 ? "Mở bài tập   →" : "Học tiếp   →",
        lime,
        ink,
        50,
      );
      h(
        288,
        544,
        teacher ? "Lớp đang dạy" : p === 4 ? "Trong lớp" : "Học gần đây",
      );
      (teacher ? classes : p === 4 ? ["Bảng tin", "Tài liệu", "Bài tập"] : sets)
        .slice(0, 3)
        .forEach((s, k) => {
          const x = 288 + k * 376;
          card(x, 598, 352, 282);
          badge(
            x + 24,
            624,
            p === 4 ? ["01", "02", "03"][k] : ["N3", "N4", "N2"][k],
            k,
          );
          text(x + 24, 694, s, 18, ink, 700);
          label(
            x + 24,
            734,
            teacher
              ? [32, 18, 24][k] + " học viên"
              : p === 4
                ? ["2 thông báo mới", "8 tệp đã chia sẻ", "1 bài sắp đến hạn"][
                    k
                  ]
                : [18, 12, 30][k] + " / " + [24, 30, 36][k] + " từ",
          );
          if (p === 1) bar(x + 24, 792, 300, [0.75, 0.4, 0.83][k]);
          text(
            x + 24,
            828,
            teacher ? "Quản lý lớp   →" : "Mở   →",
            15,
            green,
            700,
          );
        });
      break;
    }
    case "1.1":
      list(
        lessons([
          "N3 · Động từ",
          "N3 · Tính từ",
          "N3 · Danh từ",
          "N3 · Hội thoại",
          "N3 · Nghe hiểu",
        ]),
        columns,
        "Tìm kiếm",
        "Học phần",
        "N3",
      );
      break;
    case "1.2":
      grid(
        sets,
        "+ Tạo học phần",
        "Học phần            Thư mục            Đã lưu",
        ["24 từ  •  N3", "30 từ  •  N4", "36 từ  •  N2"],
      );
      break;
    case "1.3":
      grid(
        [
          "JLPT N3",
          "Ôn thi tháng 7",
          "Hội thoại",
          "Đọc báo",
          "Kanji",
          "Công việc",
        ],
        "+ Tạo thư mục",
        "Thư mục            Học phần            Đã lưu",
        ["6 học phần", "12 học phần", "3 học phần"],
      );
      break;
    case "1.4":
      list(lessons(), columns, "+ Thêm học phần", "Mọi tiến độ");
      break;
    case "1.5":
    case "3.2":
      btn(1142, 98, 250, "Học bằng thẻ   →");
      list(
        ["計画", "会議", "報告", "経験", "準備"].map((s, k) => [
          s,
          ["けいかく", "かいぎ", "ほうこく", "けいけん", "じゅんび"][k],
          [words[1], words[0], words[2], words[3], "Chuẩn bị"][k],
          k === 1 ? "Cần ôn" : "Đã nhớ",
          "Chi tiết",
        ]),
        ["Từ vựng", "Nghĩa", "Ghi nhớ", "Thao tác"],
        "+ Thêm từ",
        "Tất cả từ",
      );
      break;
    case "1.6":
      form(
        [
          ["Tên học phần", "Từ vựng bài 12"],
          ["Hiển thị", "Chỉ mình tôi   ↓"],
          ["01    Thuật ngữ", "計画    •    けいかく"],
          ["Nghĩa", "Kế hoạch"],
        ],
        "Lưu học phần",
        "Thêm thẻ bằng phím Tab hoặc nhập nhiều từ cùng lúc từ tệp Excel.",
        "Soạn thẻ    /    Nhập từ tệp",
      );
      break;
    case "1.7":
      form(
        [
          ["Tệp Excel", "tu-vung-n3.xlsx     •     Đổi tệp"],
          ["Cột thuật ngữ", "A    ·    Tiếng Nhật"],
          ["Cột định nghĩa", "B    ·    Tiếng Việt"],
          ["Xem trước", "計画      →      Kế hoạch"],
        ],
        "Nhập 48 thẻ",
        "48 dòng hợp lệ. Hai dòng trống sẽ được bỏ qua.",
        "Ghép cột dữ liệu",
      );
      break;
    case "1.8":
      form(
        [
          ["Học phần", "Bộ đề luyện thi N3"],
          ["Giá mở khóa", "50.000 đ"],
          ["Số dư hiện tại", "120.000 đ"],
          ["Số dư sau thanh toán", "70.000 đ"],
        ],
        "Mở khóa với 50.000 đ",
        "Kiểm tra tên học phần và số tiền trước khi xác nhận.",
        "Xác nhận thanh toán",
      );
      break;
    case "2.0":
      stats(
        [
          ["Đến hạn", "24 từ", "Khoảng 8 phút"],
          ["Đã ôn", "16 từ", "Hôm nay"],
          ["Ghi nhớ", "82%", "Trong 7 ngày"],
        ],
        "Số từ đã ôn trong tuần",
        progress,
      );
      btn(1152, 98, 240, "Ôn ngay   →");
      break;
    case "2.1":
    case "3.0":
      card(288, 206, 1104, 680);
      pill(336, 254, 168, p === 2 ? "THẺ 08 / 24" : "KANJI  •  N3");
      center(320, 322, 1040, p === 2 ? "計画" : "森", 114, ink, 700);
      center(
        320,
        520,
        1040,
        p === 2 ? "けいかく" : "もり    /    Rừng",
        24,
        green,
      );
      center(
        320,
        594,
        1040,
        p === 2 ? "Chạm vào thẻ để xem nghĩa" : "Ba bộ Mộc tạo thành chữ Sâm.",
        17,
        gray,
      );
      btn(412, 754, 248, p === 2 ? "←   Thẻ trước" : "Tra chữ khác", true);
      btn(720, 754, 380, p === 2 ? "Lật thẻ" : "Xem mạng liên tưởng");
      break;
    case "2.2":
      form(
        [
          ["Nghĩa tiếng Việt", "Kế hoạch"],
          ["Gợi ý", "Bắt đầu bằng け"],
          ["Nhập cách đọc", "けいかく"],
        ],
        "Kiểm tra",
        "Có thể trả lời bằng Hiragana. Nhấn Enter để kiểm tra.",
        "Câu 08 / 20    •    Luyện viết",
      );
      break;
    case "2.3":
      pill(1192, 104, 200, "00:42   •   2 / 6 cặp");
      [
        "計画",
        "Báo cáo",
        "Kinh nghiệm",
        "会議",
        "Cuộc họp",
        "経験",
        "報告",
        "Kế hoạch",
        "準備",
        "Liên lạc",
        "連絡",
        "Chuẩn bị",
      ].forEach((s, k) => {
        const x = 288 + (k % 4) * 280,
          y = 220 + Math.floor(k / 4) * 214,
          done = [2, 5, 8, 11].includes(k);
        box(x, y, 264, 196, done ? light : k === 0 ? ink : white, 18, edge);
        center(x, y + 80, 264, s, 21, done ? green : k === 0 ? lime : ink);
      });
      break;
    case "2.4":
      form(
        [
          ["Học phần", "Từ vựng bài 12"],
          ["Số câu", "20 câu"],
          ["Thời gian", "15 phút"],
          ["Dạng câu hỏi", "Trắc nghiệm   ↓"],
        ],
        "Bắt đầu thi",
        "Đồng hồ bắt đầu chạy ngay khi bạn vào bài thi.",
      );
      break;
    case "2.5":
    case "6.5":
      focus(
        p === 2 ? "CÒN 12:48" : "CÒN 15 GIÂY",
        "「計画」 có nghĩa là gì?",
        words,
        p === 2 ? "Câu tiếp theo   →" : "Gửi câu trả lời",
        "Chọn một đáp án đúng.",
      );
      break;
    case "2.6":
    case "2.7":
    case "4.7":
      stats(
        [
          ["Điểm trung bình", "8,5 / 10", "17 trong 20 câu đúng"],
          ["Thời gian", "12 phút", "Bài gần nhất"],
          ["Cần ôn lại", "3 câu", "Từ vựng bài 12"],
        ],
        "Điểm trung bình theo ngày",
        progress,
      );
      btn(1142, 98, 250, "Xem lại câu sai");
      break;
    case "2.8":
    case "4.5":
    case "5.3":
      list(
        tasks.map((s, k) => [
          s,
          classes[0],
          30 - k + "/12/2026",
          teacher
            ? 12 - k * 2 + " bài chờ"
            : p === 4
              ? k
                ? "Đã nộp"
                : "Sắp hạn"
              : 9 - k + "/10",
          teacher ? "Chấm bài" : p === 4 && !k ? "Nộp bài" : "Xem bài",
        ]),
        [
          "Bài tập",
          teacher ? "Ngày giao" : p === 4 ? "Hạn nộp" : "Ngày làm",
          p === 2 ? "Điểm" : "Trạng thái",
          "Thao tác",
        ],
        teacher ? "Giao bài mới" : p === 4 ? "Xem điểm" : "Luyện lại",
        "Tất cả lớp",
      );
      break;
    case "3.1":
      card(288, 200, 1104, 690);
      box(540, 530, 600, 3, edge);
      box(838, 320, 3, 436, edge);
      [
        ["森", "Rừng", 840, 532],
        ["林", "Rừng thưa", 540, 532],
        ["木", "Cây", 1140, 532],
        ["森林", "Rừng cây", 840, 332],
        ["森田", "Morita", 840, 734],
      ].forEach(([s, d, x, y], k) => {
        box(x - 90, y - 78, 180, 156, k ? light : ink, 78);
        center(x - 90, y - 54, 180, s, 42, k ? ink : lime);
        center(x - 90, y + 16, 180, d, 15, k ? gray : white);
      });
      break;
    case "3.3":
    case "3.5":
      grid(
        [
          "Những ngày ở Kyoto",
          "Chuyến tàu sớm",
          "Tiệm sách nhỏ",
          "Một ngày mùa hạ",
          "Khu vườn bí mật",
          "Mùa tuyết đầu tiên",
        ],
        i === 3 ? "+ Thêm truyện" : "+ Tải video",
        "Gần đây            Đang học            Đã lưu",
        [i === 3 ? "Chương 3  •  12 trang" : "Tập 2  •  18 phút"],
      );
      break;
    case "3.4":
    case "3.6":
      art(288, 206, 698, 432, i === 4 ? 1 : 2);
      if (i === 6) {
        bar(308, 662, 656, 0.35);
        label(
          308,
          686,
          "Ⅱ      06:18   /   18:00                                     Tốc độ 1×",
        );
      }
      h(304, 744, "明日の計画は何ですか。");
      label(304, 794, "Kế hoạch ngày mai là gì?");
      card(1012, 206, 380, 658);
      pill(1040, 244, 152, i === 4 ? "VĂN BẢN OCR" : "PHỤ ĐỀ");
      text(1040, 334, "計画", 44, ink, 700);
      label(1040, 416, "けいかく    •    Danh từ");
      h(1040, 470, "Kế hoạch");
      line(1040, 548, 320);
      text(1040, 588, "計画を立てる", 20);
      label(1040, 636, "Lập kế hoạch");
      btn(1040, 772, 320, "+ Lưu vào sổ từ");
      break;
    case "3.7":
      form(
        [
          ["Từ vựng", "計画"],
          ["Cách đọc", "けいかく"],
          ["Nghĩa", "Kế hoạch"],
          ["Học phần", "Từ vựng bài 12   ↓"],
        ],
        "Lưu từ",
        "Câu ví dụ và vị trí đang xem sẽ giúp bạn nhớ lại ngữ cảnh.",
      );
      break;
    case "4.0":
      grid(classes, "+ Tham gia lớp", "Đang học            Đã hoàn thành", [
        "Cô Minh Anh   •   32 học viên",
        "Thầy Hoàng   •   18 học viên",
      ]);
      break;
    case "4.1":
      form(
        [
          ["Mã lớp", "N3AM26"],
          ["Tên lớp", "JLPT N3 · Sáng"],
          ["Giáo viên", "Trần Minh Anh"],
        ],
        "Gửi yêu cầu",
        "Bạn sẽ nhận thông báo khi giáo viên duyệt yêu cầu.",
      );
      break;
    case "4.3":
      btn(1152, 98, 240, "+ Viết bài");
      [
        "Lịch kiểm tra cuối tuần",
        "Tài liệu bổ sung bài 12",
        "Thảo luận nhóm",
      ].forEach((s, k) => {
        const y = 202 + k * 234;
        card(288, y, 1104, 214);
        badge(316, y + 24, "MA");
        text(380, y + 24, "Trần Minh Anh", 16, ink, 700);
        label(380, y + 50, "Giáo viên    •    " + (k + 1) + " giờ trước");
        h(316, y + 92, s);
        text(
          316,
          y + 132,
          [
            "Bài kiểm tra mở lúc 8 giờ sáng thứ bảy. Các bạn ôn lại bài 10 đến 12 nhé.",
            "Cô đã tải bản nghe và đáp án lên mục Tài liệu.",
            "Mỗi nhóm chuẩn bị một đoạn hội thoại ngắn về kế hoạch cuối tuần.",
          ][k],
        );
        text(316, y + 174, "Bình luận (" + (4 + k) + ")", 14, green, 700);
      });
      break;
    case "4.4":
      list(
        tasks.map((s, k) => [
          s,
          "Cô Minh Anh",
          k === 2 ? "MP3" : "PDF",
          k + 1 + " MB",
          "Tải về",
        ]),
        ["Tài liệu", "Định dạng", "Dung lượng", "Thao tác"],
        "Thư mục lớp",
        "Mọi loại tệp",
      );
      break;
    case "4.6":
      form(
        [
          ["Bài tập", tasks[0]],
          ["Câu trả lời", "Kế hoạch cuối tuần của tôi…"],
          ["Đính kèm", "bai-12.pdf    •    1,2 MB"],
        ],
        "Nộp bài",
        "Hạn nộp 20:00 hôm nay. Kiểm tra lại tệp trước khi gửi.",
      );
      break;
    case "5.1":
      form(
        [
          ["Tên lớp", "JLPT N3 · Sáng"],
          ["Mô tả", "Luyện thi tháng 7"],
          ["Tham gia", "Cần giáo viên duyệt   ↓"],
        ],
        "Tạo lớp",
        "Bạn có thể chia sẻ mã lớp sau khi tạo.",
      );
      break;
    case "5.2":
      form(
        [
          ["Tên bài tập", tasks[0]],
          ["Giao cho", "JLPT N3 · Sáng    •    32 học viên"],
          ["Học phần", "Từ vựng bài 12"],
          ["Hạn nộp", "30/12/2026    •    20:00"],
        ],
        "Giao cho 32 học viên",
        "Học viên sẽ thấy bài tập trong lớp ngay sau khi bạn giao.",
      );
      break;
    case "5.4":
      form(
        [
          ["Bài nộp của Nguyễn Thu Hà", "bai-12.pdf      •      Xem bài nộp"],
          ["Điểm trên thang 10", "8,5"],
          ["Nhận xét", "Em xem lại cách dùng trợ từ ở câu 3 nhé."],
        ],
        "Trả bài và chấm tiếp",
        "Còn 11 bài chưa chấm. Điểm và nhận xét chỉ hiển thị cho học viên này.",
        tasks[0],
      );
      break;
    case "5.5":
      stats(
        [
          ["Đã nộp bài", "28 / 32", "4 học viên chưa nộp"],
          ["Điểm trung bình", "8,2", "Tăng 0,4 điểm"],
          ["Cần hỗ trợ", "4 học viên", "Trong tuần này"],
        ],
        "Lượt học theo ngày",
        progress,
      );
      btn(1142, 98, 250, "Xem học viên");
      break;
    case "5.6":
    case "5.7":
    case "8.1":
      list(
        names.map((s, k) => [
          s,
          "user" + (k + 1) + "@example.com",
          i === 6
            ? k + 1 + " bài trễ"
            : k === 1
              ? admin
                ? "Giáo viên"
                : "Trợ giảng"
              : "Học viên",
          i === 6 ? "Chưa nộp" : "Hoạt động",
          i === 6 ? "Xem bài" : "Gán vai trò",
        ]),
        [
          "Thành viên",
          i === 6 ? "Bài tập" : "Vai trò",
          "Trạng thái",
          "Thao tác",
        ],
        i === 6 ? "Xem báo cáo" : "Vai trò và quyền",
        "Mọi trạng thái",
      );
      break;
    case "5.8":
    case "8.2": {
      const role = admin ? "Giáo viên" : "Trợ giảng";
      card(288, 204, 636, 690);
      h(322, 244, "Chọn vai trò");
      label(
        322,
        294,
        admin ? "Phạm vi toàn hệ thống" : "Chỉ áp dụng cho JLPT N3 · Sáng",
      );
      ["Học viên", role, admin ? "Quản trị viên" : "Giáo viên"].forEach(
        (s, k) => {
          const y = 356 + k * 142;
          box(
            320,
            y,
            572,
            118,
            k === 1 ? light : paper,
            16,
            k === 1 ? green : edge,
          );
          box(346, y + 34, 24, 24, k < 2 ? green : white, 6, edge);
          if (k < 2) center(346, y + 34, 24, "✓", 16, white);
          text(392, y + 26, s, 18, ink, 700);
          label(
            392,
            y + 66,
            [
              "Xem học liệu và làm bài",
              admin ? "Tạo lớp và giao bài" : "Xem bài nộp và chấm bài",
              admin
                ? "Quản lý toàn bộ nền tảng"
                : "Quản lý nội dung và học viên",
            ][k],
          );
        },
      );
      box(948, 204, 444, 690, ink);
      pill(982, 246, 196, "SAU KHI LƯU", lime, ink);
      text(982, 330, names[0], 26, white, 700);
      text(982, 388, "user1@example.com", 15, white);
      text(982, 482, "+  " + role, 22, lime, 700);
      text(982, 548, "Giữ quyền học viên hiện tại.", 16, white);
      pill(982, 748, 376, "Xác nhận gán vai trò", lime, ink, 54);
      center(982, 828, 376, "Hủy thay đổi", 15, white);
      break;
    }
    case "5.9":
    case "5.10":
    case "8.3":
      card(288, 202, 350, 690);
      h(314, 236, "Danh sách vai trò");
      (admin
        ? ["Học viên", "Giáo viên", "Quản trị viên"]
        : ["Học viên", "Trợ giảng", "Giáo viên", "Chủ lớp"]
      ).forEach((s, k) => {
        if (k === 1 && i !== 10) box(304, 304 + k * 78, 318, 60, light, 12);
        text(326, 323 + k * 78, s, 16, ink, 600);
      });
      if (!admin) btn(312, 796, 302, "+ Tạo vai trò", true);
      card(662, 202, 730, 690);
      field(
        692,
        232,
        668,
        admin ? "Vai trò mặc định   •   Chỉ xem" : "Tên vai trò",
        admin ? "Giáo viên" : i === 10 ? "Nhóm trưởng" : "Trợ giảng",
      );
      label(
        692,
        354,
        admin
          ? "Gán vai trò tại mục Người dùng."
          : "Từ chối được ưu tiên khi một người có nhiều vai trò.",
      );
      ["Quyền", "Không cấp", "Cho phép", "Từ chối"].forEach((s, k) =>
        label([692, 982, 1126, 1266][k], 422, s),
      );
      (admin
        ? ["Tạo lớp", "Giao bài", "Quản lý hệ thống", "Quản lý thanh toán"]
        : ["Xem bài nộp", "Chấm bài", "Giao bài", "Xóa bài tập"]
      ).forEach((s, k) => {
        const y = 472 + k * 72;
        line(692, y, 660);
        text(692, y + 24, s);
        [1010, 1156, 1284].forEach((x, j) => {
          box(x, y + 22, 24, 24, white, 12, gray);
          if (j === (i === 10 ? 0 : [1, 1, 0, 2][k]))
            box(x + 5, y + 27, 14, 14, j === 2 ? red : green, 7);
        });
      });
      btn(1088, 796, 264, admin ? "Xem người dùng" : "Lưu vai trò");
      break;
    case "6.0":
    case "6.2":
      box(288, 206, 1104, 306, ink);
      center(288, 260, 1104, i ? "MÃ THAM GIA" : "ĐẤU TRỰC TIẾP", 16, lime);
      center(
        288,
        318,
        1104,
        i ? "428  613" : "Cùng học, cùng thi",
        54,
        white,
        700,
      );
      center(
        288,
        426,
        1104,
        i
          ? "5 người đã vào phòng"
          : "Tham gia bằng mã phòng do giáo viên cung cấp.",
        17,
        white,
      );
      if (i)
        names.forEach((s, k) => {
          badge(322 + k * 212, 584, String(k + 1), k);
          text(322 + k * 212, 652, s, 15, ink, 600);
        });
      btn(540, 756, 280, i ? "Sao chép mã" : "Nhập mã phòng", true);
      btn(844, 756, 280, i ? "Bắt đầu chơi" : "Tạo phòng mới");
      break;
    case "6.1":
      form(
        [
          ["Học phần", sets[0]],
          ["Số câu", "20"],
          ["Thời gian mỗi câu", "30 giây"],
        ],
        "Tạo phòng",
        "Mời người chơi bằng mã phòng.",
      );
      break;
    case "6.3":
      form(
        [
          ["Mã phòng", "428 613"],
          ["Tên hiển thị", "Thu Hà"],
        ],
        "Tham gia",
        "Đợi giáo viên bắt đầu sau khi vào phòng.",
      );
      break;
    case "6.4":
      stats(
        [
          ["Câu hỏi", "08 / 20", "Nghĩa của 計画"],
          ["Đã trả lời", "20 / 24", "Còn 4 người"],
          ["Thời gian", "15 giây", "Còn lại"],
        ],
        "Lượt tham gia tuần này",
        [
          "Phân bố đáp án",
          ...words.map((s, k) => [
            s,
            [2, 14, 3, 1][k] + "",
            [0.1, 0.7, 0.15, 0.05][k],
          ]),
        ],
      );
      btn(1142, 98, 250, "Kết thúc câu");
      break;
    case "6.6":
      list(
        names.map((s, k) => [
          s,
          "Hạng " + (k + 1),
          20 - k + "/20",
          1920 - k * 120 + " điểm",
          "Chi tiết",
        ]),
        ["Người chơi", "Câu đúng", "Điểm", "Kết quả"],
        "Chơi lại",
        "Chung cuộc",
      );
      break;
    case "7.0":
      form(
        [
          ["Họ và tên", names[0]],
          ["Email", "ha@example.com"],
          ["Ngôn ngữ", "Tiếng Việt"],
          ["Mục tiêu mỗi ngày", "20 từ"],
        ],
        "Lưu thay đổi",
        "Tên của bạn sẽ hiển thị trong lớp học và bảng xếp hạng.",
      );
      break;
    case "7.1":
      list(
        [
          "Bài tập mới",
          "Đã có điểm",
          "Yêu cầu được duyệt",
          "Đến giờ ôn bài",
          "Học liệu mới",
        ].map((s, k) => [
          s,
          classes[0],
          k + 1 + " giờ trước",
          k ? "Đã đọc" : "Chưa đọc",
          "Mở",
        ]),
        ["Thông báo", "Thời gian", "Trạng thái", "Thao tác"],
        "Đánh dấu đã đọc",
      );
      break;
    case "7.2":
    case "7.5":
    case "8.6":
      if (i === 2) {
        box(288, 186, 1104, 144, ink);
        text(320, 210, "Số dư khả dụng", 16, white);
        text(320, 250, "120.000 đ", 36, lime, 700);
        pill(1104, 234, 246, "+ Nạp tiền", lime, ink, 48);
      }
      list(
        names
          .slice(0, i === 2 ? 4 : 5)
          .map((s, k) => [
            admin ? s : k % 2 ? "Mở khóa học phần" : "Nạp tiền",
            "HQ1220" + k,
            k % 2 ? "− 50.000 đ" : "+ 100.000 đ",
            k === 1 ? "Đang xử lý" : "Hoàn tất",
            "Chi tiết",
          ]),
        ["Giao dịch", "Số tiền", "Trạng thái", "Thao tác"],
        admin ? "Xem đối soát" : i === 2 ? "Xem lịch sử" : "Nạp tiền",
        "Tất cả",
        i === 2 ? "Mã giao dịch" : "Tìm giao dịch",
        i === 2 ? 356 : 206,
      );
      break;
    case "7.3":
    case "7.4":
      form(
        i === 3
          ? [
              ["Số tiền", "100.000 đ"],
              ["Phương thức", "Chuyển khoản VietQR"],
              ["Số dư dự kiến", "220.000 đ"],
            ]
          : [
              ["Số tiền", "100.000 đ"],
              ["Nội dung chuyển khoản", "HQ12208"],
              ["Trạng thái", "Đang chờ xác nhận"],
            ],
        i === 3 ? "Tạo mã thanh toán" : "Kiểm tra giao dịch",
        i === 3
          ? "Kiểm tra số tiền trước khi tạo mã."
          : "Giữ nguyên nội dung chuyển khoản. Không chuyển lại khi đang chờ xác nhận.",
      );
      break;
    case "8.0":
      stats(
        [
          ["Người dùng", "1.284", "+ 68 tuần này"],
          ["Lớp học", "128", "112 lớp hoạt động"],
          ["Doanh thu", "18,4 triệu", "Tháng 12"],
        ],
        "Người dùng hoạt động",
        [
          "Tỷ lệ hoạt động",
          ["Học viên", "82%", 0.82],
          ["Giáo viên", "74%", 0.74],
          ["Lớp học", "88%", 0.88],
        ],
      );
      break;
    case "8.4":
    case "8.5":
      list(
        (i === 4 ? sets : classes)
          .slice(0, 5)
          .map((s, k) => [
            s,
            names[k],
            24 + k + (i === 4 ? " từ" : " học viên"),
            "Hoạt động",
            "Xem",
          ]),
        [i === 4 ? "Học phần" : "Lớp học", "Quy mô", "Trạng thái", "Thao tác"],
        "Lọc nâng cao",
      );
      break;
    case "8.7":
    case "8.8":
      list(
        (i === 7
          ? [
              "Gán vai trò",
              "Tạo lớp",
              "Đăng nhập",
              "Cập nhật hồ sơ",
              "Tạo học phần",
            ]
          : ["Đăng nhập", "Lớp học", "Thanh toán", "Học liệu", "Tìm kiếm"]
        ).map((s, k) => [
          s,
          i === 7 ? names[k] : "Dịch vụ",
          i === 7 ? "13:4" + k : 42 + k + " ms",
          i === 7 ? "Thành công" : "Ổn định",
          "Chi tiết",
        ]),
        [
          i === 7 ? "Thao tác" : "Dịch vụ",
          i === 7 ? "Thời gian" : "Phản hồi",
          "Trạng thái",
          "Kiểm tra",
        ],
        "Làm mới",
      );
      break;
    default:
      throw Error(id);
  }
}

if (process.argv.includes("--preview")) {
  (await import("./preview.mjs")).preview(pages, render);
  process.exit(0);
}
const name = "HQuizlet · Studio 02 — Học & dạy";
const login = await rpcJson("login-with-password", {
  email: EMAIL,
  password: PASSWORD,
});
if (!login.ok) throw Error("Penpot login failed");
async function rpc(cmd, data = {}) {
  const r = await rpcJson(cmd, data, login.cookie);
  if (!r.ok) throw Error(cmd + " " + r.status);
  return r.data;
}
const team = (await rpc("get-teams"))[0].id;
const project = (await rpc("get-projects", { "team-id": team })).find(
  (t) => t.name === "HQuizlet Platform",
);
const pid = { "project-id": project.id };
const files = await rpc("get-project-files", pid);
const file =
  files.find((f) => f.name === name) ??
  (await rpc("create-file", { ...pid, name }));
const read = () => rpc("get-file", { id: file.id });
let f = await read();
const url =
  BASE + "/#/workspace?team-id=" + team + "&file-id=" + file.id + "&page-id=";
for (const [p, [group, titles]] of pages.entries()) {
  const pageName = "0" + (p + 1) + " · " + group;
  const existing = Object.values(f.data.pagesIndex).find(
    (t) => t.name === pageName,
  );
  const id = existing?.id ?? (p === 0 ? f.data.pages[0] : randomUUID());
  const pb = new PageBuilder(id);
  titles.forEach((_, i) => render(pb, p, i));
  if (!existing) {
    if (!p && Object.keys(f.data.pagesIndex[id].objects).length > 1)
      throw Error("First page already occupied");
    await updateFile(login.cookie, file.id, f.revn, f.vern ?? 0, [
      tmap({
        type: tk(p ? "add-page" : "mod-page"),
        id: tu(id),
        name: pageName,
      }),
      ...pb.changes,
    ]);
    f = await read();
  }
  const objs = Object.values(f.data.pagesIndex[id].objects);
  if (
    objs.length !== pb.changes.length + 1 ||
    objs.filter((t) => t.type === "frame").length !== titles.length + 1
  )
    throw Error(pageName);
  console.log(group, titles.length, objs.length - 1, url + id);
}
