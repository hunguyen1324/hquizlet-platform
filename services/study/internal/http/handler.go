// Package http contains HTTP handlers for the study service.
package http

import (
	"database/sql"
	"encoding/json"
	"errors"
	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/graph"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/pkg/cache"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/model"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/repository"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/service"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/storage"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/templates"
)

type Handler struct {
	stt           *transcriptionClient
	graph         *graph.Client
	protectedQuiz *service.ProtectedQuizService
	quizAudio     *storage.QuizAudio
	sets          *service.StudySetService
	cards         *service.FlashcardService
	folders       *service.FolderService
	progress      *service.ProgressService
	quizQuestions *service.QuizQuestionService
	importSvc     *service.ImportService
	importJobSvc  *service.ImportJobService
	stats         *service.StatsService
	admin         *service.AdminService
	db            *sql.DB
	cache         *cache.Cache
	markSecret    []byte
}

func New(sets *service.StudySetService, cards *service.FlashcardService, folders *service.FolderService, progress *service.ProgressService, quizQuestions *service.QuizQuestionService, importSvc *service.ImportService, importJobSvc *service.ImportJobService, db *sql.DB) *Handler {
	return &Handler{sets: sets, cards: cards, folders: folders, progress: progress, quizQuestions: quizQuestions, importSvc: importSvc, importJobSvc: importJobSvc, db: db}
}

func (h *Handler) WithCache(c *cache.Cache) *Handler {
	h.cache = c
	return h
}

func (h *Handler) WithProtectedQuiz(s *service.ProtectedQuizService, audio *storage.QuizAudio) *Handler {
	h.protectedQuiz = s
	h.quizAudio = audio
	return h
}

// WithStats wires the dashboard statistics service (GET /v1/me/study-stats).
func (h *Handler) WithStats(s *service.StatsService) *Handler {
	h.stats = s
	return h
}

// WithAdmin wires the platform-wide admin content listing (ADM-06).
func (h *Handler) WithAdmin(a *service.AdminService) *Handler {
	h.admin = a
	return h
}

func (h *Handler) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /v1/quiz-audio", h.streamQuizAudio)
	mux.HandleFunc("GET /healthz", h.health)
	// Dashboard (Phase 2): personal study statistics & smart review queue.
	mux.HandleFunc("GET /v1/me/study-stats", h.studyStats)
	mux.HandleFunc("GET /v1/me/readings", h.readings)
	mux.HandleFunc("GET /v1/me/reading-quiz", h.readingQuiz)
	mux.HandleFunc("POST /v1/me/reading-quiz", h.readingQuiz)
	mux.HandleFunc("GET /v1/me/review-queue", h.personalReviewQueue)
	mux.HandleFunc("POST /v1/me/review-queue/create-set", h.createPersonalReviewSet)
	mux.HandleFunc("GET /v1/me/kanji-notes", h.getKanjiNotes)
	mux.HandleFunc("PUT /v1/me/kanji-notes", h.putKanjiNotes)
	mux.HandleFunc("GET /v1/massif", h.massifExamples)
	mux.HandleFunc("GET /v1/study-sets", h.listStudySets)
	mux.HandleFunc("POST /v1/study-sets", h.createStudySet)
	mux.HandleFunc("GET /v1/study-sets/viewer-mark", h.viewerMark)
	mux.HandleFunc("/v1/study-sets/", h.studySetRouter)
	mux.HandleFunc("/v1/flashcards/", h.flashcardRouter)
	mux.HandleFunc("GET /v1/folders", h.listFolders)
	mux.HandleFunc("POST /v1/folders", h.createFolder)
	mux.HandleFunc("/v1/folders/", h.folderRouter)
	// Phase 10: Template download (no auth required)
	mux.HandleFunc("GET /v1/templates/", h.templateRouter)
	// Progress routes – handled within studySetRouter via path inspection.
	// Phase 4 internal API: Quiz service fetches flashcards by ownership.
	mux.HandleFunc("/internal/study-sets/", h.internalRouter)
	// Phase 3 internal API: class dashboard reads batch progress summaries.
	mux.HandleFunc("GET /internal/progress/summary", h.internalProgressSummary)
	// F4 internal API: class mistake insights and review-set creation.
	mux.HandleFunc("/internal/insights/", h.internalInsightsRouter)

	// Async import job polling
	mux.HandleFunc("GET /v1/import/jobs", h.listImportJobs)
	mux.HandleFunc("GET /v1/import/jobs/", h.getImportJob)

	// Phase Learn-1: Quiz session management (list + delete).
	mux.HandleFunc("GET /v1/quiz-sessions", h.quizSessionsRouter)
	mux.HandleFunc("/v1/quiz-sessions/", h.quizSessionsRouter)

	// Admin console (ADM-06). The gateway already requires admin-console access; the service
	// re-checks dashboard:ViewAdmin with authz.Can before returning any row.
	mux.HandleFunc("GET /v1/admin/study-sets", h.adminListStudySets)
	mux.HandleFunc("GET /v1/admin/study-stats", authz.DailyMetricsHandler(h.db, "study"))
	mux.HandleFunc("GET /v1/admin/readings/neta", netaReadings())
	mux.HandleFunc("GET /v1/admin/study-system", h.adminSystem)
	mux.HandleFunc("GET /v1/admin/top-content", h.adminTopContent)
	mux.HandleFunc("GET /v1/admin/study-sets/{id}", h.adminModeration)
	mux.HandleFunc("POST /v1/admin/study-sets/{id}/moderation", h.adminModeration)
}

