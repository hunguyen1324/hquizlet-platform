# HQuizlet Platform — Bộ Tài liệu Thiết kế & Kiến trúc (Local / Open-Source First)

Thư mục này chứa đầy đủ các file thiết kế chuẩn Production cho toàn bộ dự án HQuizlet — mở trực tiếp trên máy miễn phí 100%, lưu thẳng trong Git để cả đội cùng theo dõi phiên bản.

## Danh mục file thiết kế

| Mảng thiết kế | File trong dự án | Công cụ mở miễn phí (Local / Web) |
|---|---|---|
| **1. Wireframe & User Flow** | `wireframes/user-flow-wireframes.excalidraw` | **Excalidraw** (`excalidraw.com` → Open) hoặc cài VS Code Extension **`Excalidraw Editor`** (offline 100%) |
| **2. Design System & Atomic Hierarchy** | `wireframes/design-system-components.excalidraw` | **Excalidraw** / VS Code `Excalidraw Editor` |
| **3. High-Fidelity Design Studio (16 màn hình + Dark/Light Mode + Interactive Components)** | `preview/index.html` | **Mở thẳng bằng Chrome / Edge** (double-click file, không cần cài server hay trả phí!) |
| **4. Penpot Self-Hosted (Design System + 16 màn hình chỉnh sửa trực tiếp tại máy)** | `infra/penpot/docker-compose.yml` + `docs/design/penpot/hquizlet-tokens.json` + `docs/design/penpot/svgs/` | **Penpot Local** tại `http://localhost:9010` (miễn phí 100%, không giới hạn trang/mode/file) |
| **5. Figma Design File (8 màn cốt lõi + Variables + Components)** | [Figma File](https://www.figma.com/design/51rsbwl0QhMhlTPX3ZqgHc) | **Figma Desktop / Web** (Lưu ý: gói Starter giới hạn 3 trang & hạn mức MCP tool call) |
| **6. Kiến trúc Backend & 4 Sơ đồ luồng (Draw.io)** | `architecture/hquizlet-backend-architecture.drawio` | **Draw.io Desktop** (miễn phí offline) hoặc VS Code Extension **`Draw.io Integration`** hoặc `app.diagrams.net` |
| **7. Database ERD (40 bảng PostgreSQL thật)** | `database/hquizlet-erd.dbml` | **dbdiagram.io** (`dbdiagram.io/d` → paste nội dung file) hoặc **ChartDB** / VS Code `DBML` |

---

## Chi tiết từng mảng thiết kế

### 1. Wireframes & Luồng màn hình (`wireframes/`)
- **`user-flow-wireframes.excalidraw`**:
  - Luồng người dùng tổng thể từ Auth (Google OAuth + Đăng ký OTP 2 bước) → Trang chủ → Thư viện / Thư mục → Học tập / Quiz → Ôn tập thông minh → Lớp học LMS → Live Quiz → Truyện/Video → Ví SePay → Admin.
  - 4 bản vẽ Wireframe bố cục chi tiết cho các màn hình trọng điểm (`Thư mục tập trung`, `Protected Exam Player`, `Ôn tập thông minh`, `Lớp học LMS`).
- **`design-system-components.excalidraw`**:
  - Cây phân cấp **Atomic Design**: Design Tokens → Atoms → Molecules → Organisms.

### 2. Local Interactive Design Studio (`preview/index.html`)
Thay vì bị giới hạn 3 trang / 1 mode của gói Figma Starter, mở thẳng `docs/design/preview/index.html` trên trình duyệt để xem & tương tác:
- **Bật/tắt Light & Dark Mode trực tiếp** trên toàn bộ hệ thống.
- **Design Tokens**: bấm vào ô màu để copy CSS variable.
- **Component Playground**: bấm thử các Button, Badge, FilterPill, `StudySetCard` và **Flashcard lật mặt tương tác**.
- **Đầy đủ 16 màn hình High-Fidelity**:
  - `01–08`: Auth Google, Auth OTP, Trang chủ, Thư viện (Học phần & Thư mục), Chi tiết Thư mục N3, Chi tiết Học phần, Lớp học Hub.
  - `09–16` *(8 màn mở rộng mới bổ sung)*: Ôn tập thông minh, Trình làm bài Quiz/Exam Player (kèm giải thích & link từ vựng/ngữ pháp), Live Quiz Arena (SSE + BXH), Tạo & Import Excel, Chi tiết Lớp học (Modules + Bài tập + XP), Kho Truyện Manga OCR & Video Phụ đề, Ví SePay QR & Hồ sơ cá nhân, Admin Console (IAM + Audit Log).

### 3. Penpot Self-Hosted (`infra/penpot/` & `docs/design/penpot/`)
Penpot đã được cài đặt sẵn bằng Docker ngay trên máy ở cổng **`9010`** (tránh trùng cổng `9001` của MinIO trong HQuizlet):
- **Địa chỉ truy cập:** `http://localhost:9010`
- **Link mở thẳng Workspace HQuizlet:** `http://localhost:9010/#/workspace?team-id=9974c212-19f7-8047-8009-2d18c391e30c&file-id=9974c212-19f7-8047-8009-2d1a9f03b552&page-id=9974c212-19f7-8047-8009-2d1a9f03b553`
- **Tài khoản local (chỉ dùng thiết kế offline trên localhost):**
  - Email: `admin@hquizlet.local`
  - Mật khẩu: `HQuizlet2026!`
- **Nội dung đã đẩy native vào file `HQuizlet — Design System & 16 Screens` (Shared Library):**
  - **Assets Library:** 20 Colors (`Brand`, `Surface`, `Text`, `Border`, `ContentType`, `Semantic`) + 9 Typographies (`Inter`).
  - **5 Trang (18 bảng, 1.347 layer chỉnh sửa trực tiếp):**
    1. `🎨 00 · Foundations & Components` (`00 · Foundations & Design Tokens`, `00b · UI Component Library`)
    2. `🔐 01 · Auth & Home (01–03)`
    3. `📚 02 · Library & Folders (04–06)`
    4. `🎓 03 · Study, Review, Exam & Live (07, 09–12)`
    5. `🏫 04 · Classes, Media, Wallet & Admin (08, 13–16)`
- **Bật / tắt Penpot khi cần:**
  ```bash
  # Bật Penpot
  docker compose -f infra/penpot/docker-compose.yml up -d

  # Tắt Penpot (giữ nguyên toàn bộ dữ liệu trong Docker volumes)
  docker compose -f infra/penpot/docker-compose.yml down

  # Nạp lại (re-seed) toàn bộ Design System & 16 màn hình vào file mới
  node tools/penpot/seed-hquizlet.mjs
  ```
- **Import W3C Design Tokens (Light / Dark theme):** Trong Penpot Workspace, mở tab **Tokens** (bên trái) → **Tools** → **Import** → chọn file `docs/design/penpot/hquizlet-tokens.json`.
- **Bộ SVG phân lớp dự phòng:** `docs/design/penpot/svgs/` (17 file SVG có thể kéo-thả trực tiếp vào bất kỳ trang Penpot nào).

> **Lưu ý bảo mật:** File `infra/penpot/docker-compose.yml` cấu hình `disable-secure-session-cookies` và mật khẩu dev để chạy thuận tiện trên `http://localhost:9010`; không mở trực tiếp cấu hình này ra Internet công cộng.

### 4. Kiến trúc Backend & Sơ đồ luồng (`architecture/hquizlet-backend-architecture.drawio`)
File Draw.io có sẵn **4 tab (trang)** màu sắc rõ ràng:
1. **System Architecture (C4)**: React/Vite → Nginx → Go Gateway (Auth cache, HMAC signing, Rate limit) → 7 Microservices (`auth`, `study`, `quiz`, `class`, `payment`, `file`, `stt`) → PostgreSQL 16, Redis 7, NATS 2, MinIO/R2, Google Drive, Neo4j, Google OAuth, Resend, SePay.
2. **Auth Flow**: Sequence đầy đủ cho Google OAuth2 (State + One-Time Ticket) và Đăng ký Email OTP 6 số.
3. **Live Quiz & Exam Flow**: Realtime SSE + NATS Pub/Sub + Server-side scoring.
4. **Payment & SePay Flow**: Tạo QR → Chuyển khoản → SePay Webhook (`Apikey`) → Atomic Wallet Credit → Mở khóa Entitlement.

### 5. Thiết kế Database ERD (`database/hquizlet-erd.dbml`)
- Trích xuất trực tiếp từ SQL migrations thật trong `services/{auth,study,quiz,class,payment}`.
- Gom thành **6 TableGroups phân màu rõ rệt**: `Auth_IAM`, `Study_Flashcards_Folders`, `Live_Quiz`, `Classroom_LMS`, `Manga_Media`, `Payment_Wallet`.

---

## Gợi ý cài đặt VS Code Extension miễn phí (xem tất cả ngay trong IDE)
1. **Excalidraw Editor** (`pomdtr.excalidraw-editor`) → mở & sửa trực tiếp file `.excalidraw`.
2. **Draw.io Integration** (`hediet.vscode-drawio`) → mở & sửa trực tiếp file `.drawio`.
3. **OpenAPI (Swagger) Editor** (`42crunch.vscode-openapi`) → xem & kiểm tra `packages/api-contracts/openapi.yaml`.
4. **Penpot Self-Hosted** đã cài sẵn tại `infra/penpot/docker-compose.yml` (`http://localhost:9010`) để thiết kế & chỉnh sửa UI giống Figma nhưng miễn phí 100%, không giới hạn trang/mode.
