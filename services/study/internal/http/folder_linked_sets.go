package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/model"
)

type folderRelatedSet struct {
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	ContentType string `json:"contentType"`
	IsLinked    bool   `json:"isLinked"`
}

type folderSetsResponse struct {
	Sets      []folderRelatedSet `json:"sets"`
	FolderIDs []int64            `json:"folderIds"`
}

// studySetFolderSets handles GET /v1/study-sets/{id}/folder-sets
// Returns flashcard and grammar sets in the same folder(s) as the quiz set,
// plus sets externally linked to those folders via folder_linked_sets.
func (h *Handler) studySetFolderSets(w http.ResponseWriter, r *http.Request, setID int64) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	userID := userIDFromHeader(r)
	ctx := r.Context()
	if err := h.progress.Authorize(ctx, userID, setID); err != nil {
		WriteServiceError(w, err)
		return
	}
	resp, err := h.loadFolderSetsForQuiz(ctx, userID, setID)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "could not load folder sets")
		return
	}
	WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) loadFolderSetsForQuiz(ctx context.Context, userID, quizSetID int64) (folderSetsResponse, error) {
	resp := folderSetsResponse{Sets: []folderRelatedSet{}, FolderIDs: []int64{}}
	fRows, err := h.db.QueryContext(ctx, `
		SELECT f.id
		FROM folder_to_study_sets fs
		JOIN folders f ON f.id = fs.folder_id
		WHERE fs.study_set_id = $1 AND f.user_id = $2
		ORDER BY f.updated_at DESC, f.id DESC
	`, quizSetID, userID)
	if err != nil {
		return resp, err
	}
	defer fRows.Close()
	for fRows.Next() {
		var fid int64
		if err := fRows.Scan(&fid); err != nil {
			return resp, err
		}
		resp.FolderIDs = append(resp.FolderIDs, fid)
	}
	if err := fRows.Err(); err != nil {
		return resp, err
	}
	if len(resp.FolderIDs) == 0 {
		return resp, nil
	}

	folderIDsJSON, _ := json.Marshal(resp.FolderIDs)
	rows, err := h.db.QueryContext(ctx, `
		SELECT id, title, content_type, BOOL_AND(is_linked) AS is_linked
		FROM (
			SELECT s.id, s.title, s.content_type, false AS is_linked
			FROM folder_to_study_sets fs
			JOIN study_sets s ON s.id = fs.study_set_id
			WHERE fs.folder_id IN (SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb))
			  AND s.id <> $2
			  AND s.content_type IN ('flashcard', 'grammar')
			  AND NOT s.moderation_hidden
			  AND (s.user_id = $3 OR s.visibility = 'public')
			UNION ALL
			SELECT s.id, s.title, s.content_type, true AS is_linked
			FROM folder_linked_sets fl
			JOIN study_sets s ON s.id = fl.study_set_id
			WHERE fl.folder_id IN (SELECT value::bigint FROM jsonb_array_elements_text($1::jsonb))
			  AND s.id <> $2
			  AND s.content_type IN ('flashcard', 'grammar')
			  AND NOT s.moderation_hidden
			  AND (s.user_id = $3 OR s.visibility = 'public')
		) combined
		GROUP BY id, title, content_type
		ORDER BY is_linked ASC, id DESC
	`, string(folderIDsJSON), quizSetID, userID)
	if err != nil {
		return resp, err
	}
	defer rows.Close()
	for rows.Next() {
		var item folderRelatedSet
		if err := rows.Scan(&item.ID, &item.Title, &item.ContentType, &item.IsLinked); err != nil {
			return resp, err
		}
		resp.Sets = append(resp.Sets, item)
	}
	return resp, rows.Err()
}

