package service_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/model"
	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/repository"
	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/service"
)

type flowMockRepo struct {
	*mockRepo
	oauthAccounts map[string]int64 // "provider:sub" -> userID
	codes         []model.EmailVerificationCode
	states        map[string]model.OAuthState
	exchangeCodes map[string]struct {
		userID    int64
		expiresAt time.Time
		consumed  bool
	}
	nextCodeID int64
}

func newFlowMockRepo() *flowMockRepo {
	return &flowMockRepo{
		mockRepo:      newMockRepo(),
		oauthAccounts: make(map[string]int64),
		states:        make(map[string]model.OAuthState),
		exchangeCodes: make(map[string]struct {
			userID    int64
			expiresAt time.Time
			consumed  bool
		}),
	}
}

var _ service.AuthFlowStore = (*flowMockRepo)(nil)

func (m *flowMockRepo) CreateUserWithImage(_ context.Context, name, email, hash, image string, _ bool) (model.User, error) {
	if _, exists := m.users[email]; exists {
		return model.User{}, repository.ErrEmailTaken
	}
	u := model.User{ID: m.nextID, Name: name, Email: email, Image: image, Role: "user", CreatedAt: time.Now()}
	m.nextID++
	m.users[email] = mockUser{User: u, passwordHash: hash}
	return u, nil
}

func (m *flowMockRepo) MarkEmailVerified(_ context.Context, userID int64, image string) error {
	for email, mu := range m.users {
		if mu.ID == userID {
			if mu.Image == "" && image != "" {
				mu.Image = image
				m.users[email] = mu
			}
			return nil
		}
	}
	return nil
}

func (m *flowMockRepo) GetUserByOAuth(_ context.Context, provider, providerUserID string) (model.User, error) {
	uid, ok := m.oauthAccounts[provider+":"+providerUserID]
	if !ok {
		return model.User{}, repository.ErrNotFound
	}
	return m.GetUserByID(context.Background(), uid)
}

func (m *flowMockRepo) UpsertOAuthAccount(_ context.Context, userID int64, provider, providerUserID, _ string) error {
	m.oauthAccounts[provider+":"+providerUserID] = userID
	return nil
}

func (m *flowMockRepo) CreateEmailVerificationCode(_ context.Context, email, codeHash string, expiresAt time.Time) error {
	now := time.Now().UTC()
	for i := range m.codes {
		if m.codes[i].Email == email && m.codes[i].ConsumedAt == nil {
			m.codes[i].ConsumedAt = &now
		}
	}
	m.nextCodeID++
	m.codes = append(m.codes, model.EmailVerificationCode{
		ID:        m.nextCodeID,
		Email:     email,
		CodeHash:  codeHash,
		ExpiresAt: expiresAt,
		CreatedAt: now,
	})
	return nil
}

func (m *flowMockRepo) GetLatestEmailVerificationCode(_ context.Context, email string) (model.EmailVerificationCode, error) {
	for i := len(m.codes) - 1; i >= 0; i-- {
		if m.codes[i].Email == email {
			return m.codes[i], nil
		}
	}
	return model.EmailVerificationCode{}, repository.ErrNotFound
}

