# Kế Hoạch Chi Tiết Phát Triển Lớp Học (Tính Năng 1–6) — Thiết Kế Chạy Song Song Cho Nhiều Agent

> **Mục tiêu:** Triển khai đồng thời 6 tính năng trọng tâm cho phân hệ **Lớp học** của `hquizlet-platform` (lấy cảm hứng từ Google Classroom, Quizlet Classes, Wayground/Quizizz, Kahoot! và Duolingo for Schools) với cấu trúc **tách file độc lập hoàn toàn**, giúp 6 agent có thể làm song song cùng lúc trên các branch / git worktree riêng mà **không chờ nhau và không xung đột merge**.

---

## 0. Kiến Trúc Điều Phối Song Song (Anti-Conflict Protocol)

### Sơ đồ các đợt thực thi (Execution Waves)

```text
Wave 0 (Foundation — 1 Agent, ~15-20 phút)
  ├── Khóa quyền RBAC mới trong services/class/internal/service/class_access.go
  ├── Đặt chỗ thứ tự migration: 029..033 (services/class) & 025..026 (services/study)
  └── Khai báo quy ước file riêng cho từng feature (không sửa đè client.ts / ClassDetail.tsx)
           │
           ▼  (Fan-out đồng thời — 6 Agent chạy SONG SONG 100%, 0 phụ thuộc lẫn nhau)
  ┌────────┼────────┬────────┬────────┬────────┐
  ▼        ▼        ▼        ▼        ▼        ▼
Agent A  Agent B  Agent C  Agent D  Agent E  Agent F
 (F1)     (F2)     (F3)     (F4)     (F5)     (F6)
Stream   Modules  Submit+  Wrong-Q  Delivery Streaks+
& Cmt    /Folder  Gradebk  Insights Modes    XP+Goals
  │        │        │        │        │        │
  └────────┴────────┴────────┴────────┴────────┘
           │
           ▼
Wave 2 (Integration — 1 Agent, ~20-30 phút)
  ├── Gắn các tab/panel từ Agent A–F vào ClassDetail.tsx & ClassDashboard.tsx
  ├── Gắn route dispatcher vào services/class/internal/http/handler.go & services/study/internal/http/handler.go
  └── Chạy go test ./... + vitest + npm run build + check-bundle.mjs
```

### Quy tắc vàng chống xung đột giữa các Agent

1. **Mỗi Agent chạy trên 1 nhánh/worktree riêng** xuất phát từ commit sau Wave 0:
   - `feat/class-f1-stream` (Agent A)
   - `feat/class-f2-modules` (Agent B)
   - `feat/class-f3-submissions` (Agent C)
   - `feat/class-f4-insights` (Agent D)
   - `feat/class-f5-delivery-modes` (Agent E)
   - `feat/class-f6-goals-xp` (Agent F)
2. **Không sửa các file dùng chung trong Wave 1:**
   - KHÔNG sửa `apps/web/src/lib/api/client.ts` hay `apps/web/src/types.ts` → mỗi Agent tạo module riêng trong `apps/web/src/lib/api/<feature>.ts` (chỉ import `apiFetch` từ `./client`).
   - KHÔNG sửa `apps/web/src/features/classes/ClassDetail.tsx`, `ClassDashboard.tsx` trong Wave 1 → mỗi Agent export 1 component độc lập hoàn chỉnh (nhận props `classId`, `actions`, callbacks) kèm file CSS riêng. Wave 2 mới mount vào `ClassDetail.tsx` / `ClassDashboard.tsx`.
   - KHÔNG sửa `services/class/internal/http/handler.go` trong Wave 1 → mỗi Agent viết method trên `(h *Handler)` trong file mới riêng (`stream.go`, `modules.go`, `submissions.go`, `goals.go`, ...). Wave 2 chỉ cần thêm đúng 1 dòng `if len(parts) >= 2 && parts[1] == "..."` cho mỗi feature vào `classRouter`.
3. **Gateway không cần sửa:** `services/gateway/main.go` đã proxy toàn bộ `/v1/classes/*` về `class` service và `/v1/study-sets/*` (không chứa `/quiz/`) về `study` service.
4. **Ngân sách bundle:** giữ `Startup JS <= 110 KiB gzip` và `Startup CSS <= 32 KiB gzip` (`apps/web/scripts/check-bundle.mjs`). Toàn bộ component mới đặt trong lazy chunks của `ClassDetail` / `ClassDashboard`, dùng SVG inline nhẹ thay vì cài thêm icon library.

---

## 1. Wave 0 — Khóa Hợp Đồng Dùng Chung (1 Agent làm trước)

> Hoàn thành Wave 0 và merge vào `main` trước khi khởi chạy đồng loạt Agent A–F.

### 1.1. Đăng ký sẵn quyền RBAC trong `services/class/internal/service/class_access.go`

Thêm các `ClassAction` mới vào `ClassActions` và phân bổ vào `ManagedClassRoles()`:

| Action Key | Nhãn hiển thị | Nhóm | `owner` | `teacher` | `assistant` | `student` | `viewer` |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| `class-stream:Read` | Xem bảng tin lớp | Bảng tin | ✓ | ✓ | ✓ | ✓ | ✓ |
| `class-stream:Post` | Đăng thông báo | Bảng tin | ✓ | ✓ | ✓ | ✗ | ✗ |
| `class-stream:Comment` | Bình luận bài đăng | Bảng tin | ✓ | ✓ | ✓ | ✓ | ✗ |
| `class-stream:Moderate` | Ghim / xóa bài & bình luận | Bảng tin | ✓ | ✓ | ✗ | ✗ | ✗ |
| `class-module:Read` | Xem chương học | Chương học | ✓ | ✓ | ✓ | ✓ | ✓ |
| `class-module:Manage` | Tạo / sửa / sắp xếp chương học | Chương học | ✓ | ✓ | ✓ | ✗ | ✗ |
| `class-assignment:Submit` | Nộp bài tập | Bài tập | ✓ | ✓ | ✓ | ✓ | ✗ |
| `class-assignment:Grade` | Chấm điểm & xem bảng điểm | Bài tập | ✓ | ✓ | ✓ | ✗ | ✗ |
| `class-goal:Read` | Xem mục tiêu tuần & chuỗi học | Động lực | ✓ | ✓ | ✓ | ✓ | ✓ |
| `class-goal:Manage` | Đặt mục tiêu tuần của lớp | Động lực | ✓ | ✓ | ✗ | ✗ | ✗ |

