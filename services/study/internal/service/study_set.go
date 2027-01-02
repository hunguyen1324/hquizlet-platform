// Package service contains business logic for the study service.
// Handlers should never call repository directly; all logic goes here.
package service

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/model"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/repository"
)

type StudySetService struct {
	sets    repository.StudySets
	cards   repository.Flashcards
	limiter ContentLimiter
	policy  ContentPolicy
}

// ContentLimiter charges n units to a shared (multi-replica) fixed-window counter.
type ContentLimiter interface {
	AllowN(ctx context.Context, uid int64, bucket string, n, max int, window time.Duration) error
}

// ContentPolicy holds anti-bulk-collection thresholds for non-owner readers.
// These are abuse limits, not product quotas; tune from telemetry.
type ContentPolicy struct {
	MaxPageSize    int           // hard cap per request for non-owners
	RequestsPerMin int           // content requests per account per minute
	CardsPerWindow int           // delivered cards per account per CardWindow
	CardWindow     time.Duration // window for CardsPerWindow
	EnforceLimits  bool          // false = log only (observe-first rollout)
}

// DefaultContentPolicy mirrors the starting values from the protection plan.
// Rate budgets start in observe-only mode (log, do not block); the page-size
// cap and all permission checks are always enforced regardless of this flag.
func DefaultContentPolicy() ContentPolicy {
	return ContentPolicy{MaxPageSize: 20, RequestsPerMin: 60, CardsPerWindow: 300, CardWindow: 10 * time.Minute, EnforceLimits: false}
}

// ChargeContent is used by the Quiz service after it delivers n cards from a
// set to userID. Access is re-verified here; owners are exempt.
func (s *StudySetService) ChargeContent(ctx context.Context, id, userID int64, n int) error {
	if err := requireUserID(userID); err != nil {
		return err
	}
	set, err := s.sets.Get(ctx, id)
	if err != nil {
		return err
	}
	if set.UserID == userID {
		return nil
	}
	if set.Visibility == "private" || set.ContentType == "quiz" {
		return ErrForbidden
	}
	if n < 1 || n > 5000 {
		return ErrValidation
	}
	return s.chargeContent(ctx, userID, id, n)
}

func NewStudySetService(sets repository.StudySets, cards repository.Flashcards) *StudySetService {
	return &StudySetService{sets: sets, cards: cards, policy: DefaultContentPolicy()}
}

// WithLimiter enables content budgets for non-owner flashcard reads.
func (s *StudySetService) WithLimiter(l ContentLimiter, p ContentPolicy) *StudySetService {
	s.limiter, s.policy = l, p
	return s
}

// chargeContent reserves budget BEFORE content is returned. Only genuine
// over-limit results are enforced; limiter infrastructure errors fail open
// for the learning flow (access checks have already passed) and are logged.
func (s *StudySetService) chargeContent(ctx context.Context, uid int64, setID int64, cards int) error {
	if s.limiter == nil {
		return nil
	}
	p := s.policy
	check := func(err error, bucket string) error {
		if err == nil {
			return nil
		}
		if errors.Is(err, repository.ErrQuizRateLimit) {
			log.Printf("[content-protection] event=content_rate_limited user=%d set=%d bucket=%s cards=%d enforce=%t", uid, setID, bucket, cards, p.EnforceLimits)
			if p.EnforceLimits {
				return err
			}
			return nil
		}
		log.Printf("[content-protection] limiter_error bucket=%s err=%v", bucket, err)
		return nil
	}
	if err := check(s.limiter.AllowN(ctx, uid, "cards_req", 1, p.RequestsPerMin, time.Minute), "cards_req"); err != nil {
		return err
	}
	return check(s.limiter.AllowN(ctx, uid, "cards_content", cards, p.CardsPerWindow, p.CardWindow), "cards_content")
}

// List returns only study sets owned by the authenticated user.
func (s *StudySetService) List(ctx context.Context, userID int64) ([]model.StudySet, error) {
	if err := requireUserID(userID); err != nil {
		return nil, err
	}
	return s.sets.List(ctx, userID)
}

// ListWithFilter returns only study sets owned by the authenticated user.
func (s *StudySetService) ListWithFilter(ctx context.Context, userID int64, f model.StudySetFilter) (model.StudySetListResult, error) {
	if err := requireUserID(userID); err != nil {
		return model.StudySetListResult{}, err
	}
	return s.sets.ListWithFilter(ctx, userID, f)
}