// folderLinkedSetsRouter handles:
//   GET    /v1/folders/{folderId}/linked-sets
//   POST   /v1/folders/{folderId}/linked-sets
//   DELETE /v1/folders/{folderId}/linked-sets/{studySetId}
func (h *Handler) folderLinkedSetsRouter(w http.ResponseWriter, r *http.Request, folderID, userID int64, rest []string) {
	if userID <= 0 {
		WriteError(w, http.StatusUnauthorized, "authentication required")
		return
	}
	ctx := r.Context()
	var ownerID int64
	err := h.db.QueryRowContext(ctx, `SELECT user_id FROM folders WHERE id = $1`, folderID).Scan(&ownerID)
	if errors.Is(err, sql.ErrNoRows) {
		WriteError(w, http.StatusNotFound, "folder not found")
		return
	}
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "could not verify folder")
		return
	}
	if ownerID != userID {
		WriteError(w, http.StatusForbidden, "forbidden")
		return
	}

	if len(rest) == 0 {
		switch r.Method {
		case http.MethodGet:
			rows, err := h.db.QueryContext(ctx, `
				SELECT s.id, s.user_id, s.title, s.description, s.content_type, s.created_at, s.updated_at,
				       (SELECT COUNT(*) FROM flashcards c WHERE c.study_set_id = s.id)
				FROM folder_linked_sets fl
				JOIN study_sets s ON s.id = fl.study_set_id
				WHERE fl.folder_id = $1
				  AND NOT s.moderation_hidden
				  AND (s.user_id = $2 OR s.visibility = 'public')
				ORDER BY fl.added_at DESC
			`, folderID, userID)
			if err != nil {
				WriteError(w, http.StatusInternalServerError, "could not load linked sets")
				return
			}
			defer rows.Close()
			sets := []model.StudySet{}
			for rows.Next() {
				var s model.StudySet
				if err := rows.Scan(&s.ID, &s.UserID, &s.Title, &s.Description, &s.ContentType, &s.CreatedAt, &s.UpdatedAt, &s.FlashcardCount); err != nil {
					WriteError(w, http.StatusInternalServerError, "could not read linked sets")
					return
				}
				sets = append(sets, s)
			}
			if rows.Err() != nil {
				WriteError(w, http.StatusInternalServerError, "could not load linked sets")
				return
			}
			WriteJSON(w, http.StatusOK, sets)
		case http.MethodPost:
			var body struct {
				StudySetID int64 `json:"studySetId"`
			}
			if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&body); err != nil || body.StudySetID <= 0 {
				WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "studySetId"})
				return
			}
			var contentType string
			err := h.db.QueryRowContext(ctx, `
				SELECT content_type FROM study_sets
				WHERE id = $1 AND NOT moderation_hidden AND (user_id = $2 OR visibility = 'public')
			`, body.StudySetID, userID).Scan(&contentType)
			if errors.Is(err, sql.ErrNoRows) {
				WriteError(w, http.StatusNotFound, "study set not found")
				return
			}
			if err != nil {
				WriteError(w, http.StatusInternalServerError, "could not verify study set")
				return
			}
			if contentType != "flashcard" && contentType != "grammar" {
				WriteError(w, http.StatusBadRequest, "only flashcard or grammar sets can be linked")
				return
			}
			if _, err := h.db.ExecContext(ctx, `
				INSERT INTO folder_linked_sets (folder_id, study_set_id)
				VALUES ($1, $2)
				ON CONFLICT DO NOTHING
			`, folderID, body.StudySetID); err != nil {
				WriteError(w, http.StatusInternalServerError, "could not link study set")
				return
			}
			WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
		default:
			w.Header().Set("Allow", "GET, POST")
			WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
		}
		return
	}

	if len(rest) == 1 && r.Method == http.MethodDelete {
		setID, err := strconv.ParseInt(rest[0], 10, 64)
		if err != nil || setID <= 0 {
			WriteRequestError(w, r, http.StatusUnprocessableEntity, "invalid request", map[string]any{"field": "studySetId"})
			return
		}
		if _, err := h.db.ExecContext(ctx, `
			DELETE FROM folder_linked_sets WHERE folder_id = $1 AND study_set_id = $2
		`, folderID, setID); err != nil {
			WriteError(w, http.StatusInternalServerError, "could not unlink study set")
			return
		}
		WriteJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}

	WriteError(w, http.StatusMethodNotAllowed, "method not allowed")
}