// adminListStudySets serves the platform-wide study-set list to admins only.
func (h *Handler) adminListStudySets(w http.ResponseWriter, r *http.Request) {
	if h.admin == nil {
		WriteError(w, http.StatusServiceUnavailable, "admin listing unavailable")
		return
	}
	limit := intQueryParam(r.URL.Query().Get("limit"), 25)
	if limit <= 0 || limit > 100 {
		limit = 25
	}
	offset := intQueryParam(r.URL.Query().Get("offset"), 0)
	if offset < 0 {
		offset = 0
	}
	rows, total, err := h.admin.ListStudySets(r.Context(), principalFromRequest(r), r.URL.Query().Get("search"), limit, offset)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]any{"studySets": rows, "total": total})
}

// studyStats returns the caller's learning statistics for the personal dashboard.
func (h *Handler) studyStats(w http.ResponseWriter, r *http.Request) {
	if h.stats == nil {
		WriteError(w, http.StatusServiceUnavailable, "statistics unavailable")
		return
	}
	userID := userIDFromHeader(r)
	days := intQueryParam(r.URL.Query().Get("days"), 0)
	stats, err := h.stats.Get(r.Context(), userID, days)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, stats)
}

func (h *Handler) health(w http.ResponseWriter, r *http.Request) {
	body := map[string]string{"service": "study", "status": "ok", "database": "ok"}
	status := http.StatusOK
	if err := h.db.PingContext(r.Context()); err != nil {
		status = http.StatusServiceUnavailable
		body["status"] = "degraded"
		body["database"] = "offline"
	}
	WriteJSON(w, status, body)
}

func (h *Handler) listStudySets(w http.ResponseWriter, r *http.Request) {
	userID := userIDFromHeader(r)
	q := r.URL.Query()
	filter := model.StudySetFilter{
		Search: strings.TrimSpace(q.Get("search")), SortBy: q.Get("sort"),
		ContentType: strings.TrimSpace(q.Get("content_type")),
		Page:        intQueryParam(q.Get("page"), 1), PerPage: intQueryParam(q.Get("per_page"), 20),
	}

	if userID == 0 && h.cache != nil {
		cacheKey := "study:sets:search:" + q.Encode()
		if val, err := h.cache.Get(r.Context(), cacheKey); err == nil && val != "" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(val))
			return
		}
	}

	result, err := h.sets.ListWithFilter(r.Context(), userID, filter)
	if err != nil {
		WriteServiceError(w, err)
		return
	}

	if userID == 0 && h.cache != nil {
		if b, err := json.Marshal(result); err == nil {
			cacheKey := "study:sets:search:" + q.Encode()
			h.cache.Set(r.Context(), cacheKey, string(b), 5*time.Minute)
		}
	}

	WriteJSON(w, http.StatusOK, result)
}