### 1.2. Đặt chỗ số thứ tự Migration (không bao giờ trùng số)

- **`services/class/migrations/`** (hiện tại kết thúc ở `028_manga_series.up.sql`):
  - `029_class_stream.up.sql` → Agent A (F1)
  - `030_class_modules.up.sql` → Agent B (F2)
  - `031_assignment_submissions.up.sql` → Agent C (F3)
  - `032_class_study_set_modes.up.sql` → Agent E (F5)
  - `033_class_goals_xp.up.sql` → Agent F (F6)
- **`services/study/internal/migration/migration.go`** (chỉ Agent D sửa phần migration study):
  - Migration `025`: index hỗ trợ tổng hợp kết quả theo câu hỏi trên `quiz_sessions` / bảng `quiz_question_attempts` → Agent D (F4).

### 1.3. Chuẩn hóa Props Contract giữa Wave 1 & Wave 2

Mỗi UI Component trong Wave 1 tuân thủ chữ ký chuẩn để Wave 2 ghép nối trong 5 phút:

```ts
// F1: apps/web/src/features/classes/ClassStream.tsx
export function ClassStream(props: { classId: number; actions: string[] }): JSX.Element;

// F2: apps/web/src/features/classes/ClassModules.tsx
export function ClassModules(props: {
  classId: number;
  actions: string[];
  onOpenSet?: (studySetId: number) => void;
  onNavigateTab?: (tab: string) => void;
}): JSX.Element;

// F3: apps/web/src/features/classes/ClassSubmissionPanel.tsx & ClassGradebook.tsx
export function ClassSubmissionPanel(props: {
  classId: number;
  assignmentId: number;
  dueAt: string | null;
  canSubmit: boolean;
  canGrade: boolean;
}): JSX.Element;
export function ClassGradebook(props: { classId: number }): JSX.Element;

// F4: apps/web/src/features/classes/ClassWrongInsights.tsx
export function ClassWrongInsights(props: {
  classId: number;
  canCreateReviewSet: boolean;
  onCreatedSet?: (studySetId: number) => void;
}): JSX.Element;

// F5: apps/web/src/features/classes/StudySetModeBadge.tsx & StudySetModeFields.tsx
export type DeliveryMode = "practice" | "exam" | "live";
export type DeliveryConfig = {
  deliveryMode: DeliveryMode;
  timeLimitMinutes?: number | null;
  maxAttempts?: number | null;
  shuffleQuestions?: boolean;
  showExplanation?: "instant" | "after_submit" | "never";
};

// F6: apps/web/src/features/classes/ClassGoalsWidget.tsx
export function ClassGoalsWidget(props: { classId: number; canManage: boolean }): JSX.Element;
```

---

## 2. Chi Tiết 6 Gói Công Việc Song Song (Wave 1)

---

### Agent A — Tính Năng 1: Bảng Tin Lớp Học (Class Stream & Bình Luận)

**Tham khảo:** Google Classroom Stream.
**Mục tiêu:** Biến lớp học thành không gian giao tiếp hai chiều có thông báo ghim, bình luận hỏi đáp, và tự động hiển thị thẻ sự kiện hệ thống (giao bài tập mới, thêm học phần mới).

#### Database (`services/class/migrations/029_class_stream.up.sql`)
```sql
CREATE TABLE IF NOT EXISTS class_announcements (
  id           BIGSERIAL PRIMARY KEY,
  class_id     BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  author_id    BIGINT NOT NULL,
  kind         TEXT NOT NULL DEFAULT 'announcement'
                 CHECK (kind IN ('announcement', 'assignment_created', 'study_set_added', 'live_started')),
  title        VARCHAR(200) NOT NULL DEFAULT '',
  body         TEXT NOT NULL DEFAULT '',
  pinned       BOOLEAN NOT NULL DEFAULT false,
  ref_type     TEXT NOT NULL DEFAULT '',
  ref_id       BIGINT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_announcements_class_pin_idx
  ON class_announcements(class_id, pinned DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS class_announcement_comments (
  id              BIGSERIAL PRIMARY KEY,
  announcement_id BIGINT NOT NULL REFERENCES class_announcements(id) ON DELETE CASCADE,
  author_id       BIGINT NOT NULL,
  body            TEXT NOT NULL CHECK (btrim(body) <> ''),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_announcement_comments_parent_idx
  ON class_announcement_comments(announcement_id, created_at ASC);
```

#### Backend API (`services/class/internal/http/stream.go`)
- `GET /v1/classes/{id}/stream?cursor=&limit=20` — yêu cầu `class-stream:Read`. Trả về danh sách bài đăng (bài ghim lên đầu, sau đó mới nhất), kèm `authorName` (tra qua `h.users.Lookup`), `commentCount`, và 3 bình luận mới nhất hoặc toàn bộ khi mở rộng.
- `POST /v1/classes/{id}/stream` — yêu cầu `class-stream:Post`. Body `{ title, body, pinned }`.
- `PATCH /v1/classes/{id}/stream/{postId}` — tác giả hoặc `class-stream:Moderate` (chỉ `Moderate` mới được đổi `pinned`).
- `DELETE /v1/classes/{id}/stream/{postId}` — tác giả hoặc `class-stream:Moderate`.
- `GET /v1/classes/{id}/stream/{postId}/comments` — yêu cầu `class-stream:Read`.
- `POST /v1/classes/{id}/stream/{postId}/comments` — yêu cầu `class-stream:Comment`. Body `{ body }`.
- `DELETE /v1/classes/{id}/stream/{postId}/comments/{commentId}` — tác giả hoặc `class-stream:Moderate`.
- Export helper nội bộ `h.recordSystemAnnouncement(ctx, classID, authorID, kind, title, refType, refID)` để Wave 2 gọi khi thêm học phần / giao bài tập.

