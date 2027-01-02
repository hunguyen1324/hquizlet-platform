// lib/api/client.ts — Dev 5
// Canonical frontend API client. Feature code should call this module instead of fetch directly.
import type {
  ActivityFeedResponse,
  AdminOrderList,
  ClassDashboardResponse,
  AdminTxList,
  AuthResponse,
  ClassDetail,
  ClassMember,
  ClassStudySet,
  ClassSummary,
  ContentType,
  DepositOrderStatus,
  DraftCard,
  Flashcard,
  JoinClassResponse,
  PaymentOrder,
  PendingDepositOrderList,
  PurchaseResult,
  QuizQuestion,
  StudySet,
  StudySetAccessInfo,
  StudyStats,
  User,
  WalletBalance,
  WalletTransactionList,
} from "../../types";

import { gatewayUrl } from "./gateway";
export type ApiErrorBody = { code?: string; message?: string; field?: string; error?: string; requestId?: string; details?: Record<string, unknown> };
export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly code?: string, public readonly field?: string, public readonly requestId?: string) { super(message); this.name = "ApiError"; }
}
export async function apiFetch<T>(path: string, token: string, init: RequestInit = {}, params?: Record<string, string | number | undefined>): Promise<T> {
  const url = new URL(`${gatewayUrl}${path}`, globalThis.location?.origin ?? "http://localhost");
  if (params) for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  const isFormData = init.body instanceof FormData;
  const res = await fetch(url.toString(), {
    ...init,
    headers: {
      ...(!isFormData ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (res.status === 204) return undefined as unknown as T;
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody;
  if (!res.ok) {
    // 429 từ gateway/nginx: hiển thị thời gian chờ thay vì câu tiếng Anh thô.
    if (res.status === 429) {
      const retryHeader = Number(res.headers.get("Retry-After"));
      const retryDetail = body.details?.retryAfter;
      const retrySeconds = Number.isFinite(retryHeader) && retryHeader > 0
        ? retryHeader
        : typeof retryDetail === "number" && Number.isFinite(retryDetail) && retryDetail > 0 ? retryDetail : 0;
      const message = retrySeconds > 0
        ? `Thao tác quá nhanh, vui lòng thử lại sau ${Math.ceil(retrySeconds)} giây.`
        : "Thao tác quá nhanh, vui lòng thử lại sau ít giây.";
      throw new ApiError(429, message, body.code ?? "RATE_LIMITED", body.field, body.requestId);
    }
    throw new ApiError(res.status, body.message ?? body.error ?? `Request failed ${res.status}`, body.code, body.field, body.requestId);
  }
  return body as T;
}

export type AuthProviders = { google: boolean; emailVerificationRequired: boolean };
export type SendCodeResponse = { sent: boolean; expiresInSeconds: number; cooldownSeconds: number };

export const authApi = {
  providers: (): Promise<AuthProviders> => apiFetch("/v1/auth/providers", ""),
  login: (email: string, password: string): Promise<AuthResponse> => apiFetch("/v1/auth/login", "", { method: "POST", body: JSON.stringify({ email, password }) }),
  sendRegisterCode: (email: string, name?: string): Promise<SendCodeResponse> =>
    apiFetch("/v1/auth/register/send-code", "", { method: "POST", body: JSON.stringify({ email, name }) }),
  register: (name: string, email: string, password: string, accountType: "teacher" | "student" = "student", verificationCode = ""): Promise<AuthResponse> =>
    apiFetch("/v1/auth/register", "", { method: "POST", body: JSON.stringify({ name, email, password, accountType, verificationCode }) }),
  googleStartUrl: (accountType: "teacher" | "student" = "student"): string => {
    const base = new URL(`${gatewayUrl}/v1/auth/google/start`, globalThis.location?.origin ?? "http://localhost");
    base.searchParams.set("accountType", accountType);
    if (globalThis.location?.origin) {
      base.searchParams.set("origin", globalThis.location.origin);
    }
    return base.toString();
  },
  exchangeGoogleCode: (code: string): Promise<AuthResponse> =>
    apiFetch("/v1/auth/google/exchange", "", { method: "POST", body: JSON.stringify({ code }) }),
  permissions: (token: string, classId?: number) => {
    const q = classId ? `?classId=${classId}` : "";
    return apiFetch<{ platformRoles: string[]; legacyRole: string; actions: string[] }>(classId ? `/v1/classes/${classId}/permissions` : `/v1/me/permissions${q}`, token);
  },
  me: (token: string): Promise<AuthResponse> => apiFetch("/v1/auth/me", token),
  logout: (token: string): Promise<void> => apiFetch("/v1/auth/logout", token, { method: "POST" }),
  refresh: (token: string): Promise<AuthResponse> => apiFetch("/v1/auth/refresh", token, { method: "POST" }),
  updateProfile: (token: string, payload: { name?: string; image?: string }): Promise<User> => apiFetch("/v1/auth/profile", token, { method: "PATCH", body: JSON.stringify(payload) }),
};

export type CreateStudySetPayload = {
  title: string;
  description?: string;
  contentType?: "flashcard" | "quiz" | "grammar";
  termLanguage?: string;
  definitionLanguage?: string;
  visibility?: "public" | "private" | string;
};
export type UpdateStudySetPayload = Partial<CreateStudySetPayload>;
export type StudySetListParams = { search?: string; content_type?: ContentType; sort?: "updated" | "created" | "title"; page?: number; per_page?: number };
export type StudySetListResult = { items: StudySet[]; total: number; page: number; perPage: number; totalPages: number };
export const studySetApi = {
  list: (token: string, params?: StudySetListParams, signal?: AbortSignal): Promise<StudySetListResult> => apiFetch("/v1/study-sets", token, { signal }, params),
  get: (token: string, id: number): Promise<StudySet> => apiFetch(`/v1/study-sets/${id}`, token),
  create: (token: string, payload: CreateStudySetPayload): Promise<StudySet> => apiFetch("/v1/study-sets", token, { method: "POST", body: JSON.stringify(payload) }),
  update: (token: string, id: number, payload: UpdateStudySetPayload): Promise<StudySet> => apiFetch(`/v1/study-sets/${id}`, token, { method: "PUT", body: JSON.stringify(payload) }),
  delete: (token: string, id: number): Promise<void> => apiFetch(`/v1/study-sets/${id}`, token, { method: "DELETE" }),
};

export type CreateFlashcardPayload = {
  term: string;
  definition: string;
  exampleSentence?: string;
  hintExplanation?: string;
  synonyms?: string;
  imageUrl?: string | null;
};
export type UpdateFlashcardPayload = { term?: string; definition?: string; imageUrl?: string | null };
export type BulkFlashcardItem = {
  id?: number;
  term: string;
  definition: string;
  exampleSentence?: string;
  hintExplanation?: string;
  synonyms?: string;
  position?: number;
  delete?: boolean;
  imageUrl?: string | null;
};
export type BulkSaveResult = { created: Flashcard[]; updated: Flashcard[]; deleted: number[] };
export type FlashcardListResult = { items: Flashcard[]; page: number; perPage: number; total: number; totalPages: number };
export type MassifSegment = { text: string; hit: boolean };
export type MassifExample = { sentence: string; segments: MassifSegment[]; source: string; url: string };
export const flashcardApi = {
  create: (token: string, studySetId: number, payload: CreateFlashcardPayload): Promise<Flashcard> => apiFetch(`/v1/study-sets/${studySetId}/flashcards`, token, { method: "POST", body: JSON.stringify(payload) }),
  add: (token: string, studySetId: number, payload: CreateFlashcardPayload): Promise<Flashcard> => apiFetch(`/v1/study-sets/${studySetId}/flashcards`, token, { method: "POST", body: JSON.stringify(payload) }),
  listPaged: (
    token: string,
    studySetId: number,
    page = 1,
    perPage = 50,
    search?: string,
    signal?: AbortSignal,
  ): Promise<FlashcardListResult> =>
    apiFetch(
      `/v1/study-sets/${studySetId}/flashcards`,
      token,
      { signal },
      { page, per_page: perPage, search: search?.trim() || undefined },
    ),
  bulkSave: (token: string, studySetId: number, cards: BulkFlashcardItem[]): Promise<BulkSaveResult> => apiFetch(`/v1/study-sets/${studySetId}/flashcards/bulk`, token, { method: "POST", body: JSON.stringify({ cards }) }),
  update: (token: string, id: number, payload: UpdateFlashcardPayload): Promise<Flashcard> => apiFetch(`/v1/flashcards/${id}`, token, { method: "PUT", body: JSON.stringify(payload) }),
  delete: (token: string, id: number): Promise<void> => apiFetch(`/v1/flashcards/${id}`, token, { method: "DELETE" }),
  toggleStar: (token: string, id: number): Promise<Flashcard> => apiFetch(`/v1/flashcards/${id}/star`, token, { method: "POST" }),
};

export const massifApi = {
  search: (token: string, q: string, signal?: AbortSignal): Promise<{ results: MassifExample[] }> =>
    apiFetch("/v1/massif", token, { signal }, { q: q.trim() }),
};

export const kanjiNoteApi = {
  get: (token: string, char: string, signal?: AbortSignal): Promise<{ kanji: string; note: string }> =>
    apiFetch("/v1/me/kanji-notes", token, { signal }, { char }),
  save: (token: string, kanji: string, note: string): Promise<{ kanji: string; note: string }> =>
    apiFetch("/v1/me/kanji-notes", token, { method: "PUT", body: JSON.stringify({ kanji, note }) }),
};

export type FolderSummary = { id: number; title: string; description: string; studySetCount: number; createdAt: string; updatedAt: string };
export type FolderDetail = FolderSummary & { studySets: StudySet[] };
export type FolderListParams = { search?: string; sort?: "updated" | "created" | "title"; page?: number; per_page?: number };
export type FolderListResult = { items: FolderSummary[]; total: number; page: number; perPage: number; totalPages: number };
export type CreateFolderInput = { title: string; description?: string };
export type UpdateFolderInput = CreateFolderInput;
export const folderApi = {
  listFolders: (token: string, params?: FolderListParams): Promise<FolderListResult> => apiFetch("/v1/folders", token, {}, params),
  createFolder: (token: string, payload: CreateFolderInput): Promise<FolderSummary> => apiFetch("/v1/folders", token, { method: "POST", body: JSON.stringify(payload) }),
  getFolder: (token: string, id: number): Promise<FolderDetail> => apiFetch(`/v1/folders/${id}`, token),
  updateFolder: (token: string, id: number, payload: UpdateFolderInput): Promise<FolderSummary> => apiFetch(`/v1/folders/${id}`, token, { method: "PUT", body: JSON.stringify(payload) }),
  deleteFolder: (token: string, id: number): Promise<void> => apiFetch(`/v1/folders/${id}`, token, { method: "DELETE" }),
  addStudySetToFolder: (token: string, folderId: number, studySetId: number): Promise<void> => apiFetch(`/v1/folders/${folderId}/study-sets`, token, { method: "POST", body: JSON.stringify({ studySetId }) }),
  removeStudySetFromFolder: (token: string, folderId: number, studySetId: number): Promise<void> => apiFetch(`/v1/folders/${folderId}/study-sets/${studySetId}`, token, { method: "DELETE" }),
  getLinkedSets: (token: string, folderId: number): Promise<StudySet[]> => apiFetch(`/v1/folders/${folderId}/linked-sets`, token),
  linkExternalSet: (token: string, folderId: number, studySetId: number): Promise<void> => apiFetch(`/v1/folders/${folderId}/linked-sets`, token, { method: "POST", body: JSON.stringify({ studySetId }) }),
  unlinkExternalSet: (token: string, folderId: number, studySetId: number): Promise<void> => apiFetch(`/v1/folders/${folderId}/linked-sets/${studySetId}`, token, { method: "DELETE" }),
};

export type FolderRelatedSet = { id: number; title: string; contentType: ContentType; isLinked?: boolean };
export type FolderSetsResponse = { sets: FolderRelatedSet[]; folderIds: number[] };
export type AutoAnalyzeVocabResult = {
  found: Array<{ flashcardId: number; term: string; definition: string; studySetId: number; alreadyLinked: boolean }>;
  created: Array<{ flashcardId: number; term: string; definition?: string; studySetId: number }>;
  tempSetId?: number;
};
export type LinkedGrammarPoint = {
  grammarSetId: number;
  grammarSetTitle: string;
  pointIndex: number;
  title: string;
  meaning: string;
  usage?: string;
  examples?: Array<{ sentence: string; reading?: string; translation?: string }>;
};
export type AutoAnalyzeGrammarResult = {
  found: Array<{ grammarSetId: number; grammarSetTitle: string; pointIndex: number; title: string; meaning: string; alreadyLinked: boolean }>;
};
export const questionLinkApi = {
  folderSets: (token: string, studySetId: number): Promise<FolderSetsResponse> =>
    apiFetch(`/v1/study-sets/${studySetId}/folder-sets`, token),
  getLinkedVocab: (token: string, studySetId: number, questionKey: string): Promise<Flashcard[]> =>
    apiFetch(`/v1/study-sets/${studySetId}/question-vocabulary`, token, {}, { question: questionKey, detail: 1 }),
  updateVocabLinks: (token: string, studySetId: number, questionKey: string, cardIds: number[], remove: boolean): Promise<void> =>
    apiFetch(`/v1/study-sets/${studySetId}/question-vocabulary`, token, {
      method: "POST",
      body: JSON.stringify({ cardIds, remove }),
    }, { question: questionKey }),
  autoAnalyzeVocab: (
    token: string,
    studySetId: number,
    payload: { questionKey: string; questionText: string; correctAnswer?: string | null; audioLanguage?: string | null; createTemp?: boolean },
  ): Promise<AutoAnalyzeVocabResult> =>
    apiFetch(`/v1/study-sets/${studySetId}/question-vocabulary/auto-analyze`, token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getLinkedGrammar: (token: string, studySetId: number, questionKey: string): Promise<LinkedGrammarPoint[]> =>
    apiFetch(`/v1/study-sets/${studySetId}/question-grammar`, token, {}, { question: questionKey }),
  updateGrammarLinks: (
    token: string,
    studySetId: number,
    questionKey: string,
    links: Array<{ grammarSetId: number; pointIndex: number }>,
    remove: boolean,
  ): Promise<void> =>
    apiFetch(`/v1/study-sets/${studySetId}/question-grammar`, token, {
      method: "POST",
      body: JSON.stringify({ links, remove }),
    }, { question: questionKey }),
  autoAnalyzeGrammar: (
    token: string,
    studySetId: number,
    payload: { questionKey: string; questionText: string; correctAnswer?: string | null; answerExplanation?: string | null },
  ): Promise<AutoAnalyzeGrammarResult> =>
    apiFetch(`/v1/study-sets/${studySetId}/question-grammar/auto-analyze`, token, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
};

export type LearningMode = "flashcards" | "learn" | "test" | "match";
export type LearningProgress = { id: number; userId: number; studySetId: number; mode: LearningMode; score: number; total: number; completedAt: string | null; createdAt: string };

export type QuizGeneratedItem = {
  id: string;
  flashcardId: number;
  kind: "term" | "definition" | "question" | "pair";
  text?: string;
  term?: string;
  definition?: string;
  choices?: string[];
  pairId?: string;
  starred?: boolean;
  position?: number;
};
export type QuizGenerateResponse = {
  mode: LearningMode;
  seed: number;
  items: QuizGeneratedItem[];
  total: number; // tổng số thẻ thật trong study set (trước khi limit/offset)
  contractVersion: string;
};
export type QuizAnswer = {
  flashcardId: number;
  submitted?: string;
  answerTerm?: boolean;
  ignoreParentheses?: boolean;
  selectedIndex?: number;
  pairId?: string;
  matchedFlashcardId?: number;
  attempts: number;
  responseTimeMs?: number;
};
export type QuizEvaluateResponse = {
  mode: LearningMode;
  seed: number;
  score: number;
  total: number;
  cardResults: Array<{ flashcardId: number; correct: boolean; attempts: number; responseTimeMs?: number }>;
  contractVersion: string;
};
export const quizApi = {
  generate: (token: string, studySetId: number, payload: { mode: LearningMode; seed: number; limit?: number; offset?: number; options?: Record<string, unknown> }, signal?: AbortSignal): Promise<QuizGenerateResponse> =>
    apiFetch(`/v1/study-sets/${studySetId}/quiz/generate`, token, { method: "POST", body: JSON.stringify(payload), signal }),
  evaluate: (token: string, studySetId: number, payload: { mode: LearningMode; seed: number; limit: number; answers: QuizAnswer[] }, signal?: AbortSignal): Promise<QuizEvaluateResponse> =>
    apiFetch(`/v1/study-sets/${studySetId}/quiz/evaluate`, token, { method: "POST", body: JSON.stringify(payload), signal }),
  create: async (token: string, payload: CreateStudySetPayload & { questions?: QuizQuestionPayload[] }): Promise<StudySet> => {
    const set = await studySetApi.create(token, payload);
    if (payload.questions?.length) {
      await quizQuestionApi.bulkSave(token, set.id, payload.questions);
    }
    return studySetApi.get(token, set.id);
  },
};

export type ConvertToQuizPayload = {
  title?: string;
  direction?: "term_to_def" | "def_to_term" | "mixed" | "cloze";
  questionCount?: number;
  timeInSeconds?: number;
  visibility?: "private" | "public";
};

export type ConvertToFlashcardsPayload = {
  title?: string;
  strategy?: "qa" | "vocab";
  visibility?: "private" | "public";
};

export type ConvertSetResult = {
  studySetId: number;
  title: string;
  itemCount: number;
  sourceSetId: number;
  contentType: "quiz" | "flashcard";
};

export const convertApi = {
  toQuiz: (token: string, studySetId: number, payload: ConvertToQuizPayload = {}): Promise<ConvertSetResult> =>
    apiFetch(`/v1/study-sets/${studySetId}/convert/to-quiz`, token, { method: "POST", body: JSON.stringify(payload) }),
  toFlashcards: (token: string, studySetId: number, payload: ConvertToFlashcardsPayload = {}): Promise<ConvertSetResult> =>
    apiFetch(`/v1/study-sets/${studySetId}/convert/to-flashcards`, token, { method: "POST", body: JSON.stringify(payload) }),
};

export type ReviewCardItem = {
  flashcardId: number;
  studySetId: number;
  studySetTitle: string;
  term: string;
  definition: string;
  wrongCount: number;
  masteryLevel: number;
  reason: "due" | "weak";
};

export type MissedQuestionItem = {
  studySetId: number;
  studySetTitle: string;
  questionKey: string;
  questionText: string;
  wrongCount: number;
  totalAttempts: number;
  linkedVocabTerms: string[];
};

export type PersonalReviewQueue = {
  summary: {
    dueCardsCount: number;
    weakCardsCount: number;
    missedQuestionsCount: number;
    totalToReview: number;
  };
  dueCards: ReviewCardItem[];
  weakCards: ReviewCardItem[];
  missedQuestions: MissedQuestionItem[];
};

export const reviewQueueApi = {
  get: (token: string): Promise<PersonalReviewQueue> => apiFetch("/v1/me/review-queue", token),
  createSet: (
    token: string,
    payload: {
      title?: string;
      mode: "flashcard" | "quiz";
      flashcardIds?: number[];
      questions?: Array<{ studySetId: number; questionKey: string }>;
    },
  ): Promise<{ studySetId: number; title: string; itemCount: number; contentType: "flashcard" | "quiz" }> =>
    apiFetch("/v1/me/review-queue/create-set", token, { method: "POST", body: JSON.stringify(payload) }),
};

export type ServiceHealth = { name: string; url: string; status: string };
export async function fetchHealth(signal?: AbortSignal): Promise<ServiceHealth[]> { const data = await apiFetch<{ services: ServiceHealth[] }>("/healthz/services", "", { signal }); return data.services ?? []; }
export const healthApi = { check: () => apiFetch<{ service: string; status: string }>("/healthz", ""), services: () => apiFetch<{ services: ServiceHealth[] }>("/healthz/services", "") };

// --- Phase 7: Class & Activity API ---

export type CreateClassPayload = { name: string; description?: string; maxMembers?: number };
export type UpdateClassPayload = { name?: string; description?: string };

export const classApi = {
  list: (token: string): Promise<ClassSummary[]> => apiFetch("/v1/classes", token),
  create: (token: string, payload: CreateClassPayload): Promise<ClassDetail> => apiFetch("/v1/classes", token, { method: "POST", body: JSON.stringify(payload) }),
  get: (token: string, id: number): Promise<ClassDetail> => apiFetch(`/v1/classes/${id}`, token),
  update: (token: string, id: number, payload: UpdateClassPayload): Promise<ClassDetail> => apiFetch(`/v1/classes/${id}`, token, { method: "PUT", body: JSON.stringify(payload) }),
  delete: (token: string, id: number): Promise<void> => apiFetch(`/v1/classes/${id}`, token, { method: "DELETE" }),
  join: (token: string, code: string): Promise<JoinClassResponse> => apiFetch(`/v1/classes/${code}/join`, token, { method: "POST" }),
  resetInviteCode: (token: string, id: number): Promise<{ inviteCode: string }> => apiFetch(`/v1/classes/${id}/invite-code/reset`, token, { method: "POST" }),
};

export const memberApi = {
  list: (token: string, classId: number): Promise<ClassMember[]> => apiFetch(`/v1/classes/${classId}/members`, token),
  add: (token: string, classId: number, payload: { userId: number; role: string }): Promise<ClassMember> => apiFetch(`/v1/classes/${classId}/members`, token, { method: "POST", body: JSON.stringify(payload) }),
  updateRole: (token: string, classId: number, userId: number, role: string): Promise<void> => apiFetch(`/v1/classes/${classId}/members/${userId}`, token, { method: "PUT", body: JSON.stringify({ role }) }),
  remove: (token: string, classId: number, userId: number): Promise<void> => apiFetch(`/v1/classes/${classId}/members/${userId}`, token, { method: "DELETE" }),
  leave: (token: string, classId: number): Promise<void> => apiFetch(`/v1/classes/${classId}/members/me`, token, { method: "DELETE" }),
};

export const classStudySetApi = {
  list: (token: string, classId: number): Promise<ClassStudySet[]> => apiFetch(`/v1/classes/${classId}/study-sets`, token),
  add: (token: string, classId: number, studySetId: number, dueAt?: string): Promise<void> => apiFetch(`/v1/classes/${classId}/study-sets`, token, { method: "POST", body: JSON.stringify({ studySetId, dueAt }) }),
  remove: (token: string, classId: number, studySetId: number): Promise<void> => apiFetch(`/v1/classes/${classId}/study-sets/${studySetId}`, token, { method: "DELETE" }),
};

export type ClassVideo = { category?: string; id: number; title: string; youtubeId: string; source?: "youtube" | "sftp"; sizeBytes?: number; processingState?: "ready" | "processing" | "failed"; processingPercent?: number | null; processingStage?: "queued" | "preparing" | "encoding" | "storing" | "ready" | "failed"; audience: "all" | "selected"; viewerIds: number[] };
export type ClassVideoInput = { title: string; url: string; audience: "all" | "selected"; viewerIds: number[] };
export type VideoSubtitleMatch = {
  videoId: number;
  classId: number;
  className: string;
  title: string;
  source: "youtube" | "sftp";
  youtubeId?: string;
  kind: string;
  language: string;
  start: number;
  end: number;
  text: string;
};
export type VideoSubtitleSearchResponse = {
  query: string;
  matches: VideoSubtitleMatch[];
};
export const classVideoApi = {
  searchSubtitles: (token: string, q: string, limit = 12, signal?: AbortSignal): Promise<VideoSubtitleSearchResponse> =>
    apiFetch("/v1/classes/videos/search", token, { signal }, { q, limit }),
  setCategory: (token: string, classId: number, id: number, category: string): Promise<void> => apiFetch(`/v1/classes/${classId}/videos/${id}/category`, token, { method: "PUT", body: JSON.stringify({ category }) }),
  upload: async (token: string, classId: number, input: ClassVideoInput, file: File, onProgress?: (percent: number) => void): Promise<ClassVideo> => {
    if (file.size <= 0 || file.size > 1024 * 1024 * 1024) throw new Error("Video phải có dung lượng từ 1 byte đến 1 GiB.");
    const contentType = /\.webm$/i.test(file.name) ? "video/webm" : /\.mp4$/i.test(file.name) ? "video/mp4" : "";
    if (!contentType) throw new Error("Chỉ hỗ trợ file MP4 hoặc WebM.");
    const base = `/v1/classes/${classId}/videos/uploads`;
    const session = await apiFetch<{ uploadId: string; chunkSize: number }>(base, token, { method: "POST", body: JSON.stringify({ ...input, contentType, size: file.size }) });
    if (!Number.isSafeInteger(session.chunkSize) || session.chunkSize < 1 || session.chunkSize > 8 * 1024 * 1024) throw new Error("Cấu hình tải video không hợp lệ.");
    const path = `${base}/${session.uploadId}`;
    try {
      for (let offset = 0; offset < file.size;) {
        const end = Math.min(offset + session.chunkSize, file.size);
        let uploaded = false;
        for (let attempt = 0; attempt < 3 && !uploaded; attempt++) {
          try {
            await apiFetch(path, token, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: file.slice(offset, end), signal: AbortSignal.timeout(120000) }, { offset });
            uploaded = true;
          } catch (err) {
            if (err instanceof ApiError && err.status < 500 && err.status !== 409 && err.status !== 429) throw err;
            // A response may be lost after the server commits a chunk. Query its durable offset before retrying.
            await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
            const status = await apiFetch<{ received: number }>(path, token);
            if (status.received === end) uploaded = true;
            else if (status.received !== offset || attempt === 2) throw err;
          }
        }
        offset = end; onProgress?.(Math.round(offset * 100 / file.size));
      }
    } catch (err) {
      await apiFetch(path, token, { method: "DELETE" }).catch(() => {});
      throw err;
    }
    // Do not abort on an ambiguous completion error: the server may already have created the video.
    // Completion is idempotent and can safely be retried after a lost response.
    for (let attempt = 0; ; attempt++) {
      try { return await apiFetch<ClassVideo>(`${path}/complete`, token, { method: "POST" }); }
      catch (err) {
        if (attempt === 2 || (err instanceof ApiError && err.status < 500 && err.status !== 429)) throw err;
        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
      }
    }
  },
  playback: async (token: string, classId: number, id: number): Promise<string> => {
    const data = await apiFetch<{ path: string }>(`/v1/classes/${classId}/videos/${id}/playback`, token, { method: "POST" });
    return `${gatewayUrl}${data.path}`;
  },
  list: (token: string, classId: number): Promise<ClassVideo[]> => apiFetch(`/v1/classes/${classId}/videos`, token),
  save: (token: string, classId: number, input: ClassVideoInput | Pick<ClassVideoInput,"title"|"url">, id?: number): Promise<ClassVideo> => apiFetch(`/v1/classes/${classId}/videos${id ? `/${id}` : ""}`, token, { method: id ? "PUT" : "POST", body: JSON.stringify(input) }),
  remove: (token: string, classId: number, id: number): Promise<void> => apiFetch(`/v1/classes/${classId}/videos/${id}`, token, { method: "DELETE" }),
};

// ── Phase 3: class dashboard ───────────────────────────────────────────

export const classDashboardApi = {
  get: (token: string, classId: number): Promise<ClassDashboardResponse> =>
    apiFetch<ClassDashboardResponse>(`/v1/classes/${classId}/dashboard`, token),
  setLeaderboard: (token: string, classId: number, enabled: boolean): Promise<{ showLeaderboard: boolean }> =>
    apiFetch(`/v1/classes/${classId}/leaderboard`, token, { method: "PUT", body: JSON.stringify({ enabled }) }),
};

export const activityApi = {
  getFeed: (token: string, cursor?: string, limit?: number): Promise<ActivityFeedResponse> => apiFetch("/v1/activity", token, {}, { cursor, limit: limit?.toString() }),
};

export const walletApi = {
  getBalance: (token: string): Promise<WalletBalance> => apiFetch("/v1/wallet", token),
  getTransactions: (token: string, limit = 20, offset = 0): Promise<WalletTransactionList> =>
    apiFetch("/v1/wallet/transactions", token, {}, { limit, offset }),
};

export const paymentApi = {
  createOrder: (token: string, amountVnd: number): Promise<PaymentOrder> =>
    apiFetch("/v1/payments/orders", token, { method: "POST", body: JSON.stringify({ amountVnd }) }),
  listPendingOrders: (token: string): Promise<PendingDepositOrderList> =>
    apiFetch("/v1/payments/orders/pending", token),
  cancelOrder: (token: string, orderId: number): Promise<void> =>
    apiFetch(`/v1/payments/orders/${orderId}`, token, { method: "DELETE" }),
  getOrderStatus: (token: string, orderId: number): Promise<DepositOrderStatus> =>
    apiFetch(`/v1/payments/orders/${orderId}`, token),
};

export const entitlementApi = {
  checkAccess: (token: string, studySetId: number): Promise<StudySetAccessInfo> =>
    apiFetch("/v1/entitlements/check", token, {}, { study_set_id: studySetId }),
  purchase: (token: string, studySetId: number): Promise<PurchaseResult> =>
    apiFetch("/v1/entitlements/purchase", token, { method: "POST", body: JSON.stringify({ studySetId }) }),
};

export const priceApi = {
  update: (token: string, studySetId: number, payload: { pricingType: string; priceVnd: number }) =>
    apiFetch(`/v1/study-sets/${studySetId}/price`, token, { method: "PUT", body: JSON.stringify(payload) }),
};

export const adminApi = {
  listOrders: (token: string, limit = 50, offset = 0): Promise<AdminOrderList> =>
    apiFetch("/v1/admin/payments/orders", token, {}, { limit, offset }),
  listTransactions: (token: string, limit = 50, offset = 0): Promise<AdminTxList> =>
    apiFetch("/v1/admin/wallet/transactions", token, {}, { limit, offset }),
  credit: (token: string, userId: number, amountVnd: number, note: string, password: string): Promise<void> =>
    apiFetch("/v1/admin/wallet/credit", token, { method: "POST", headers: { "X-Admin-Password": password }, body: JSON.stringify({ userId, amountVnd, note }) }),
};

export type QuizQuestionPayload = {
  questionText: string;
  questionType: string;
  correctAnswer?: string;
  timeInSeconds?: number;
  audioUrl?: string;
  imageUrl?: string;
  srtText?: string;
  answerExplanation?: string;
  paragraphText?: string;
  subQuestions?: unknown;
  tags?: string[];
  options?: Array<{ text: string; position: number; isCorrect?: boolean }>;
  position: number;
};

export const quizQuestionApi = {
  list: (token: string, studySetId: number): Promise<QuizQuestion[]> =>
    apiFetch(`/v1/study-sets/${studySetId}/quiz-questions`, token),
  update: (token: string, studySetId: number, questionId: number, question: QuizQuestionPayload): Promise<void> =>
    apiFetch(`/v1/study-sets/${studySetId}/quiz-questions/${questionId}`, token, { method: "PUT", body: JSON.stringify(question) }),
  bulkSave: (token: string, studySetId: number, questions: QuizQuestionPayload[]): Promise<void> =>
    apiFetch(`/v1/study-sets/${studySetId}/quiz-questions`, token, { method: "PUT", body: JSON.stringify({ questions }) }),
  deleteByStudySet: (token: string, studySetId: number): Promise<void> =>
    apiFetch(`/v1/study-sets/${studySetId}/quiz-questions`, token, { method: "DELETE" }),
};

export const grammarApi = {
  create: (token: string, payload: CreateStudySetPayload & { grammarPoints?: unknown[] }): Promise<StudySet> =>
    studySetApi.create(token, payload),
};

export type ImportResult = { imported: number; errors: Array<{ row: number; field: string; reason: string }> };
async function uploadExcel(token: string, path: string, file: File): Promise<ImportResult> {
  const url = new URL(`${gatewayUrl}${path}`, window.location.origin);
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(url.toString(), {
    method: "POST",
    body: form,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const body = (await res.json().catch(() => ({}))) as ApiErrorBody & Partial<ImportResult>;
  if (res.ok || (res.status === 422 && Array.isArray(body.errors))) {
    return { imported: body.imported ?? 0, errors: body.errors ?? [] };
  }
  throw new ApiError(res.status, body.message ?? body.error ?? `Request failed ${res.status}`, body.code, body.field, body.requestId);
}
export const importApi = {
  flashcards: (token: string, studySetId: number, file: File): Promise<ImportResult> =>
    uploadExcel(token, `/v1/study-sets/${studySetId}/import/flashcards`, file),
  quiz: (token: string, studySetId: number, file: File): Promise<ImportResult> =>
    uploadExcel(token, `/v1/study-sets/${studySetId}/import/quiz`, file),
  templateUrl: (name: "flashcard_template.xlsx" | "quiz_template.xlsx"): string =>
    `/templates/${name}`,
};

export type Language = { code: string; name: string };
export const languageApi = {
  list: (token: string): Promise<Language[]> => apiFetch("/v1/languages", token),
};

export const ttsApi = {
  getAudio: async (token: string, text: string, lang: string): Promise<Blob> => {
    const url = new URL(`${gatewayUrl}/v1/tts`, window.location.origin);
    url.searchParams.set("text", text);
    url.searchParams.set("lang", lang);
    const res = await fetch(url.toString(), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new ApiError(res.status, `Request failed ${res.status}`);
    return res.blob();
  },
};// ── Phase 2: personal dashboard statistics ──────────────────────────────

export const statsApi = {
  studyStats: (token: string, days?: number): Promise<StudyStats> =>
    apiFetch<StudyStats>("/v1/me/study-stats", token, {}, days ? { days } : undefined),
};

// ── Phase 4: admin console (IAM + users + audit) ───────────────────────

export type AdminRole = { policy?: { Version: string; Statements: Array<{Effect: string; Actions: string[]; Resources: string[]; Condition?: Record<string, string>}> }; id: number; key: string; name: string; description: string; kind: string; orgId?: number };
export type AdminAssignment = {
  id: number;
  principalType: string;
  principalId: number;
  roleKey: string;
  scopeType: string;
  scopeId?: number;
  createdBy: number;
  createdAt: string;
  expiresAt?: string;
};
export type AdminUserRow = { platformRoles?: string[]; id: number; name: string; email: string; role: string; disabled: boolean; createdAt: string };
export type AdminAuditEntry = {
  id: number;
  actorId: number;
  action: string;
  resource: string;
  result: "allow" | "deny" | string;
  requestId?: string;
  ip?: string;
  detail?: unknown;
  at: string;
};

export type AdminOverview = {
  rangeDays: number;
  kpis: {
    totalUsers: number;
    newUsers: number;
    newUsersDeltaPct: number;
    activeUsers: number;
    activeUsersDeltaPct: number;
    assignments: number;
    auditEvents: number;
    deniedAttempts: number;
  };
  series: Array<{ date: string; newUsers: number; activeUsers: number }>;
};

export const adminIamApi = {
  overview: (token: string, rangeDays?: number): Promise<AdminOverview> =>
    apiFetch("/v1/admin/overview", token, {}, rangeDays ? { range: `${rangeDays}d` } : undefined),
  listRoles: (token: string): Promise<{ roles: AdminRole[] }> => apiFetch("/v1/admin/roles", token),
  listAssignments: (token: string, params?: { userId?: number; roleKey?: string; limit?: number; offset?: number }): Promise<{ assignments: AdminAssignment[] }> =>
    apiFetch("/v1/admin/assignments", token, {}, params),
  assignRole: (token: string, payload: { userId: number; roleKey: string; scopeType?: string; scopeId?: number | null; password?: string }): Promise<AdminAssignment> =>
    apiFetch("/v1/admin/assignments", token, { method: "POST", headers: { "X-Admin-Password": payload.password ?? "" }, body: JSON.stringify({ ...payload, password: undefined }) }),
  revokeRole: (token: string, assignmentId: number): Promise<void> =>
    apiFetch(`/v1/admin/assignments/${assignmentId}`, token, { method: "DELETE" }),
  listUsers: (token: string, params?: { search?: string; role?: string; status?: string; limit?: number; offset?: number }): Promise<{ users: AdminUserRow[]; total: number }> =>
    apiFetch("/v1/admin/users", token, {}, params),
  disableUser: (token: string, userId: number): Promise<AdminUserRow> =>
    apiFetch(`/v1/admin/users/${userId}/disable`, token, { method: "POST" }),
  enableUser: (token: string, userId: number): Promise<AdminUserRow> =>
    apiFetch(`/v1/admin/users/${userId}/enable`, token, { method: "POST" }),
  listAudit: (token: string, params?: { actorId?: number; action?: string; limit?: number; offset?: number }): Promise<{ entries: AdminAuditEntry[] }> =>
    apiFetch("/v1/admin/audit", token, {}, params),
};

export { adminApi as adminPaymentsApi };

export type { ActivityFeedResponse,
  AuthResponse,
  ClassDashboardResponse,
  ClassDetail,
  ClassMember,
  ClassStudySet,
  ClassSummary,
  DraftCard,
  Flashcard,
  JoinClassResponse,
  StudySet,
  User,
} from "../../types";

export type ClassDocument = { id: number; name: string; contentType: string; sizeBytes: number; createdAt: string };
export const classDocumentApi = {
  list: (token: string, classId: number): Promise<ClassDocument[]> => apiFetch(`/v1/classes/${classId}/documents`, token),
  upload: (token: string, classId: number, file: File): Promise<ClassDocument> => {
    if (!/\.(pdf|docx?|pptx?|xlsx?)$/i.test(file.name)) return Promise.reject(new Error("Chỉ hỗ trợ PDF, Word, PowerPoint và Excel."));
    if (!file.size || file.size > 20 * 1024 * 1024) return Promise.reject(new Error("Tài liệu phải có dung lượng từ 1 byte đến 20 MiB."));
    return apiFetch(`/v1/classes/${classId}/documents`, token, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file }, { name: file.name });
  },
  remove: (token: string, classId: number, id: number): Promise<void> => apiFetch(`/v1/classes/${classId}/documents/${id}`, token, { method: "DELETE" }),
  download: async (token: string, classId: number, doc: ClassDocument): Promise<void> => {
    const res = await fetch(`${gatewayUrl}/v1/classes/${classId}/documents/${doc.id}`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) { const body = await res.json().catch(() => ({})); throw new ApiError(res.status, body.message ?? body.error ?? "Không tải được tài liệu."); }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a"); a.href = url; a.download = doc.name; document.body.appendChild(a); a.click(); a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
};