func (h *Handler) createStudySet(w http.ResponseWriter, r *http.Request) {
	var in model.CreateStudySetInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	set, err := h.sets.Create(r.Context(), userIDFromHeader(r), in)
	if err != nil {
		if isValidationError(err) {
			WriteError(w, http.StatusBadRequest, err.Error())
		} else {
			WriteServiceError(w, err)
		}
		return
	}
	WriteJSON(w, http.StatusCreated, set)
}

func (h *Handler) studySetRouter(w http.ResponseWriter, r *http.Request) {
	parts := PathParts(r.URL.Path, "/v1/study-sets/")
	if len(parts) == 0 {
		WriteError(w, http.StatusNotFound, "study set not found")
		return
	}
	setID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		WriteError(w, http.StatusBadRequest, "invalid study set id")
		return
	}

	if len(parts) >= 2 && parts[1] == "listening" {
		h.listeningRouter(w, r, setID, parts[2:])
		return
	}
	if len(parts) == 2 && parts[1] == "spaced-repetition" {
		h.spacedRepetition(w, r, setID)
		return
	}
	if len(parts) == 2 && (parts[1] == "related-kanji" || parts[1] == "kanji-graph") {
		h.relatedKanji(w, r, setID)
		return
	}
	if len(parts) == 2 && parts[1] == "folder-sets" {
		h.studySetFolderSets(w, r, setID)
		return
	}
	if len(parts) == 2 && parts[1] == "question-vocabulary" {
		h.questionVocabulary(w, r, setID)
		return
	}
	if len(parts) == 3 && parts[1] == "question-vocabulary" && parts[2] == "auto-analyze" {
		h.autoAnalyzeVocabulary(w, r, setID)
		return
	}
	if len(parts) == 2 && parts[1] == "question-grammar" {
		h.questionGrammar(w, r, setID)
		return
	}
	if len(parts) == 3 && parts[1] == "question-grammar" && parts[2] == "auto-analyze" {
		h.autoAnalyzeGrammar(w, r, setID)
		return
	}
	if len(parts) == 3 && parts[1] == "convert" && parts[2] == "to-quiz" {
		h.convertFlashcardsToQuiz(w, r, setID)
		return
	}
	if len(parts) == 3 && parts[1] == "convert" && parts[2] == "to-flashcards" {
		h.convertQuizToFlashcards(w, r, setID)
		return
	}
	if len(parts) >= 2 && parts[1] == "play" {
		h.protectedQuizRouter(w, r, setID, parts[2:])
		return
	}

	if len(parts) == 2 && parts[1] == "flashcards" {
		if r.Method == http.MethodPost {
			h.createFlashcard(w, r, setID)
		} else if r.Method == http.MethodGet {
			h.listFlashcardsPaged(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}
	if len(parts) == 3 && parts[1] == "flashcards" && parts[2] == "bulk" {
		if r.Method == http.MethodPost {
			h.bulkSaveFlashcards(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	// Phase 10: Quiz question routes
	if len(parts) == 2 && parts[1] == "quiz-questions" {
		if r.Method == http.MethodGet {
			h.listQuizQuestions(w, r, setID)
		} else if r.Method == http.MethodPost || r.Method == http.MethodPut {
			h.bulkSaveQuizQuestions(w, r, setID)
		} else if r.Method == http.MethodDelete {
			h.deleteQuizQuestions(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	if len(parts) == 3 && parts[1] == "quiz-questions" && r.Method == http.MethodPut {
		questionID, err := strconv.ParseInt(parts[2], 10, 64)
		if err != nil || questionID <= 0 {
			WriteError(w, http.StatusBadRequest, "invalid question ID")
			return
		}
		var input model.CreateQuizQuestionInput
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&input); err != nil {
			WriteError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		if err := h.quizQuestions.Update(r.Context(), setID, questionID, userIDFromHeader(r), input); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}

	// Phase 10: Import routes (sync — blocks until complete)
	if len(parts) == 3 && parts[1] == "import" && parts[2] == "flashcards" {
		if r.Method == http.MethodPost {
			h.importFlashcards(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}
	if len(parts) == 3 && parts[1] == "import" && parts[2] == "quiz" {
		if r.Method == http.MethodPost {
			h.importQuiz(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}
	// Async import routes — returns job immediately, worker runs in background.
	// POST /v1/study-sets/{id}/import/flashcards/async
	if len(parts) == 4 && parts[1] == "import" && parts[2] == "flashcards" && parts[3] == "async" {
		if r.Method == http.MethodPost {
			h.importFlashcardsAsync(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}
	// POST /v1/study-sets/{id}/import/quiz/async
	if len(parts) == 4 && parts[1] == "import" && parts[2] == "quiz" && parts[3] == "async" {
		if r.Method == http.MethodPost {
			h.importQuizAsync(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	// Progress sub-routes:
	//   POST /v1/study-sets/{id}/progress
	//   GET  /v1/study-sets/{id}/progress
	//   GET  /v1/study-sets/{id}/progress/latest
	if len(parts) == 2 && parts[1] == "progress" {
		switch r.Method {
		case http.MethodPost:
			h.saveProgress(w, r, setID)
		case http.MethodGet:
			h.getProgressSummary(w, r, setID)
		default:
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}
	if len(parts) == 3 && parts[1] == "progress" && parts[2] == "latest" {
		if r.Method == http.MethodGet {
			h.getLatestProgress(w, r, setID)
		} else {
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	userID := userIDFromHeader(r)
	switch r.Method {
	case http.MethodGet:
		// Ownership is mandatory: the authenticated user ID flows into the service.
		protectedHeaders(w)
		set, err := h.sets.GetWithCards(r.Context(), setID, userID)
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, set)
	case http.MethodPut:
		var in model.UpdateStudySetInput
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			WriteError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		set, err := h.sets.Update(r.Context(), setID, userID, in)
		if err != nil {
			if isValidationError(err) {
				WriteError(w, http.StatusBadRequest, err.Error())
			} else {
				WriteServiceError(w, err)
			}
			return
		}
		WriteJSON(w, http.StatusOK, set)
	case http.MethodDelete:
		if err := h.sets.Delete(r.Context(), setID, userID); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

// listFlashcardsPaged handles GET /v1/study-sets/{id}/flashcards?page=1&per_page=50&search=...
func (h *Handler) listFlashcardsPaged(w http.ResponseWriter, r *http.Request, studySetID int64) {
	protectedHeaders(w)
	q := r.URL.Query()
	search := strings.TrimSpace(q.Get("search"))
	if search == "" {
		search = strings.TrimSpace(q.Get("q"))
	}
	filter := model.FlashcardFilter{
		Search:  search,
		Page:    intQueryParam(q.Get("page"), 1),
		PerPage: intQueryParam(q.Get("per_page"), 50),
	}
	result, err := h.sets.GetFlashcardsPaged(r.Context(), studySetID, userIDFromHeader(r), filter)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

func (h *Handler) createFlashcard(w http.ResponseWriter, r *http.Request, studySetID int64) {
	var in model.CreateFlashcardInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	card, err := h.cards.Create(r.Context(), studySetID, userIDFromHeader(r), in)
	if err != nil {
		if isValidationError(err) {
			WriteError(w, http.StatusBadRequest, err.Error())
		} else {
			WriteServiceError(w, err)
		}
		return
	}
	WriteJSON(w, http.StatusCreated, card)
}

func (h *Handler) bulkSaveFlashcards(w http.ResponseWriter, r *http.Request, studySetID int64) {
	var in model.BulkSaveFlashcardsInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	result, err := h.cards.BulkSave(r.Context(), studySetID, userIDFromHeader(r), in)
	if err != nil {
		if isValidationError(err) {
			WriteError(w, http.StatusBadRequest, err.Error())
		} else {
			WriteServiceError(w, err)
		}
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

func (h *Handler) flashcardRouter(w http.ResponseWriter, r *http.Request) {
	parts := PathParts(r.URL.Path, "/v1/flashcards/")
	if len(parts) == 0 {
		WriteError(w, http.StatusNotFound, "flashcard not found")
		return
	}
	cardID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		WriteError(w, http.StatusBadRequest, "invalid flashcard id")
		return
	}
	if len(parts) == 2 && parts[1] == "star" && r.Method == http.MethodPost {
		card, err := h.cards.ToggleStar(r.Context(), cardID, userIDFromHeader(r))
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, card)
		return
	}
	userID := userIDFromHeader(r)
	switch r.Method {
	case http.MethodPut:
		var in model.UpdateFlashcardInput
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			WriteError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		card, err := h.cards.Update(r.Context(), cardID, userID, in)
		if err != nil {
			if isValidationError(err) {
				WriteError(w, http.StatusBadRequest, err.Error())
			} else {
				WriteServiceError(w, err)
			}
			return
		}
		WriteJSON(w, http.StatusOK, card)
	case http.MethodDelete:
		if err := h.cards.Delete(r.Context(), cardID, userID); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

func (h *Handler) listFolders(w http.ResponseWriter, r *http.Request) {
	userID := userIDFromHeader(r)
	q := r.URL.Query()
	filter := model.FolderFilter{
		Search:  strings.TrimSpace(q.Get("search")),
		SortBy:  q.Get("sort"),
		Page:    intQueryParam(q.Get("page"), 1),
		PerPage: intQueryParam(q.Get("per_page"), 20),
	}
	// If no pagination params were passed at all, keep backward-compat: any
	// client that expects a flat array will now get { items, page, perPage,
	// total, totalPages } – this is an intentional breaking change aligned
	// with the roadmap standard.
	result, err := h.folders.ListWithFilter(r.Context(), userID, filter)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

func (h *Handler) createFolder(w http.ResponseWriter, r *http.Request) {
	var in model.CreateFolderInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
		WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "body"})
		return
	}
	folder, err := h.folders.Create(r.Context(), userIDFromHeader(r), in)
	if err != nil {
		if errors.Is(err, service.ErrValidation) {
			WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "title"})
		} else {
			WriteServiceError(w, err)
		}
		return
	}
	WriteJSON(w, http.StatusCreated, folder)
}

func (h *Handler) folderRouter(w http.ResponseWriter, r *http.Request) {
	parts := PathParts(r.URL.Path, "/v1/folders/")
	if len(parts) == 0 {
		WriteError(w, http.StatusNotFound, "folder not found")
		return
	}
	folderID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil || folderID <= 0 {
		WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "folderId"})
		return
	}
	userID := userIDFromHeader(r)
	if len(parts) >= 2 && parts[1] == "linked-sets" {
		h.folderLinkedSetsRouter(w, r, folderID, userID, parts[2:])
		return
	}
	if len(parts) == 2 && parts[1] == "study-sets" && r.Method == http.MethodPost {
		var body struct {
			StudySetID int64 `json:"studySetId"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&body); err != nil || body.StudySetID <= 0 {
			WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "studySetId"})
			return
		}
		if err := h.folders.AddStudySet(r.Context(), folderID, body.StudySetID, userID); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	if len(parts) == 3 && parts[1] == "study-sets" && r.Method == http.MethodDelete {
		setID, err := strconv.ParseInt(parts[2], 10, 64)
		if err != nil || setID <= 0 {
			WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "studySetId"})
			return
		}
		if err := h.folders.RemoveStudySet(r.Context(), folderID, setID, userID); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	switch r.Method {
	case http.MethodGet:
		folder, err := h.folders.GetWithStudySets(r.Context(), folderID, userID)
		if err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, folder)
	case http.MethodPut:
		var in model.UpdateFolderInput
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&in); err != nil {
			WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "body"})
			return
		}
		folder, err := h.folders.Update(r.Context(), folderID, userID, in)
		if err != nil {
			if errors.Is(err, service.ErrValidation) {
				WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "title"})
			} else {
				WriteServiceError(w, err)
			}
			return
		}
		WriteJSON(w, http.StatusOK, folder)
	case http.MethodDelete:
		if err := h.folders.Delete(r.Context(), folderID, userID); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
	default:
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
	}
}

// ---------------------------------------------------------------------------
// Progress handlers
// ---------------------------------------------------------------------------

// saveProgress handles POST /v1/study-sets/{id}/progress.
// userID is read from the X-User-ID header set by the gateway (never trusted from body).
func (h *Handler) saveProgress(w http.ResponseWriter, r *http.Request, studySetID int64) {
	var in model.SaveProgressInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	session, err := h.progress.Save(r.Context(), userIDFromHeader(r), studySetID, in)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrConflict):
			WriteError(w, http.StatusConflict, "duplicate idempotency key: this session was already saved")
		case errors.Is(err, service.ErrUnauthorized):
			WriteError(w, http.StatusUnauthorized, "authentication required")
		case errors.Is(err, service.ErrForbidden):
			WriteError(w, http.StatusForbidden, "you do not have permission to perform this action")
		case errors.Is(err, repository.ErrNotFound):
			WriteError(w, http.StatusNotFound, "resource not found")
		default:
			if service.IsProgressValidationError(err) {
				WriteError(w, http.StatusUnprocessableEntity, err.Error())
			} else {
				WriteError(w, http.StatusInternalServerError, "internal server error")
			}
		}
		return
	}
	if len(in.CardResults) > 0 {
		items := make([]struct {
			FlashcardID int64
			Correct     bool
		}, 0, len(in.CardResults))
		for _, cr := range in.CardResults {
			items = append(items, struct {
				FlashcardID int64
				Correct     bool
			}{FlashcardID: cr.FlashcardID, Correct: cr.Correct})
		}
		h.syncFlashcardProgressAsync(userIDFromHeader(r), studySetID, items)
	}
	WriteJSON(w, http.StatusCreated, session)
}

// getProgressSummary handles GET /v1/study-sets/{id}/progress.
func (h *Handler) getProgressSummary(w http.ResponseWriter, r *http.Request, studySetID int64) {
	q := r.URL.Query()
	filter := model.ProgressFilter{
		Page:    intQueryParam(q.Get("page"), 1),
		PerPage: intQueryParam(q.Get("per_page"), 20),
	}
	summary, err := h.progress.GetSummary(r.Context(), userIDFromHeader(r), studySetID, filter)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, summary)
}

// getLatestProgress handles GET /v1/study-sets/{id}/progress/latest.
func (h *Handler) getLatestProgress(w http.ResponseWriter, r *http.Request, studySetID int64) {
	sessions, err := h.progress.GetLatest(r.Context(), userIDFromHeader(r), studySetID)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, sessions)
}

// ---------------------------------------------------------------------------
// Phase 10: Quiz Question handlers

func (h *Handler) listQuizQuestions(w http.ResponseWriter, r *http.Request, studySetID int64) {
	protectedHeaders(w)
	questions, err := h.quizQuestions.ListByStudySet(r.Context(), studySetID, userIDFromHeader(r))
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, questions)
}

func (h *Handler) bulkSaveQuizQuestions(w http.ResponseWriter, r *http.Request, studySetID int64) {
	var in model.BulkSaveQuizQuestionsInput
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<20)).Decode(&in); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid JSON body")
		return
	}
	if err := h.quizQuestions.BulkSave(r.Context(), studySetID, userIDFromHeader(r), in); err != nil {
		if isValidationError(err) {
			WriteError(w, http.StatusBadRequest, err.Error())
		} else {
			WriteServiceError(w, err)
		}
		return
	}
	WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *Handler) deleteQuizQuestions(w http.ResponseWriter, r *http.Request, studySetID int64) {
	if err := h.quizQuestions.DeleteByStudySet(r.Context(), studySetID, userIDFromHeader(r)); err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// ---------------------------------------------------------------------------
// Phase 10: Import handlers

func (h *Handler) importFlashcards(w http.ResponseWriter, r *http.Request, studySetID int64) {
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid multipart form")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		WriteError(w, http.StatusBadRequest, "file is required")
		return
	}
	defer file.Close()

	result, err := h.importSvc.ImportFlashcards(r.Context(), studySetID, userIDFromHeader(r), file)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	if len(result.Errors) > 0 {
		WriteJSON(w, http.StatusUnprocessableEntity, result)
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

func (h *Handler) importQuiz(w http.ResponseWriter, r *http.Request, studySetID int64) {
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		WriteError(w, http.StatusBadRequest, "invalid multipart form")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		WriteError(w, http.StatusBadRequest, "file is required")
		return
	}
	defer file.Close()

	result, err := h.importSvc.ImportQuiz(r.Context(), studySetID, userIDFromHeader(r), file)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	if len(result.Errors) > 0 {
		WriteJSON(w, http.StatusUnprocessableEntity, result)
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

// ---------------------------------------------------------------------------
// Async import handlers (returns job immediately; worker runs in background)

func (h *Handler) importFlashcardsAsync(w http.ResponseWriter, r *http.Request, studySetID int64) {
	file, err := multipartFileField(r, "file")
	if err != nil {
		WriteError(w, http.StatusBadRequest, "file is required")
		return
	}
	defer file.Close()

	job, err := h.importJobSvc.EnqueueFlashcards(r.Context(), studySetID, userIDFromHeader(r), file)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusAccepted, job)
}

func (h *Handler) importQuizAsync(w http.ResponseWriter, r *http.Request, studySetID int64) {
	file, err := multipartFileField(r, "file")
	if err != nil {
		WriteError(w, http.StatusBadRequest, "file is required")
		return
	}
	defer file.Close()

	job, err := h.importJobSvc.EnqueueQuiz(r.Context(), studySetID, userIDFromHeader(r), file)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusAccepted, job)
}

// GET /v1/import/jobs — list paginated jobs for the authenticated user.
// Query params: page, per_page, study_set_id, kind, status.
func (h *Handler) listImportJobs(w http.ResponseWriter, r *http.Request) {
	userID := userIDFromHeader(r)
	if userID == 0 {
		WriteError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	q := r.URL.Query()
	filter := model.ImportJobFilter{
		Page:    intQueryParam(q.Get("page"), 1),
		PerPage: intQueryParam(q.Get("per_page"), 20),
		Kind:    q.Get("kind"),
		Status:  q.Get("status"),
	}
	if rawSetID := q.Get("study_set_id"); rawSetID != "" {
		if id, err := strconv.ParseInt(rawSetID, 10, 64); err == nil && id > 0 {
			filter.StudySetID = id
		}
	}
	result, err := h.importJobSvc.ListJobsWithFilter(r.Context(), userID, filter)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, result)
}

// GET /v1/import/jobs/{id} — get a single job's current state.
func (h *Handler) getImportJob(w http.ResponseWriter, r *http.Request) {
	parts := PathParts(r.URL.Path, "/v1/import/jobs/")
	if len(parts) == 0 {
		WriteError(w, http.StatusNotFound, "not found")
		return
	}
	jobID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		WriteError(w, http.StatusBadRequest, "invalid job id")
		return
	}

	job, err := h.importJobSvc.GetJob(r.Context(), jobID)
	if errors.Is(err, repository.ErrNotFound) {
		WriteError(w, http.StatusNotFound, "job not found")
		return
	}
	if err != nil {
		WriteServiceError(w, err)
		return
	}

	// Ownership check: only the job owner can see it.
	if job.UserID != userIDFromHeader(r) {
		WriteError(w, http.StatusForbidden, "forbidden")
		return
	}
	WriteJSON(w, http.StatusOK, job)
}

// ---------------------------------------------------------------------------
// Phase 4: Internal API for Quiz service

// internalRouter handles /internal/study-sets/{id}/* routes.
func (h *Handler) internalRouter(w http.ResponseWriter, r *http.Request) {
	parts := PathParts(r.URL.Path, "/internal/study-sets/")
	if len(parts) == 0 {
		WriteError(w, http.StatusNotFound, "study set not found")
		return
	}
	setID, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		WriteError(w, http.StatusBadRequest, "invalid study set id")
		return
	}
	if len(parts) == 1 && r.Method == http.MethodGet {
		if !internalTokenOK(r) {
			WriteError(w, 401, "invalid internal token")
			return
		}
		var id, owner int64
		var title string
		if err := h.db.QueryRowContext(r.Context(), `SELECT id,user_id,title FROM study_sets WHERE id=$1 AND NOT moderation_hidden`, setID).Scan(&id, &owner, &title); err != nil {
			WriteError(w, 404, "study set not found")
			return
		}
		WriteJSON(w, 200, map[string]any{"id": id, "userId": owner, "title": title})
		return
	}
	if len(parts) == 2 && parts[1] == "flashcards" && r.Method == http.MethodGet {
		h.getFlashcardsInternal(w, r, setID)
		return
	}
	if len(parts) == 2 && parts[1] == "live-questions" && r.Method == http.MethodGet {
		h.getLiveQuestionsInternal(w, r, setID)
		return
	}
	if len(parts) == 2 && parts[1] == "charge" && r.Method == http.MethodPost {
		n, err := strconv.Atoi(r.URL.Query().Get("cards"))
		if err != nil {
			WriteError(w, http.StatusBadRequest, "invalid cards")
			return
		}
		if err := h.sets.ChargeContent(r.Context(), setID, userIDFromHeader(r), n); err != nil {
			WriteServiceError(w, err)
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	WriteError(w, http.StatusNotFound, "endpoint not found")
}

// getFlashcardsInternal returns all flashcards for a study set.
// Used by Quiz service to fetch cards by ownership via X-User-ID header.
func (h *Handler) getFlashcardsInternal(w http.ResponseWriter, r *http.Request, studySetID int64) {
	userID := userIDFromHeader(r)
	set, err := h.sets.GetAllCardsForInternal(r.Context(), studySetID, userID)
	if err != nil {
		WriteServiceError(w, err)
		return
	}
	WriteJSON(w, http.StatusOK, set)
}

// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Phase 10: Template download handler

func (h *Handler) templateRouter(w http.ResponseWriter, r *http.Request) {
	parts := PathParts(r.URL.Path, "/v1/templates/")
	if len(parts) == 0 {
		WriteError(w, http.StatusNotFound, "template not found")
		return
	}
	name := parts[0]
	if name != "flashcard_template.xlsx" && name != "quiz_template.xlsx" {
		WriteError(w, http.StatusNotFound, "template not found")
		return
	}

	if h.cache != nil {
		cacheKey := "study:templates:" + name
		if val, err := h.cache.Get(r.Context(), cacheKey); err == nil && val != "" {
			w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
			w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
			w.WriteHeader(http.StatusOK)
			w.Write([]byte(val))
			return
		}
	}

	data, err := templates.GetTemplate(name)
	if err != nil {
		WriteError(w, http.StatusNotFound, "template not found")
		return
	}

	b, err := io.ReadAll(data)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "error reading template")
		return
	}

	if h.cache != nil {
		cacheKey := "study:templates:" + name
		h.cache.Set(r.Context(), cacheKey, string(b), 24*time.Hour)
	}

	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.WriteHeader(http.StatusOK)
	w.Write(b)
}

func userIDFromHeader(r *http.Request) int64 {
	raw := r.Header.Get("X-User-ID")
	if raw == "" {
		return 0
	}
	id, _ := strconv.ParseInt(raw, 10, 64)
	return id
}

func isValidationError(err error) bool {
	return err != nil && !errors.Is(err, service.ErrForbidden) && !errors.Is(err, service.ErrUnauthorized)
}

func intQueryParam(s string, def int) int {
	if s == "" {
		return def
	}
	n, err := strconv.Atoi(s)
	if err != nil || n <= 0 {
		return def
	}
	return n
}

func (h *Handler) WithGraph(g *graph.Client) *Handler { h.graph = g; return h }
