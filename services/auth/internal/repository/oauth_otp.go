package repository

import (
	"context"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/model"
)

// CreateUserWithImage creates a user with optional avatar URL and email verification timestamp.
func (r *AuthRepository) CreateUserWithImage(ctx context.Context, name, email, passwordHash, image string, verified bool) (model.User, error) {
	var u model.User
	var verifiedAt any
	if verified {
		verifiedAt = time.Now().UTC()
	}
	err := r.db.QueryRowContext(ctx,
		`INSERT INTO users (name, email, password_hash, image, email_verified_at)
		 VALUES ($1, $2, $3, $4, $5)
		 RETURNING id, name, email, image, role, disabled, created_at`,
		name, email, passwordHash, image, verifiedAt,
	).Scan(&u.ID, &u.Name, &u.Email, &u.Image, &u.Role, &u.Disabled, &u.CreatedAt)
	if err != nil {
		if strings.Contains(err.Error(), "duplicate key") {
			return model.User{}, ErrEmailTaken
		}
		return model.User{}, err
	}
	return u, nil
}

// MarkEmailVerified marks an existing user's email as verified and fills in avatar image if currently empty.
func (r *AuthRepository) MarkEmailVerified(ctx context.Context, userID int64, image string) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE users
		 SET email_verified_at = COALESCE(email_verified_at, now()),
		     image = CASE WHEN image = '' AND $2 <> '' THEN $2 ELSE image END
		 WHERE id = $1`,
		userID, image,
	)
	return err
}

// GetUserByOAuth looks up a user linked to an external OAuth provider subject ID.
func (r *AuthRepository) GetUserByOAuth(ctx context.Context, provider, providerUserID string) (model.User, error) {
	var u model.User
	err := r.db.QueryRowContext(ctx,
		`SELECT u.id, u.name, u.email, u.image, u.role, u.disabled, u.created_at
		 FROM oauth_accounts oa
		 JOIN users u ON u.id = oa.user_id
		 WHERE oa.provider = $1 AND oa.provider_user_id = $2`,
		provider, providerUserID,
	).Scan(&u.ID, &u.Name, &u.Email, &u.Image, &u.Role, &u.Disabled, &u.CreatedAt)
	if err != nil {
		return model.User{}, ErrNotFound
	}
	return u, nil
}

// UpsertOAuthAccount links a provider identity to a user account idempotently.
func (r *AuthRepository) UpsertOAuthAccount(ctx context.Context, userID int64, provider, providerUserID, email string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO oauth_accounts (user_id, provider, provider_user_id, email)
		 VALUES ($1, $2, $3, $4)
		 ON CONFLICT (provider, provider_user_id)
		 DO UPDATE SET email = EXCLUDED.email`,
		userID, provider, providerUserID, email,
	)
	return err
}

// CreateEmailVerificationCode invalidates any previous unused codes for the email and stores a new hashed OTP.
func (r *AuthRepository) CreateEmailVerificationCode(ctx context.Context, email, codeHash string, expiresAt time.Time) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx,
		`UPDATE email_verification_codes
		 SET consumed_at = now()
		 WHERE email = $1 AND consumed_at IS NULL`,
		email,
	); err != nil {
		return err
	}

	if _, err := tx.ExecContext(ctx,
		`INSERT INTO email_verification_codes (email, code_hash, expires_at)
		 VALUES ($1, $2, $3)`,
		email, codeHash, expiresAt,
	); err != nil {
		return err
	}
	return tx.Commit()
}

// GetLatestEmailVerificationCode fetches the most recently issued code for an email.
func (r *AuthRepository) GetLatestEmailVerificationCode(ctx context.Context, email string) (model.EmailVerificationCode, error) {
	var rec model.EmailVerificationCode
	err := r.db.QueryRowContext(ctx,
		`SELECT id, email, code_hash, expires_at, attempts, consumed_at, created_at
		 FROM email_verification_codes
		 WHERE email = $1
		 ORDER BY created_at DESC, id DESC
		 LIMIT 1`,
		email,
	).Scan(&rec.ID, &rec.Email, &rec.CodeHash, &rec.ExpiresAt, &rec.Attempts, &rec.ConsumedAt, &rec.CreatedAt)
	if err != nil {
		return model.EmailVerificationCode{}, ErrNotFound
	}
	return rec, nil
}