#### Frontend
- `apps/web/src/lib/api/classStream.ts`
- `apps/web/src/features/classes/ClassStream.tsx` + `ClassStream.css`:
  - Khung soạn thông báo (hiện khi có `class-stream:Post`), hỗ trợ chọn "Ghim lên đầu".
  - Danh sách bài đăng chia rõ badge `Ghim`, badge loại sự kiện (`Thông báo`, `Bài tập mới`, `Học phần mới`), thời gian tương đối.
  - Khung bình luận thu gọn/mở rộng dưới từng bài đăng, gửi nhanh bằng `Ctrl+Enter`, nút xóa cho tác giả / giáo viên.
- Test: `services/class/internal/http/stream_test.go`, `apps/web/src/features/classes/ClassStream.test.tsx`.

#### Danh sách file sở hữu độc quyền (Agent A)
- `services/class/migrations/029_class_stream.up.sql`
- `services/class/internal/http/stream.go`
- `services/class/internal/http/stream_test.go`
- `apps/web/src/lib/api/classStream.ts`
- `apps/web/src/features/classes/ClassStream.tsx`
- `apps/web/src/features/classes/ClassStream.css`
- `apps/web/src/features/classes/ClassStream.test.tsx`

---

### Agent B — Tính Năng 2: Chương / Thư Mục Trong Lớp (Class Modules)

**Tham khảo:** Quizlet Classes Folders & Canvas Modules.
**Mục tiêu:** Gom nhiều loại học liệu rời rạc (Học phần, Video, Tài liệu, Bài tập) theo từng **Chương / Tuần học** có thứ tự rõ ràng, đóng mở được, học viên nhìn là biết phải học gì trước – sau.

#### Database (`services/class/migrations/030_class_modules.up.sql`)
```sql
CREATE TABLE IF NOT EXISTS class_modules (
  id          BIGSERIAL PRIMARY KEY,
  class_id    BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  title       VARCHAR(200) NOT NULL CHECK (btrim(title) <> ''),
  description TEXT NOT NULL DEFAULT '',
  position    INT NOT NULL DEFAULT 0,
  published   BOOLEAN NOT NULL DEFAULT true,
  created_by  BIGINT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_modules_class_pos_idx ON class_modules(class_id, position ASC, id ASC);

CREATE TABLE IF NOT EXISTS class_module_items (
  id          BIGSERIAL PRIMARY KEY,
  module_id   BIGINT NOT NULL REFERENCES class_modules(id) ON DELETE CASCADE,
  item_type   TEXT NOT NULL CHECK (item_type IN ('study_set', 'video', 'document', 'assignment')),
  item_id     BIGINT NOT NULL,
  position    INT NOT NULL DEFAULT 0,
  note        VARCHAR(300) NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (module_id, item_type, item_id)
);
CREATE INDEX IF NOT EXISTS class_module_items_mod_pos_idx ON class_module_items(module_id, position ASC, id ASC);
```

#### Backend API (`services/class/internal/http/modules.go`)
- `GET /v1/classes/{id}/modules` — yêu cầu `class-module:Read`. Trả về danh sách module (học viên chỉ thấy `published = true`), kèm `items` đã enrich tiêu đề từ `class_study_sets` / `class_videos` / `class_documents` / `class_assignments`.
- `POST /v1/classes/{id}/modules` — yêu cầu `class-module:Manage`. Body `{ title, description, published }`.
- `PUT /v1/classes/{id}/modules/{moduleId}` — sửa `title`, `description`, `published`.
- `PUT /v1/classes/{id}/modules/reorder` — body `{ moduleIds: number[] }` cập nhật `position` trong 1 transaction.
- `DELETE /v1/classes/{id}/modules/{moduleId}`.
- `POST /v1/classes/{id}/modules/{moduleId}/items` — body `{ itemType, itemId, note }`. Kiểm tra `itemId` thực sự thuộc `class_id` này trước khi gắn!
- `PUT /v1/classes/{id}/modules/{moduleId}/items/reorder` — body `{ itemIds: number[] }`.
- `DELETE /v1/classes/{id}/modules/{moduleId}/items/{moduleItemId}`.

#### Frontend
- `apps/web/src/lib/api/classModules.ts`
- `apps/web/src/features/classes/ClassModules.tsx` + `ClassModules.css`:
  - Danh sách accordion theo từng chương (`Tuần 1`, `Chương 2`...), có nút lên/xuống (`↑`/`↓`) để đổi thứ tự (nhẹ, chuẩn accessibility, không cần thư viện drag-and-drop nặng bundle).
  - Trong mỗi chương, nút `+ Thêm mục vào chương` cho phép chọn nhanh từ Học phần / Video / Tài liệu / Bài tập đã có trong lớp (4 tab mini trong picker).
  - Click vào mục `study_set` gọi `onOpenSet(itemId)`, click vào `video`/`document`/`assignment` chuyển sang tab tương ứng.
- Test: `services/class/internal/http/modules_test.go`, `apps/web/src/features/classes/ClassModules.test.tsx`.

#### Danh sách file sở hữu độc quyền (Agent B)
- `services/class/migrations/030_class_modules.up.sql`
- `services/class/internal/http/modules.go`
- `services/class/internal/http/modules_test.go`
- `apps/web/src/lib/api/classModules.ts`
- `apps/web/src/features/classes/ClassModules.tsx`
- `apps/web/src/features/classes/ClassModules.css`
- `apps/web/src/features/classes/ClassModules.test.tsx`

---

### Agent C — Tính Năng 3: Nộp Bài Tập & Bảng Điểm (Submissions & Gradebook)

**Tham khảo:** Google Classroom Assignments & Wayground Reports.
**Mục tiêu:** Khép kín vòng đời bài tập đã có ở `ClassAssignments.tsx`: học viên nộp bài (văn bản + file đính kèm), giáo viên chấm điểm + ghi nhận xét, và tổng hợp thành **Bảng điểm lớp (Gradebook)** có xuất CSV.