// GetWithCards returns a study set along with a first page of flashcards (max 50).
// For large sets, callers should use GetFlashcardsPaged for subsequent pages.
// Visibility enforcement: private sets return 403 to non-owners.
func (s *StudySetService) GetWithCards(ctx context.Context, id, userID int64) (model.StudySet, error) {
	set, err := s.sets.Get(ctx, id)
	if err != nil {
		return model.StudySet{}, err
	}
	// Ownership or visibility check
	if userID == 0 {
		return model.StudySet{}, ErrUnauthorized
	}
	if set.UserID != userID && set.Visibility == "private" {
		return model.StudySet{}, ErrForbidden
	}
	if set.ContentType == "quiz" {
		set.Flashcards = nil
		return set, nil
	}
	// Load first page inline for backward compat; detail page lazy-loads more.
	// Non-owners get a smaller preview and the content budget is charged.
	perPage := 50
	if set.UserID != userID {
		perPage = s.policy.MaxPageSize
	}
	cards, total, err := s.cards.ListByStudySetPaged(ctx, id, 1, perPage)
	if err != nil {
		return model.StudySet{}, err
	}
	if set.UserID != userID {
		if err := s.chargeContent(ctx, userID, id, len(cards)); err != nil {
			return model.StudySet{}, err
		}
	}
	set.Flashcards = cards
	set.FlashcardCount = total
	return set, nil
}

// GetAllCardsForInternal returns a study set with ALL its flashcards loaded
// (no pagination cap). Used exclusively by internal callers (e.g. the Quiz
// service) that need the complete deck to generate quiz items — unlike
// GetWithCards, which intentionally caps the embedded array at 50 cards
// for the public detail page preview.
// Visibility enforcement mirrors GetWithCards: private sets return 403 to non-owners.
func (s *StudySetService) GetAllCardsForInternal(ctx context.Context, id, userID int64) (model.StudySet, error) {
	set, err := s.sets.Get(ctx, id)
	if err != nil {
		return model.StudySet{}, err
	}
	if userID == 0 {
		return model.StudySet{}, ErrUnauthorized
	}
	if set.UserID != userID && set.Visibility == "private" {
		return model.StudySet{}, ErrForbidden
	}
	if set.ContentType == "quiz" && set.UserID != userID {
		return model.StudySet{}, ErrForbidden
	}
	cards, err := s.cards.ListByStudySet(ctx, id)
	if err != nil {
		return model.StudySet{}, err
	}
	set.Flashcards = cards
	set.FlashcardCount = len(cards)
	return set, nil
}

// GetFlashcardsPaged returns a paginated page of flashcards for a study set.
// Enforces visibility the same way GetWithCards does.
func (s *StudySetService) GetFlashcardsPaged(ctx context.Context, id, userID int64, f model.FlashcardFilter) (model.FlashcardListResult, error) {
	set, err := s.sets.Get(ctx, id)
	if err != nil {
		return model.FlashcardListResult{}, err
	}
	if userID == 0 {
		return model.FlashcardListResult{}, ErrUnauthorized
	}
	if set.UserID != userID && set.Visibility == "private" {
		return model.FlashcardListResult{}, ErrForbidden
	}
	if set.ContentType == "quiz" && set.UserID != userID {
		return model.FlashcardListResult{}, ErrForbidden
	}
	maxPer := 200
	if set.UserID != userID {
		maxPer = s.policy.MaxPageSize
	}
	page, perPage := model.ClampPage(f.Page, f.PerPage, maxPer)
	search := strings.TrimSpace(f.Search)
	var items []model.Flashcard
	var total int
	if search != "" {
		if searcher, ok := s.cards.(repository.FlashcardSearcher); ok {
			items, total, err = searcher.SearchByStudySetPaged(ctx, id, search, page, perPage)
		} else {
			var all []model.Flashcard
			all, err = s.cards.ListByStudySet(ctx, id)
			if err == nil {
				needle := strings.ToLower(search)
				filtered := make([]model.Flashcard, 0)
				for _, c := range all {
					if strings.Contains(strings.ToLower(c.Term), needle) ||
						strings.Contains(strings.ToLower(c.Definition), needle) ||
						strings.Contains(strings.ToLower(c.ExampleSentence), needle) ||
						strings.Contains(strings.ToLower(c.HintExplanation), needle) {
						filtered = append(filtered, c)
					}
				}
				total = len(filtered)
				start := (page - 1) * perPage
				if start < total {
					end := start + perPage
					if end > total {
						end = total
					}
					items = filtered[start:end]
				} else {
					items = []model.Flashcard{}
				}
			}
		}
	} else {
		items, total, err = s.cards.ListByStudySetPaged(ctx, id, page, perPage)
	}
	if err != nil {
		return model.FlashcardListResult{}, err
	}
	if set.UserID != userID {
		if err := s.chargeContent(ctx, userID, id, len(items)); err != nil {
			return model.FlashcardListResult{}, err
		}
	}
	return model.FlashcardListResult{
		Items: items,
		PageMeta: model.PageMeta{
			Page:       page,
			PerPage:    perPage,
			Total:      total,
			TotalPages: model.CalcTotalPages(total, perPage),
		},
	}, nil
}