// CountRecentVerificationCodes counts codes sent to an email since the given timestamp.
func (r *AuthRepository) CountRecentVerificationCodes(ctx context.Context, email string, since time.Time) (int, error) {
	var n int
	err := r.db.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM email_verification_codes WHERE email = $1 AND created_at >= $2`,
		email, since,
	).Scan(&n)
	return n, err
}

// IncrementVerificationAttempts records one failed verification attempt.
func (r *AuthRepository) IncrementVerificationAttempts(ctx context.Context, id int64) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = $1`,
		id,
	)
	return err
}

// ConsumeVerificationCode atomically marks a verification code as used.
func (r *AuthRepository) ConsumeVerificationCode(ctx context.Context, id int64) error {
	res, err := r.db.ExecContext(ctx,
		`UPDATE email_verification_codes
		 SET consumed_at = now()
		 WHERE id = $1 AND consumed_at IS NULL`,
		id,
	)
	if err != nil {
		return err
	}
	if rows, _ := res.RowsAffected(); rows == 0 {
		return ErrNotFound
	}
	return nil
}

// SaveOAuthState persists a short-lived CSRF state token for an OAuth authorization redirect.
func (r *AuthRepository) SaveOAuthState(ctx context.Context, state model.OAuthState) error {
	// opportunistically prune expired states
	_, _ = r.db.ExecContext(ctx, `DELETE FROM oauth_states WHERE expires_at <= now()`)
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO oauth_states (state_hash, provider, account_type, return_origin, expires_at)
		 VALUES ($1, $2, $3, $4, $5)`,
		state.StateHash, state.Provider, state.AccountType, state.ReturnOrigin, state.ExpiresAt,
	)
	return err
}

// ConsumeOAuthState deletes and returns a valid, non-expired OAuth state token (single-use).
func (r *AuthRepository) ConsumeOAuthState(ctx context.Context, stateHash string) (model.OAuthState, error) {
	var state model.OAuthState
	err := r.db.QueryRowContext(ctx,
		`DELETE FROM oauth_states
		 WHERE state_hash = $1 AND expires_at > now()
		 RETURNING state_hash, provider, account_type, return_origin, expires_at`,
		stateHash,
	).Scan(&state.StateHash, &state.Provider, &state.AccountType, &state.ReturnOrigin, &state.ExpiresAt)
	if err != nil {
		return model.OAuthState{}, ErrNotFound
	}
	return state, nil
}

// SaveOAuthExchangeCode stores a one-time short-lived ticket so session tokens never appear in browser URLs.
func (r *AuthRepository) SaveOAuthExchangeCode(ctx context.Context, codeHash string, userID int64, expiresAt time.Time) error {
	_, _ = r.db.ExecContext(ctx, `DELETE FROM oauth_exchange_codes WHERE expires_at <= now()`)
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO oauth_exchange_codes (code_hash, user_id, expires_at)
		 VALUES ($1, $2, $3)`,
		codeHash, userID, expiresAt,
	)
	return err
}

// ConsumeOAuthExchangeCode atomically exchanges a one-time ticket for its user ID.
func (r *AuthRepository) ConsumeOAuthExchangeCode(ctx context.Context, codeHash string) (int64, error) {
	var userID int64
	err := r.db.QueryRowContext(ctx,
		`UPDATE oauth_exchange_codes
		 SET consumed_at = now()
		 WHERE code_hash = $1 AND consumed_at IS NULL AND expires_at > now()
		 RETURNING user_id`,
		codeHash,
	).Scan(&userID)
	if err != nil {
		return 0, ErrNotFound
	}
	return userID, nil
}
