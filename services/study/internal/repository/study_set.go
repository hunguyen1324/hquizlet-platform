package repository

import (
	"context"
	"database/sql"
	"errors"
	"strconv"

	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/model"
)

// ErrNotFound is returned when a requested resource does not exist.
var ErrNotFound = errors.New("resource not found")

// StudySetRepository performs all study_sets SQL operations.
type StudySetRepository struct {
	db *sql.DB
}

// NewStudySetRepository creates a new repository backed by db.
func NewStudySetRepository(db *sql.DB) *StudySetRepository {
	return &StudySetRepository{db: db}
}

// List returns all study sets for a user ordered by last updated.
func (r *StudySetRepository) List(ctx context.Context, userID int64) ([]model.StudySet, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT ss.id, ss.user_id, ss.title, ss.description, ss.thumbnail_url,
		       ss.content_type, ss.term_language, ss.definition_language, ss.visibility,
		       ss.created_at, ss.updated_at,
		       COUNT(f.id) AS flashcard_count
		FROM study_sets ss
		LEFT JOIN flashcards f ON f.study_set_id = ss.id
		WHERE ss.user_id = $1
		GROUP BY ss.id
		ORDER BY ss.updated_at DESC, ss.id DESC
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	sets := []model.StudySet{}
	for rows.Next() {
		var s model.StudySet
		if err := rows.Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ThumbnailURL,
			&s.ContentType, &s.TermLanguage, &s.DefinitionLanguage, &s.Visibility,
			&s.CreatedAt, &s.UpdatedAt, &s.FlashcardCount); err != nil {
			return nil, err
		}
		sets = append(sets, s)
	}
	return sets, rows.Err()
}

// ListAll is retained for repository compatibility but is not used by the service.
// Authenticated Study API operations must always be user-scoped.
func (r *StudySetRepository) ListAll(ctx context.Context) ([]model.StudySet, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT ss.id, ss.user_id, ss.title, ss.description, ss.thumbnail_url,
		       ss.content_type, ss.term_language, ss.definition_language, ss.visibility,
		       ss.created_at, ss.updated_at,
		       COUNT(f.id) AS flashcard_count
		FROM study_sets ss
		LEFT JOIN flashcards f ON f.study_set_id = ss.id
		GROUP BY ss.id
		ORDER BY ss.updated_at DESC, ss.id DESC
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	sets := []model.StudySet{}
	for rows.Next() {
		var s model.StudySet
		if err := rows.Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ThumbnailURL,
			&s.ContentType, &s.TermLanguage, &s.DefinitionLanguage, &s.Visibility,
			&s.CreatedAt, &s.UpdatedAt, &s.FlashcardCount); err != nil {
			return nil, err
		}
		sets = append(sets, s)
	}
	return sets, rows.Err()
}

// ListWithFilter returns paginated study sets for a user with optional search and sort.
func (r *StudySetRepository) ListWithFilter(ctx context.Context, userID int64, f model.StudySetFilter) (model.StudySetListResult, error) {
	perPage := f.PerPage
	if perPage <= 0 {
		perPage = 20
	}
	if perPage > 100 {
		perPage = 100
	}
	page := f.Page
	if page <= 0 {
		page = 1
	}
	offset := (page - 1) * perPage

	orderCol := "updated_at"
	switch f.SortBy {
	case "created":
		orderCol = "created_at"
	case "title":
		orderCol = "title"
	}

	args := []any{userID}
	whereExtra := ""
	if f.Search != "" {
		args = append(args, "%"+f.Search+"%")
		whereExtra = " AND title ILIKE $" + itoa(len(args))
	}
	if f.ContentType != "" {
		args = append(args, f.ContentType)
		whereExtra += " AND content_type = $" + itoa(len(args))
	}

	var total int
	countQ := "SELECT COUNT(*) FROM study_sets WHERE user_id = $1" + whereExtra
	if err := r.db.QueryRowContext(ctx, countQ, args...).Scan(&total); err != nil {
		return model.StudySetListResult{}, err
	}

	args = append(args, perPage, offset)
	limitN := itoa(len(args) - 1)
	offsetN := itoa(len(args))
	q := `SELECT ss.id, ss.user_id, ss.title, ss.description, ss.thumbnail_url,
		       ss.content_type, ss.term_language, ss.definition_language, ss.visibility,
		       ss.created_at, ss.updated_at,
		       COUNT(f.id) AS flashcard_count
		FROM study_sets ss
		LEFT JOIN flashcards f ON f.study_set_id = ss.id
		WHERE ss.user_id = $1` + whereExtra +
		` GROUP BY ss.id
		ORDER BY ss.` + orderCol + ` DESC, ss.id DESC
		LIMIT $` + limitN + ` OFFSET $` + offsetN

	rows, err := r.db.QueryContext(ctx, q, args...)
	if err != nil {
		return model.StudySetListResult{}, err
	}
	defer rows.Close()

	sets := []model.StudySet{}
	for rows.Next() {
		var s model.StudySet
		if err := rows.Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ThumbnailURL,
			&s.ContentType, &s.TermLanguage, &s.DefinitionLanguage, &s.Visibility,
			&s.CreatedAt, &s.UpdatedAt, &s.FlashcardCount); err != nil {
			return model.StudySetListResult{}, err
		}
		sets = append(sets, s)
	}
	if err := rows.Err(); err != nil {
		return model.StudySetListResult{}, err
	}

	totalPages := total / perPage
	if total%perPage != 0 {
		totalPages++
	}

	return model.StudySetListResult{
		Items:      sets,
		Total:      total,
		Page:       page,
		PerPage:    perPage,
		TotalPages: totalPages,
	}, nil
}