#### Database (`services/class/migrations/031_assignment_submissions.up.sql`)
```sql
ALTER TABLE class_assignments ADD COLUMN IF NOT EXISTS max_score NUMERIC(6,2) NOT NULL DEFAULT 100;

CREATE TABLE IF NOT EXISTS class_assignment_submissions (
  id            BIGSERIAL PRIMARY KEY,
  assignment_id BIGINT NOT NULL REFERENCES class_assignments(id) ON DELETE CASCADE,
  class_id      BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id       BIGINT NOT NULL,
  answer_text   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'submitted'
                  CHECK (status IN ('submitted', 'late', 'graded', 'returned')),
  score         NUMERIC(6,2),
  feedback      TEXT NOT NULL DEFAULT '',
  graded_by     BIGINT,
  submitted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  graded_at     TIMESTAMPTZ,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, user_id)
);
CREATE INDEX IF NOT EXISTS class_submissions_class_idx ON class_assignment_submissions(class_id, assignment_id);

CREATE TABLE IF NOT EXISTS class_submission_files (
  id            BIGSERIAL PRIMARY KEY,
  submission_id BIGINT NOT NULL REFERENCES class_assignment_submissions(id) ON DELETE CASCADE,
  name          VARCHAR(255) NOT NULL,
  content_type  TEXT NOT NULL,
  data          BYTEA NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 20971520),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS class_submission_files_parent_idx ON class_submission_files(submission_id);
```

#### Backend API (`services/class/internal/http/submissions.go`)
- `GET /v1/classes/{id}/assignments/{assignmentId}/submission/me` — yêu cầu `class-assignment:Submit` hoặc `Read`. Trả về bài nộp của chính học viên (hoặc `null` nếu chưa nộp) kèm danh sách file.
- `PUT /v1/classes/{id}/assignments/{assignmentId}/submission/me` — `multipart/form-data` (`answerText`, `files[]`, `deleteFileIds`). Giới hạn tối đa 3 file, 10 MiB/file, tổng 20 MiB. Tự động set `status = 'late'` nếu `NOW() > assignment.due_at`, ngược lại `'submitted'`.
- `GET /v1/classes/{id}/assignments/{assignmentId}/submissions` — yêu cầu `class-assignment:Grade`. Trả về danh sách toàn bộ học viên trong lớp (kể cả người **chưa nộp** với trạng thái `missing`) kèm `studentName`, `status`, `score`, `submittedAt`, `files`.
- `PUT /v1/classes/{id}/assignments/{assignmentId}/submissions/{userId}/grade` — yêu cầu `class-assignment:Grade`. Body `{ score, feedback, status: "graded" | "returned" }`. Validate `0 <= score <= assignment.max_score`.
- `GET /v1/classes/{id}/assignments/{assignmentId}/submission-files/{fileId}` — tải file bài nộp (chỉ chủ bài nộp hoặc người có quyền `class-assignment:Grade`).
- `GET /v1/classes/{id}/gradebook` — yêu cầu `class-assignment:Grade`. Trả về ma trận `{ assignments: [{ id, title, maxScore, dueAt }], rows: [{ userId, name, avgPct, submittedCount, grades: Record<assignmentId, { status, score }> }] }`.

#### Frontend
- `apps/web/src/lib/api/classSubmissions.ts`
- `apps/web/src/features/classes/ClassSubmissionPanel.tsx` + `ClassSubmissions.css`:
  - **Góc nhìn học viên:** form nhập câu trả lời + đính kèm file (PDF/Word/Ảnh), hiển thị badge trạng thái (`Chưa nộp` / `Đã nộp` / `Nộp muộn` / `Đã chấm: 90/100`) và hộp nhận xét của giáo viên.
  - **Góc nhìn giáo viên:** danh sách bài nộp có bộ lọc (`Tất cả`, `Chờ chấm`, `Đã chấm`, `Chưa nộp`), mở từng bài để xem câu trả lời/tải file, nhập điểm + nhận xét và lưu ngay.
- `apps/web/src/features/classes/ClassGradebook.tsx`:
  - Bảng điểm tổng hợp dạng ma trận (Học viên × Bài tập), cột Điểm TB, tô màu trạng thái, nút **Xuất bảng điểm CSV** (UTF-8 BOM để mở Excel tiếng Việt không lỗi font).
- Test: `services/class/internal/http/submissions_test.go`, `apps/web/src/features/classes/ClassGradebook.test.tsx`.

#### Danh sách file sở hữu độc quyền (Agent C)
- `services/class/migrations/031_assignment_submissions.up.sql`
- `services/class/internal/http/submissions.go`
- `services/class/internal/http/submissions_test.go`
- `apps/web/src/lib/api/classSubmissions.ts`
- `apps/web/src/features/classes/ClassSubmissionPanel.tsx`
- `apps/web/src/features/classes/ClassGradebook.tsx`
- `apps/web/src/features/classes/ClassSubmissions.css`
- `apps/web/src/features/classes/ClassGradebook.test.tsx`

---

### Agent D — Tính Năng 4: Phân Tích Câu Hỏi / Từ Vựng Hay Sai Nhất + Tạo Bộ Ôn Lỗi Sai

**Tham khảo:** Wayground Accuracy Insights & Kahoot! Difficult Questions.
**Mục tiêu:** Cho giáo viên thấy ngay **Top câu hỏi quiz và thẻ từ vựng cả lớp sai nhiều nhất**, kèm nút **"Tạo bộ ôn tập lỗi sai cho lớp"** chỉ với 1 bấm (tái sử dụng luôn bảng `quiz_vocabulary_links` và `learning_card_results` có sẵn trong `services/study`!).

#### Database (`services/study/internal/migration/migration.go` — append migration 025)
```sql
CREATE TABLE IF NOT EXISTS quiz_question_attempts (
  id             BIGSERIAL PRIMARY KEY,
  study_set_id   BIGINT NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
  user_id        BIGINT NOT NULL,
  question_key   TEXT NOT NULL,
  question_text  TEXT NOT NULL DEFAULT '',
  correct        BOOLEAN NOT NULL,
  selected_text  TEXT NOT NULL DEFAULT '',
  answered_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS quiz_question_attempts_set_user_idx
  ON quiz_question_attempts(study_set_id, user_id, correct);
CREATE INDEX IF NOT EXISTS quiz_question_attempts_set_q_idx
  ON quiz_question_attempts(study_set_id, question_key);
```
> *Ghi chú kỹ thuật:* Ghi 1 dòng vào `quiz_question_attempts` (non-blocking/best-effort) trong luồng chấm câu của `ProtectedQuizService` khi học viên trả lời câu hỏi, đồng thời với bộ Flashcard đọc trực tiếp từ bảng `learning_card_results` (đã tồn tại sẵn!).

