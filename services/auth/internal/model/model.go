package model

import "time"

type User struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Email     string    `json:"email"`
	Image     string    `json:"image"`
	Role      string    `json:"role"`
	Disabled  bool      `json:"-"`
	CreatedAt time.Time `json:"createdAt"`
}

type Session struct {
	ID        int64      `json:"id"`
	UserID    int64      `json:"userId"`
	TokenHash string     `json:"-"`
	ExpiresAt time.Time  `json:"expiresAt"`
	RevokedAt *time.Time `json:"-"`
	CreatedAt time.Time  `json:"createdAt"`
}

// VerifiedIdentity is the canonical identity returned to trusted services.
// It deliberately excludes the raw token and token hash.
type VerifiedIdentity struct {
	UserID        int64    `json:"userId"`
	Email         string   `json:"email"`
	Name          string   `json:"name"`
	Role          string   `json:"role"`
	PlatformRoles []string `json:"platformRoles"`
	// OrgRoles holds organization memberships as "<orgID>:<RoleKey>" entries.
	OrgRoles  []string  `json:"orgRoles,omitempty"`
	ExpiresAt time.Time `json:"expiresAt"`
}

type RegisterInput struct {
	Name             string `json:"name"`
	Email            string `json:"email"`
	Password         string `json:"password"`
	AccountType      string `json:"accountType"`      // teacher | student (default student)
	VerificationCode string `json:"verificationCode"` // 6-digit email OTP
}

type SendVerificationCodeInput struct {
	Email string `json:"email"`
	Name  string `json:"name,omitempty"`
}

type SendVerificationCodeResponse struct {
	Sent             bool `json:"sent"`
	ExpiresInSeconds int  `json:"expiresInSeconds"`
	CooldownSeconds  int  `json:"cooldownSeconds"`
}

type GoogleExchangeInput struct {
	Code string `json:"code"`
}

type AuthProvidersResponse struct {
	Google                    bool `json:"google"`
	EmailVerificationRequired bool `json:"emailVerificationRequired"`
}

type EmailVerificationCode struct {
	ID         int64
	Email      string
	CodeHash   string
	ExpiresAt  time.Time
	Attempts   int
	ConsumedAt *time.Time
	CreatedAt  time.Time
}

type OAuthState struct {
	StateHash    string
	Provider     string
	AccountType  string
	ReturnOrigin string
	ExpiresAt    time.Time
}

type LoginInput struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

// UpdateProfileInput – P2-AUTH-03
type UpdateProfileInput struct {
	Name  string `json:"name"`
	Image string `json:"image"`
}

type SessionResponse struct {
	Authenticated bool      `json:"authenticated"`
	Token         string    `json:"token"`
	ExpiresAt     time.Time `json:"expiresAt"`
	User          User      `json:"user"`
}