func (s *StudySetService) Create(ctx context.Context, userID int64, in model.CreateStudySetInput) (model.StudySet, error) {
	if err := requireUserID(userID); err != nil {
		return model.StudySet{}, err
	}
	in.Title = strings.TrimSpace(in.Title)
	in.Description = strings.TrimSpace(in.Description)
	if in.Title == "" {
		return model.StudySet{}, errors.New("title is required")
	}
	// Validate content_type
	switch in.ContentType {
	case "flashcard", "quiz", "grammar":
		// valid
	case "":
		in.ContentType = "flashcard"
	default:
		return model.StudySet{}, errors.New("contentType must be flashcard, quiz, or grammar")
	}
	// Validate visibility
	switch in.Visibility {
	case "public", "private":
		// valid
	case "":
		in.Visibility = "public"
	default:
		return model.StudySet{}, errors.New("visibility must be public or private")
	}
	if in.ContentType == "grammar" && len(in.GrammarPoints) > 0 {
		var points []struct {
			Title    string
			Meaning  string
			Usage    string
			Examples []struct {
				Sentence    string
				Reading     string
				Translation string
			}
		}
		if err := json.Unmarshal(in.GrammarPoints, &points); err != nil {
			return model.StudySet{}, ErrValidation
		}
		for _, point := range points {
			if strings.TrimSpace(point.Title) == "" || strings.TrimSpace(point.Meaning) == "" {
				return model.StudySet{}, ErrValidation
			}
		}
	}
	return s.sets.Create(ctx, userID, in)
}

func (s *StudySetService) Update(ctx context.Context, id, userID int64, in model.UpdateStudySetInput) (model.StudySet, error) {
	in.Title = strings.TrimSpace(in.Title)
	in.Description = strings.TrimSpace(in.Description)
	if in.Title == "" {
		return model.StudySet{}, errors.New("title is required")
	}
	// Validate visibility
	switch in.Visibility {
	case "public", "private":
		// valid
	case "":
		in.Visibility = "public"
	default:
		return model.StudySet{}, errors.New("visibility must be public or private")
	}
	if err := s.checkOwner(ctx, id, userID); err != nil {
		return model.StudySet{}, err
	}
	return s.sets.Update(ctx, id, in)
}

func (s *StudySetService) Delete(ctx context.Context, id, userID int64) error {
	if err := s.checkOwner(ctx, id, userID); err != nil {
		return err
	}
	return s.sets.Delete(ctx, id)
}

// checkOwner never accepts zero/invalid user IDs as an authorization bypass.
func (s *StudySetService) checkOwner(ctx context.Context, id, userID int64) error {
	if err := requireUserID(userID); err != nil {
		return err
	}
	ok, err := s.sets.IsOwner(ctx, id, userID)
	if err != nil {
		return err
	}
	if !ok && !hasStudyWritePermission(ctx, userID, id) {
		return ErrForbidden
	}
	return nil
}

// ErrUnauthorized is returned when no authenticated user ID is available.
var ErrUnauthorized = errors.New("unauthorized")
var ErrForbidden = errors.New("forbidden")
var ErrValidation = errors.New("validation error")