#### Backend API
1. **Trong `services/study/internal/http/internal_insights.go`** (bảo vệ bằng `authz.VerifyServiceRequest` giống `internal_progress.go`):
   - `GET /internal/insights/mistakes?studySetIds=1,2&userIds=10,11&limit=15`:
     - Trả về 2 mảng:
       - `hardQuestions`: top câu hỏi có tỷ lệ sai cao nhất (`studySetId`, `studySetTitle`, `questionKey`, `questionText`, `wrongCount`, `totalAttempts`, `wrongRatePct`, `linkedVocabTerms: string[]` lấy từ `quiz_vocabulary_links`).
       - `hardCards`: top flashcard từ `learning_card_results` có tỷ lệ sai cao nhất (`flashcardId`, `studySetId`, `term`, `definition`, `wrongCount`, `totalAttempts`, `wrongRatePct`).
   - `POST /internal/insights/review-set`:
     - Input `{ ownerUserId, title, flashcardIds, quizQuestionKeys }`: tạo 1 `study_set` mới (loại `flashcard` từ `hardCards` + các từ vựng liên kết của `hardQuestions`, hoặc loại `quiz` nếu chọn ôn câu hỏi) và trả về `{ studySetId, title, itemCount }`.
2. **Trong `services/class/internal/http/insights.go`**:
   - `GET /v1/classes/{id}/insights/mistakes` — yêu cầu `class-member:ViewProgress`. Lấy danh sách `studySetIds` + `memberUserIds` của lớp, gọi `services/study` `/internal/insights/mistakes` và trả JSON cho frontend.
   - `POST /v1/classes/{id}/insights/review-set` — yêu cầu `class-content:AssignStudySet`. Gọi `/internal/insights/review-set` trên `services/study`, sau đó tự động gắn bộ học vừa tạo vào `class_study_sets` của lớp này!

#### Frontend
- `apps/web/src/lib/api/classInsights.ts`
- `apps/web/src/features/classes/ClassWrongInsights.tsx` + `ClassWrongInsights.css`:
  - 2 tab con: **Câu hỏi Quiz hay sai** & **Từ vựng hay nhầm**.
  - Thanh progress đỏ thể hiện `% sai`, số lượt sai / tổng lượt làm, hiển thị chip từ vựng liên quan (nếu có).
  - Checkbox chọn các mục muốn ôn lại (mặc định chọn Top 10) + nút **"Tạo & giao bộ ôn lỗi sai cho lớp"** → tạo xong tự động hiện toast + nút mở ngay bộ học vừa tạo.
- Test: `services/study/internal/http/internal_insights_test.go`, `apps/web/src/features/classes/ClassWrongInsights.test.tsx`.

#### Danh sách file sở hữu độc quyền (Agent D)
- `services/study/internal/migration/migration.go` *(chỉ append block 025 ở cuối mảng)*
- `services/study/internal/http/internal_insights.go`
- `services/study/internal/http/internal_insights_test.go`
- `services/class/internal/http/insights.go`
- `apps/web/src/lib/api/classInsights.ts`
- `apps/web/src/features/classes/ClassWrongInsights.tsx`
- `apps/web/src/features/classes/ClassWrongInsights.css`
- `apps/web/src/features/classes/ClassWrongInsights.test.tsx`

---

### Agent E — Tính Năng 5: Giao Quiz Theo Chế Độ (Practice / Exam / Live)

**Tham khảo:** Wayground Delivery Modes (Live / Homework / Test Mode) & Kahoot! Challenge.
**Mục tiêu:** Khi giáo viên thêm hoặc chỉnh sửa một Học phần Quiz trong lớp, có thể chọn rõ **Chế độ giao bài** (`practice`: Luyện tập tự do, `exam`: Thi thật có giới hạn thời gian & số lượt, `live`: Thi trực tiếp) thay vì mọi học phần đều mở như nhau.

#### Database (`services/class/migrations/032_class_study_set_modes.up.sql`)
```sql
ALTER TABLE class_study_sets
  ADD COLUMN IF NOT EXISTS delivery_mode TEXT NOT NULL DEFAULT 'practice'
    CHECK (delivery_mode IN ('practice', 'exam', 'live')),
  ADD COLUMN IF NOT EXISTS time_limit_minutes INT
    CHECK (time_limit_minutes IS NULL OR (time_limit_minutes BETWEEN 1 AND 300)),
  ADD COLUMN IF NOT EXISTS max_attempts INT
    CHECK (max_attempts IS NULL OR (max_attempts BETWEEN 1 AND 50)),
  ADD COLUMN IF NOT EXISTS shuffle_questions BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS show_explanation TEXT NOT NULL DEFAULT 'instant'
    CHECK (show_explanation IN ('instant', 'after_submit', 'never'));
```

#### Backend API (`services/class/internal/http/study_set_modes.go`)
- `PUT /v1/classes/{id}/study-sets/{studySetId}/mode` — yêu cầu `class-content:AssignStudySet`. Cập nhật `{ deliveryMode, timeLimitMinutes, maxAttempts, shuffleQuestions, showExplanation, dueAt }`.
- `GET /v1/classes/{id}/study-sets/{studySetId}/mode` — yêu cầu `class-content:ReadStudySet`. Trả về cấu hình chế độ giao bài của học phần đó trong lớp (frontend dùng để khóa chế độ tương ứng khi mở `ProtectedQuizPlayer` từ trong lớp!).
- Cập nhật `repository/class_study_set.go` (chỉ thêm các trường delivery config vào `SELECT` và struct `ClassStudySet` — phối hợp ở Wave 2 nếu cần, hoặc Agent E cung cấp helper `loadStudySetModes(ctx, classID)` để không phải sửa `class_study_set.go` trong Wave 1!).
  - **Mẹo chống conflict:** Trong Wave 1, Agent E expose thêm `GET /v1/classes/{id}/study-set-modes` trả map `Record<studySetId, DeliveryConfig>` độc lập hoàn toàn với `class_study_set.go`!