func (m *flowMockRepo) CountRecentVerificationCodes(_ context.Context, email string, since time.Time) (int, error) {
	n := 0
	for _, c := range m.codes {
		if c.Email == email && !c.CreatedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

func (m *flowMockRepo) IncrementVerificationAttempts(_ context.Context, id int64) error {
	for i := range m.codes {
		if m.codes[i].ID == id {
			m.codes[i].Attempts++
		}
	}
	return nil
}

func (m *flowMockRepo) ConsumeVerificationCode(_ context.Context, id int64) error {
	now := time.Now().UTC()
	for i := range m.codes {
		if m.codes[i].ID == id && m.codes[i].ConsumedAt == nil {
			m.codes[i].ConsumedAt = &now
			return nil
		}
	}
	return repository.ErrNotFound
}

func (m *flowMockRepo) SaveOAuthState(_ context.Context, state model.OAuthState) error {
	m.states[state.StateHash] = state
	return nil
}

func (m *flowMockRepo) ConsumeOAuthState(_ context.Context, stateHash string) (model.OAuthState, error) {
	st, ok := m.states[stateHash]
	if !ok || !st.ExpiresAt.After(time.Now().UTC()) {
		return model.OAuthState{}, repository.ErrNotFound
	}
	delete(m.states, stateHash)
	return st, nil
}

func (m *flowMockRepo) SaveOAuthExchangeCode(_ context.Context, codeHash string, userID int64, expiresAt time.Time) error {
	m.exchangeCodes[codeHash] = struct {
		userID    int64
		expiresAt time.Time
		consumed  bool
	}{userID: userID, expiresAt: expiresAt}
	return nil
}

func (m *flowMockRepo) ConsumeOAuthExchangeCode(_ context.Context, codeHash string) (int64, error) {
	rec, ok := m.exchangeCodes[codeHash]
	if !ok || rec.consumed || !rec.expiresAt.After(time.Now().UTC()) {
		return 0, repository.ErrNotFound
	}
	rec.consumed = true
	m.exchangeCodes[codeHash] = rec
	return rec.userID, nil
}

type stubMailer struct {
	lastEmail string
	lastCode  string
	sendErr   error
}

func (s *stubMailer) SendVerificationCode(_ context.Context, toEmail, _, code string, _ time.Duration) error {
	if s.sendErr != nil {
		return s.sendErr
	}
	s.lastEmail = toEmail
	s.lastCode = code
	return nil
}

type stubGoogleClient struct {
	userInfo service.GoogleUserInfo
	err      error
}

func (s *stubGoogleClient) AuthURL(state, redirectURI string) string {
	return "https://accounts.google.com/o/oauth2/v2/auth?state=" + state + "&redirect_uri=" + redirectURI
}

func (s *stubGoogleClient) ExchangeAndFetchUser(_ context.Context, _, _ string) (service.GoogleUserInfo, error) {
	if s.err != nil {
		return service.GoogleUserInfo{}, s.err
	}
	return s.userInfo, nil
}

func TestEmailVerificationRegistrationFlow(t *testing.T) {
	repo := newFlowMockRepo()
	mailer := &stubMailer{}
	svc := service.NewForTest(repo, 24*time.Hour).WithEmailVerification(mailer, true)
	ctx := context.Background()

	// 1. Registering without verification code fails
	_, err := svc.Register(ctx, model.RegisterInput{
		Name:     "Hoc Sinh",
		Email:    "student@example.com",
		Password: "password123",
	})
	if err == nil {
		t.Fatal("expected registration without OTP code to fail")
	}

	// 2. Send code succeeds
	sendResp, err := svc.SendRegistrationCode(ctx, model.SendVerificationCodeInput{
		Email: "student@example.com",
		Name:  "Hoc Sinh",
	})
	if err != nil {
		t.Fatalf("SendRegistrationCode failed: %v", err)
	}
	if !sendResp.Sent || len(mailer.lastCode) != 6 {
		t.Fatalf("unexpected send response or code: %+v code=%q", sendResp, mailer.lastCode)
	}

	// 3. Immediate resend hits cooldown
	_, err = svc.SendRegistrationCode(ctx, model.SendVerificationCodeInput{Email: "student@example.com"})
	var cooldownErr *service.VerificationCooldownError
	if !errors.As(err, &cooldownErr) {
		t.Fatalf("expected cooldown error, got %v", err)
	}

	// 4. Wrong code rejected
	wrongCode := "000000"
	if mailer.lastCode == wrongCode {
		wrongCode = "999999"
	}
	_, err = svc.Register(ctx, model.RegisterInput{
		Name:             "Hoc Sinh",
		Email:            "student@example.com",
		Password:         "password123",
		VerificationCode: wrongCode,
	})
	if !errors.Is(err, service.ErrVerificationCodeInvalid) {
		t.Fatalf("expected ErrVerificationCodeInvalid, got %v", err)
	}

	// 5. Correct code creates account and session
	regResp, err := svc.Register(ctx, model.RegisterInput{
		Name:             "Hoc Sinh",
		Email:            "student@example.com",
		Password:         "password123",
		AccountType:      "student",
		VerificationCode: mailer.lastCode,
	})
	if err != nil {
		t.Fatalf("Register with valid OTP failed: %v", err)
	}
	if !regResp.Authenticated || regResp.Token == "" || regResp.User.Email != "student@example.com" {
		t.Fatalf("unexpected register session: %+v", regResp)
	}

	// 6. Sending code to already registered email returns ErrEmailTaken
	_, err = svc.SendRegistrationCode(ctx, model.SendVerificationCodeInput{Email: "student@example.com"})
	if !errors.Is(err, service.ErrEmailTaken) {
		t.Fatalf("expected ErrEmailTaken, got %v", err)
	}
}

func TestGoogleOAuthFlow_CreateLinkAndExchange(t *testing.T) {
	repo := newFlowMockRepo()
	gClient := &stubGoogleClient{
		userInfo: service.GoogleUserInfo{
			Sub:           "google-sub-123",
			Email:         "guser@gmail.com",
			EmailVerified: true,
			Name:          "Google User",
			Picture:       "https://lh3.googleusercontent.com/avatar.png",
		},
	}
	svc := service.NewForTest(repo, 24*time.Hour).WithGoogleOAuth(gClient)
	ctx := context.Background()

	// 1. Start OAuth
	authURL, err := svc.StartGoogleAuth(ctx, "teacher", "http://localhost:8080/v1/auth/google/callback", "http://localhost:5173")
	if err != nil {
		t.Fatalf("StartGoogleAuth failed: %v", err)
	}
	idx := strings.Index(authURL, "state=")
	if idx < 0 {
		t.Fatalf("state missing in authURL: %s", authURL)
	}
	state := strings.SplitN(authURL[idx+len("state="):], "&", 2)[0]

	// 2. Callback creates user & returns one-time ticket
	ticket, returnOrigin, err := svc.CompleteGoogleCallback(ctx, state, "google-auth-code", "http://localhost:8080/v1/auth/google/callback")
	if err != nil {
		t.Fatalf("CompleteGoogleCallback failed: %v", err)
	}
	if ticket == "" || returnOrigin != "http://localhost:5173" {
		t.Fatalf("unexpected callback output: ticket=%q origin=%q", ticket, returnOrigin)
	}

	// 3. Reusing state fails
	if _, _, err := svc.CompleteGoogleCallback(ctx, state, "google-auth-code", "http://localhost:8080/v1/auth/google/callback"); !errors.Is(err, service.ErrOAuthStateInvalid) {
		t.Fatalf("expected ErrOAuthStateInvalid on reused state, got %v", err)
	}

	// 4. Exchange one-time ticket yields valid session
	session, err := svc.ExchangeGoogleCode(ctx, ticket)
	if err != nil {
		t.Fatalf("ExchangeGoogleCode failed: %v", err)
	}
	if !session.Authenticated || session.User.Email != "guser@gmail.com" || session.User.Image == "" {
		t.Fatalf("unexpected session: %+v", session)
	}

	// 5. Reusing one-time ticket fails
	if _, err := svc.ExchangeGoogleCode(ctx, ticket); !errors.Is(err, service.ErrOAuthCodeInvalid) {
		t.Fatalf("expected ErrOAuthCodeInvalid on reused ticket, got %v", err)
	}

	// 6. Password login on OAuth-only account returns ErrOAuthAccountOnly
	if _, err := svc.Login(ctx, model.LoginInput{Email: "guser@gmail.com", Password: "anything"}); !errors.Is(err, service.ErrOAuthAccountOnly) {
		t.Fatalf("expected ErrOAuthAccountOnly, got %v", err)
	}
}