func itoa(n int) string {
	return strconv.Itoa(n)
}

// Get returns a single study set by id, without flashcards.
func (r *StudySetRepository) Get(ctx context.Context, id int64) (model.StudySet, error) {
	var s model.StudySet
	err := r.db.QueryRowContext(ctx, `
		SELECT id, user_id, title, description, thumbnail_url,
		       content_type, term_language, definition_language, visibility,
		       created_at, updated_at, grammar_points
		FROM study_sets WHERE id = $1 AND NOT moderation_hidden
	`, id).Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ThumbnailURL,
		&s.ContentType, &s.TermLanguage, &s.DefinitionLanguage, &s.Visibility,
		&s.CreatedAt, &s.UpdatedAt, &s.GrammarPoints)
	if errors.Is(err, sql.ErrNoRows) {
		return model.StudySet{}, ErrNotFound
	}
	return s, err
}

// GetOwned returns a study set only when it belongs to userID.
// Ownership is enforced directly in SQL.
func (r *StudySetRepository) GetOwned(ctx context.Context, id, userID int64) (model.StudySet, error) {
	var s model.StudySet
	err := r.db.QueryRowContext(ctx, `
		SELECT id, user_id, title, description, thumbnail_url,
		       content_type, term_language, definition_language, visibility,
		       created_at, updated_at, grammar_points
		FROM study_sets
		WHERE id = $1 AND user_id = $2
	`, id, userID).Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ThumbnailURL,
		&s.ContentType, &s.TermLanguage, &s.DefinitionLanguage, &s.Visibility,
		&s.CreatedAt, &s.UpdatedAt, &s.GrammarPoints)
	if errors.Is(err, sql.ErrNoRows) {
		return model.StudySet{}, ErrNotFound
	}
	return s, err
}

// Create inserts a new study set and returns the persisted record.
func (r *StudySetRepository) Create(ctx context.Context, userID int64, in model.CreateStudySetInput) (model.StudySet, error) {
	ct := in.ContentType
	if ct == "" {
		ct = "flashcard"
	}
	tl := in.TermLanguage
	if tl == "" {
		tl = "en-US"
	}
	dl := in.DefinitionLanguage
	if dl == "" {
		dl = "en-US"
	}
	vis := in.Visibility
	if vis == "" {
		vis = "public"
	}
	points := "[]"
	if ct == "grammar" && len(in.GrammarPoints) > 0 {
		points = string(in.GrammarPoints)
	}
	var s model.StudySet
	err := r.db.QueryRowContext(ctx, `
		INSERT INTO study_sets (user_id, title, description, content_type, term_language, definition_language, visibility, grammar_points)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, user_id, title, description, thumbnail_url,
		          content_type, term_language, definition_language, visibility,
		          created_at, updated_at, grammar_points
	`, userID, in.Title, in.Description, ct, tl, dl, vis, points).
		Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ThumbnailURL,
			&s.ContentType, &s.TermLanguage, &s.DefinitionLanguage, &s.Visibility,
			&s.CreatedAt, &s.UpdatedAt, &s.GrammarPoints)
	return s, err
}

// Update modifies an existing study set and returns the updated record.
func (r *StudySetRepository) Update(ctx context.Context, id int64, in model.UpdateStudySetInput) (model.StudySet, error) {
	var s model.StudySet
	err := r.db.QueryRowContext(ctx, `
		UPDATE study_sets
		SET title = $1, description = $2, thumbnail_url = $3,
		    term_language = $4, definition_language = $5, visibility = $6,
		    updated_at = now()
		WHERE id = $7
		RETURNING id, user_id, title, description, thumbnail_url,
		          content_type, term_language, definition_language, visibility,
		          created_at, updated_at
	`, in.Title, in.Description, in.ThumbnailURL,
		in.TermLanguage, in.DefinitionLanguage, in.Visibility, id).
		Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ThumbnailURL,
			&s.ContentType, &s.TermLanguage, &s.DefinitionLanguage, &s.Visibility,
			&s.CreatedAt, &s.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return model.StudySet{}, ErrNotFound
	}
	return s, err
}

// Delete removes a study set (cascades to flashcards via FK).
func (r *StudySetRepository) Delete(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx, "DELETE FROM study_sets WHERE id = $1 AND NOT moderation_hidden", id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// IsOwner checks whether userID is the owner of the study set.
func (r *StudySetRepository) IsOwner(ctx context.Context, id, userID int64) (bool, error) {
	var owner int64
	err := r.db.QueryRowContext(ctx, "SELECT user_id FROM study_sets WHERE id = $1 AND NOT moderation_hidden", id).Scan(&owner)
	if errors.Is(err, sql.ErrNoRows) {
		return false, ErrNotFound
	}
	if err != nil {
		return false, err
	}
	return owner == userID, nil
}