#### Frontend
- `apps/web/src/lib/api/classStudySetModes.ts`
- `apps/web/src/features/classes/StudySetModeBadge.tsx` — hiển thị pill trực quan (`Luyện tập` xanh dương / `Thi thật · 45p · 1 lượt` cam-đỏ / `Live Game` tím).
- `apps/web/src/features/classes/StudySetModeModal.tsx` + `StudySetMode.css`:
  - Modal cấu hình chế độ giao bài cho từng học phần trong lớp: chọn `Practice` / `Exam` / `Live`, đặt thời gian làm bài (phút), số lượt tối đa, trộn câu hỏi, và thời điểm hiện giải thích (`Ngay sau mỗi câu` / `Sau khi nộp bài` / `Không hiện`).
- Truyền query/prop preset (`lockedMode`, `durationMinutes`, `instant`) sang `ProtectedQuizPlayer` ở Wave 2 để khi học viên bấm **"Vào thi ngay"** từ thẻ Exam trong lớp, giao diện tự khóa đúng cấu hình giáo viên đã đặt!
- Test: `services/class/internal/http/study_set_modes_test.go`, `apps/web/src/features/classes/StudySetModeModal.test.tsx`.

#### Danh sách file sở hữu độc quyền (Agent E)
- `services/class/migrations/032_class_study_set_modes.up.sql`
- `services/class/internal/http/study_set_modes.go`
- `services/class/internal/http/study_set_modes_test.go`
- `apps/web/src/lib/api/classStudySetModes.ts`
- `apps/web/src/features/classes/StudySetModeBadge.tsx`
- `apps/web/src/features/classes/StudySetModeModal.tsx`
- `apps/web/src/features/classes/StudySetMode.css`
- `apps/web/src/features/classes/StudySetModeModal.test.tsx`

---

### Agent F — Tính Năng 6: Chuỗi Ngày Học, XP & Mục Tiêu Tuần Của Lớp (Streaks, XP & Weekly Goals)

**Tham khảo:** Duolingo for Schools (Weekly XP Goals, Streaks, Class Leaderboard).
**Mục tiêu:** Duy trì thói quen học ngoại ngữ hằng ngày bằng mục tiêu tuần của lớp (VD: `200 XP / tuần` hoặc `3 phiên học / tuần`), tự động tính điểm XP + chuỗi ngày học (streak) từ các phiên hoàn thành, hiển thị thanh tiến độ cá nhân & bảng xếp hạng tuần.

#### Database (`services/class/migrations/033_class_goals_xp.up.sql`)
```sql
CREATE TABLE IF NOT EXISTS class_weekly_goals (
  class_id        BIGINT PRIMARY KEY REFERENCES classes(id) ON DELETE CASCADE,
  target_xp       INT NOT NULL DEFAULT 150 CHECK (target_xp BETWEEN 10 AND 10000),
  target_sessions INT NOT NULL DEFAULT 3   CHECK (target_sessions BETWEEN 1 AND 50),
  enabled         BOOLEAN NOT NULL DEFAULT true,
  updated_by      BIGINT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS class_member_xp_ledger (
  id          BIGSERIAL PRIMARY KEY,
  class_id    BIGINT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('study_session', 'quiz_completed', 'assignment_submitted', 'bonus')),
  source_ref  TEXT NOT NULL,
  xp_amount   INT NOT NULL CHECK (xp_amount > 0),
  earned_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (class_id, user_id, source_type, source_ref)
);
CREATE INDEX IF NOT EXISTS class_xp_ledger_week_idx
  ON class_member_xp_ledger(class_id, earned_date DESC, user_id);
```
> *Quy tắc tính XP minh bạch:*
> - Hoàn thành phiên học flashcard/quiz (`study.session_completed` / `quiz.completed`): `20 XP + round(accuracyPct * 0.3)` (tối đa 50 XP/phiên, idempotent theo `source_ref = event_id`).
> - Nộp bài tập đúng hạn: `30 XP` (nộp muộn `15 XP`).
> - Streak cá nhân trong lớp: số ngày liên tiếp có ít nhất 1 dòng trong `class_member_xp_ledger` tính ngược từ hôm nay/hôm qua.

#### Backend API (`services/class/internal/http/goals.go`)
- `GET /v1/classes/{id}/goals/weekly` — yêu cầu `class-goal:Read`. Trả về:
  - `goal`: `{ enabled, targetXp, targetSessions, weekStart, weekEnd }`
  - `myProgress`: `{ xp, sessions, streakDays, completedGoal, rank }`
  - `classSummary`: `{ completedMembers, totalMembers, completionPct }`
  - `leaderboard`: top 10 thành viên tuần này (`userId`, `name`, `xp`, `sessions`, `streakDays`, `completedGoal`) — chỉ hiển thị chi tiết nếu `show_leaderboard = true` hoặc caller có quyền `class-member:ViewProgress`.
- `PUT /v1/classes/{id}/goals/weekly` — yêu cầu `class-goal:Manage`. Body `{ enabled, targetXp, targetSessions }`.
- `POST /v1/classes/{id}/goals/sync` — (hoặc tự động gọi từ consumer `services/class/internal/events/completions.go` ở Wave 2) đồng bộ các `class_completion_events` đã có trong tuần vào `class_member_xp_ledger` (idempotent nhờ `UNIQUE(class_id, user_id, source_type, source_ref)`).

#### Frontend
- `apps/web/src/lib/api/classGoals.ts`
- `apps/web/src/features/classes/ClassGoalsWidget.tsx` + `ClassGoalsWidget.css`:
  - Thẻ **Mục tiêu tuần của lớp** hiển thị thanh tiến độ XP & số phiên học của bản thân, huy hiệu chuỗi ngày 🔥 (`streakDays ngày liên tiếp`), tỷ lệ cả lớp đạt mục tiêu tuần, và top 5 bảng xếp hạng tuần.
  - Nếu `canManage = true`: nút **Chỉnh mục tiêu tuần** mở form inline đặt `targetXp`, `targetSessions`, bật/tắt mục tiêu tuần.
- Test: `services/class/internal/http/goals_test.go`, `apps/web/src/features/classes/ClassGoalsWidget.test.tsx`.

#### Danh sách file sở hữu độc quyền (Agent F)
- `services/class/migrations/033_class_goals_xp.up.sql`
- `services/class/internal/http/goals.go`
- `services/class/internal/http/goals_test.go`
- `apps/web/src/lib/api/classGoals.ts`
- `apps/web/src/features/classes/ClassGoalsWidget.tsx`
- `apps/web/src/features/classes/ClassGoalsWidget.css`
- `apps/web/src/features/classes/ClassGoalsWidget.test.tsx`

---

## 3. Ma Trận Sở Hữu File (Đảm Bảo 0 Xung Đột Trong Wave 1)

| File / Thư mục | Wave 0 | Agent A (F1) | Agent B (F2) | Agent C (F3) | Agent D (F4) | Agent E (F5) | Agent F (F6) | Wave 2 |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `services/class/internal/service/class_access.go` | **Edit** | — | — | — | — | — | — | — |
| `services/class/migrations/029_class_stream.up.sql` | — | **New** | — | — | — | — | — | — |
| `services/class/migrations/030_class_modules.up.sql` | — | — | **New** | — | — | — | — | — |
| `services/class/migrations/031_assignment_submissions.up.sql` | — | — | — | **New** | — | — | — | — |
| `services/class/migrations/032_class_study_set_modes.up.sql` | — | — | — | — | — | **New** | — | — |
| `services/class/migrations/033_class_goals_xp.up.sql` | — | — | — | — | — | — | **New** | — |
| `services/study/internal/migration/migration.go` | — | — | — | — | **Edit** | — | — | — |
| `services/class/internal/http/{stream,modules,submissions,insights,study_set_modes,goals}.go` | — | `stream` | `modules` | `submissions` | `insights` | `study_set_modes` | `goals` | — |
| `services/study/internal/http/internal_insights.go` | — | — | — | — | **New** | — | — | — |
| `apps/web/src/lib/api/class*.ts` | — | `classStream` | `classModules` | `classSubmissions` | `classInsights` | `classStudySetModes` | `classGoals` | — |
| `apps/web/src/features/classes/Class*.tsx` (mới) | — | `ClassStream` | `ClassModules` | `ClassSubmissionPanel`, `ClassGradebook` | `ClassWrongInsights` | `StudySetMode*` | `ClassGoalsWidget` | — |
| `services/class/internal/http/handler.go` | — | — | — | — | — | — | — | **Edit** |
| `services/study/internal/http/handler.go` + `protected_quiz.go` | — | — | — | — | — | — | — | **Edit** |
| `services/class/internal/events/completions.go` | — | — | — | — | — | — | — | **Edit** |
| `apps/web/src/features/classes/ClassDetail.tsx` | — | — | — | — | — | — | — | **Edit** |
| `apps/web/src/features/classes/ClassAssignments.tsx` | — | — | — | — | — | — | — | **Edit** |
| `apps/web/src/features/classes/ClassDashboard.tsx` | — | — | — | — | — | — | — | **Edit** |
| `apps/web/src/features/study-sets/ProtectedQuizPlayer.tsx` | — | — | — | — | — | — | — | **Edit** |

> **Kết luận:** Trong toàn bộ Wave 1, **không có bất kỳ file nào bị 2 Agent cùng sửa**. Mọi nhánh `feat/class-f1..f6` đều merge sạch (fast-forward / trivial merge) vào nhánh tích hợp trước khi Wave 2 bắt đầu.

---

## 4. Wave 2 — Tích Hợp & Kiểm Thử Toàn Hệ Thống (1 Agent làm sau cùng)

Sau khi merge tất cả nhánh của Agent A–F, Agent tích hợp thực hiện đúng danh sách sau:

1. **Wire routes backend:**
   - `services/class/internal/http/handler.go` (`classRouter`):
     - `parts[1] == "stream"` → `h.streamRouter(...)`
     - `parts[1] == "modules"` → `h.moduleRouter(...)`
     - `parts[1] == "gradebook"` → `h.gradebookHandler(...)`
     - `parts[1] == "assignments"` + subpaths `submission` / `submissions` / `submission-files` → `h.submissionRouter(...)`
     - `parts[1] == "insights"` → `h.insightsRouter(...)`
     - `parts[1] == "study-set-modes"` & `study-sets/{id}/mode` → `h.studySetModesRouter(...)`
     - `parts[1] == "goals"` → `h.goalsRouter(...)`
   - `services/study/internal/http/handler.go`:
     - `GET /internal/insights/mistakes` & `POST /internal/insights/review-set` → `h.internalInsightsRouter`
   - `services/study/internal/service/protected_quiz.go`:
     - Ghi nhận mỗi câu trả lời vào `quiz_question_attempts` để cấp dữ liệu cho F4.
   - `services/class/internal/events/completions.go`:
     - Khi nhận sự kiện hoàn thành học phần/quiz, tự ghi XP vào `class_member_xp_ledger` cho F6.
   - `services/class/internal/http/assignments.go` & `handler.go`:
     - Gọi `h.recordSystemAnnouncement(...)` khi tạo bài tập đã publish hoặc thêm học phần mới vào lớp (F1).

2. **Wire giao diện frontend:**
   - `ClassDetail.tsx`:
     - Thêm tab **Bảng tin** (`stream`, mặc định cho lớp có hoạt động) và tab **Chương học** (`modules`).
     - Gắn `<ClassGoalsWidget>` vào đầu tab Bảng tin hoặc khu vực tóm tắt lớp.
     - Gắn `<StudySetModeBadge>` + nút mở `<StudySetModeModal>` vào từng thẻ học phần trong tab **Học phần**.
   - `ClassAssignments.tsx`:
     - Nhúng `<ClassSubmissionPanel>` trong mỗi thẻ bài tập, thêm nút chuyển sang **Bảng điểm lớp (`<ClassGradebook>`)** cho giáo viên.
   - `ClassDashboard.tsx`:
     - Nhúng `<ClassWrongInsights>` và `<ClassGoalsWidget>` vào trang Báo cáo & Tiến độ lớp.
   - `ProtectedQuizPlayer.tsx`:
     - Nhận tùy chọn `deliveryConfig` khi mở từ lớp học ở chế độ `exam` (tự động chọn chế độ thi, đặt thời gian đếm ngược, ẩn giải thích tức thì nếu `showExplanation !== "instant"`).

3. **Lệnh xác minh bắt buộc trước khi đóng PR:**
```bash
# 1. Backend tests (class + study)
cd services/class && go test ./...
cd ../study && go test ./...

# 2. Frontend unit tests
cd ../../apps/web && npx vitest run

# 3. TypeScript + Vite build + Bundle budget check (<= 110 KiB JS / 32 KiB CSS)
npm run build
```

---

## 5. Prompt Sẵn Dùng Để Giao Song Song Cho Từng Agent

> Bạn có thể mở 6 phiên agent (hoặc dùng `/teamwork`) và dán từng prompt tương ứng sau khi chạy xong Wave 0.

### Prompt Wave 0
```text
Đọc mục 1 (Wave 0) trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Cập nhật services/class/internal/service/class_access.go để bổ sung đầy đủ 10 ClassAction mới và phân quyền mặc định trong ManagedClassRoles().
Chạy `go test ./...` trong services/class để đảm bảo không vỡ test RBAC cũ. Không sửa các file khác.
```

### Prompt Agent A (Feature 1 — Bảng tin lớp học)
```text
Đọc mục "Agent A — Tính Năng 1: Bảng Tin Lớp Học" và phần "Quy tắc vàng" trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Chỉ tạo/chỉnh sửa các file thuộc quyền sở hữu của Agent A (029_class_stream.up.sql, stream.go, stream_test.go, classStream.ts, ClassStream.tsx, ClassStream.css, ClassStream.test.tsx).
Không sửa handler.go, client.ts, types.ts hay ClassDetail.tsx (sẽ được ghép ở Wave 2).
Viết unit test Go + Vitest và chạy verify trước khi kết thúc.
```

### Prompt Agent B (Feature 2 — Chương / Thư mục lớp học)
```text
Đọc mục "Agent B — Tính Năng 2: Chương / Thư Mục Trong Lớp" và phần "Quy tắc vàng" trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Chỉ tạo/chỉnh sửa các file thuộc quyền sở hữu của Agent B (030_class_modules.up.sql, modules.go, modules_test.go, classModules.ts, ClassModules.tsx, ClassModules.css, ClassModules.test.tsx).
Không sửa handler.go, client.ts, types.ts hay ClassDetail.tsx.
Viết unit test Go + Vitest và chạy verify trước khi kết thúc.
```

### Prompt Agent C (Feature 3 — Nộp bài tập & Bảng điểm)
```text
Đọc mục "Agent C — Tính Năng 3: Nộp Bài Tập & Bảng Điểm" và phần "Quy tắc vàng" trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Chỉ tạo/chỉnh sửa các file thuộc quyền sở hữu của Agent C (031_assignment_submissions.up.sql, submissions.go, submissions_test.go, classSubmissions.ts, ClassSubmissionPanel.tsx, ClassGradebook.tsx, ClassSubmissions.css, ClassGradebook.test.tsx).
Không sửa handler.go, assignments.go, client.ts, types.ts hay ClassAssignments.tsx.
Viết unit test Go + Vitest và chạy verify trước khi kết thúc.
```

### Prompt Agent D (Feature 4 — Phân tích câu hỏi/từ vựng hay sai + Tạo bộ ôn lỗi sai)
```text
Đọc mục "Agent D — Tính Năng 4: Phân Tích Câu Hỏi / Từ Vựng Hay Sai Nhất" và phần "Quy tắc vàng" trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Chỉ tạo/chỉnh sửa các file thuộc quyền sở hữu của Agent D (append migration 025 trong services/study/internal/migration/migration.go, internal_insights.go, internal_insights_test.go, services/class/internal/http/insights.go, classInsights.ts, ClassWrongInsights.tsx, ClassWrongInsights.css, ClassWrongInsights.test.tsx).
Không sửa handler.go, client.ts hay ClassDashboard.tsx.
Viết unit test Go + Vitest và chạy verify trước khi kết thúc.
```

### Prompt Agent E (Feature 5 — Giao Quiz theo chế độ Practice / Exam / Live)
```text
Đọc mục "Agent E — Tính Năng 5: Giao Quiz Theo Chế Độ" và phần "Quy tắc vàng" trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Chỉ tạo/chỉnh sửa các file thuộc quyền sở hữu của Agent E (032_class_study_set_modes.up.sql, study_set_modes.go, study_set_modes_test.go, classStudySetModes.ts, StudySetModeBadge.tsx, StudySetModeModal.tsx, StudySetMode.css, StudySetModeModal.test.tsx).
Không sửa handler.go, client.ts, types.ts hay ClassDetail.tsx.
Viết unit test Go + Vitest và chạy verify trước khi kết thúc.
```

### Prompt Agent F (Feature 6 — Chuỗi ngày học, XP & Mục tiêu tuần)
```text
Đọc mục "Agent F — Tính Năng 6: Chuỗi Ngày Học, XP & Mục Tiêu Tuần" và phần "Quy tắc vàng" trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Chỉ tạo/chỉnh sửa các file thuộc quyền sở hữu của Agent F (033_class_goals_xp.up.sql, goals.go, goals_test.go, classGoals.ts, ClassGoalsWidget.tsx, ClassGoalsWidget.css, ClassGoalsWidget.test.tsx).
Không sửa handler.go, completions.go, client.ts hay ClassDetail.tsx.
Viết unit test Go + Vitest và chạy verify trước khi kết thúc.
```

### Prompt Wave 2 (Tích hợp cuối)
```text
Đọc mục 4 (Wave 2 — Tích Hợp & Kiểm Thử Toàn Hệ Thống) trong docs/plans/classroom-roadmap-1-to-6-parallel-plan.md.
Kết nối toàn bộ handler từ Agent A–F vào services/class/internal/http/handler.go, services/study/internal/http/handler.go, protected_quiz.go, completions.go; và gắn các component UI vào ClassDetail.tsx, ClassAssignments.tsx, ClassDashboard.tsx, ProtectedQuizPlayer.tsx.
Chạy đầy đủ go test (class + study), vitest, và npm run build (bao gồm check-bundle.mjs), sửa toàn bộ lỗi nếu có.
```
