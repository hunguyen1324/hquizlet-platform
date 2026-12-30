package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/model"
	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/repository"
)

const (
	googleProviderName   = "google"
	oauthStateTTL        = 10 * time.Minute
	oauthExchangeCodeTTL = 2 * time.Minute
)

var (
	ErrOAuthNotConfigured = errors.New("google oauth is not configured")
	ErrOAuthStateInvalid  = errors.New("invalid or expired oauth state")
	ErrOAuthExchangeFailed = errors.New("failed to complete google authentication")
	ErrOAuthEmailUnverified = errors.New("google account email is not verified")
	ErrOAuthCodeInvalid   = errors.New("invalid or expired google login code")
)

// GoogleUserInfo holds verified identity attributes fetched from Google OpenID Connect userinfo.
type GoogleUserInfo struct {
	Sub           string `json:"sub"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Name          string `json:"name"`
	Picture       string `json:"picture"`
}

// GoogleOAuthClient abstracts Google's OAuth endpoints so unit tests can mock network calls.
type GoogleOAuthClient interface {
	AuthURL(state, redirectURI string) string
	ExchangeAndFetchUser(ctx context.Context, code, redirectURI string) (GoogleUserInfo, error)
}

// HTTPGoogleOAuthClient is the production Google OAuth2 / OIDC client using Go stdlib net/http.
type HTTPGoogleOAuthClient struct {
	ClientID     string
	ClientSecret string
	HTTPClient   *http.Client
	TokenURL     string
	UserInfoURL  string
}

func NewHTTPGoogleOAuthClient(clientID, clientSecret string) *HTTPGoogleOAuthClient {
	return &HTTPGoogleOAuthClient{
		ClientID:     strings.TrimSpace(clientID),
		ClientSecret: strings.TrimSpace(clientSecret),
		HTTPClient:   &http.Client{Timeout: 10 * time.Second},
		TokenURL:     "https://oauth2.googleapis.com/token",
		UserInfoURL:  "https://openidconnect.googleapis.com/v1/userinfo",
	}
}

func (c *HTTPGoogleOAuthClient) Configured() bool {
	return c != nil && c.ClientID != "" && c.ClientSecret != ""
}

func (c *HTTPGoogleOAuthClient) AuthURL(state, redirectURI string) string {
	params := url.Values{
		"client_id":     {c.ClientID},
		"redirect_uri":  {redirectURI},
		"response_type": {"code"},
		"scope":         {"openid email profile"},
		"state":         {state},
		"prompt":        {"select_account"},
	}
	return "https://accounts.google.com/o/oauth2/v2/auth?" + params.Encode()
}

func (c *HTTPGoogleOAuthClient) ExchangeAndFetchUser(ctx context.Context, code, redirectURI string) (GoogleUserInfo, error) {
	client := c.HTTPClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	form := url.Values{
		"code":          {code},
		"client_id":     {c.ClientID},
		"client_secret": {c.ClientSecret},
		"redirect_uri":  {redirectURI},
		"grant_type":    {"authorization_code"},
	}
	tokenURL := c.TokenURL
	if tokenURL == "" {
		tokenURL = "https://oauth2.googleapis.com/token"
	}
	tokenReq, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return GoogleUserInfo{}, err
	}
	tokenReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	tokenResp, err := client.Do(tokenReq)
	if err != nil {
		return GoogleUserInfo{}, fmt.Errorf("%w: token request failed", ErrOAuthExchangeFailed)
	}
	defer tokenResp.Body.Close()
	if tokenResp.StatusCode < 200 || tokenResp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(tokenResp.Body, 512))
		return GoogleUserInfo{}, fmt.Errorf("%w: google token status %d (%s)", ErrOAuthExchangeFailed, tokenResp.StatusCode, strings.TrimSpace(string(body)))
	}
	var tokenBody struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(tokenResp.Body).Decode(&tokenBody); err != nil || tokenBody.AccessToken == "" {
		return GoogleUserInfo{}, fmt.Errorf("%w: missing access token", ErrOAuthExchangeFailed)
	}

	userInfoURL := c.UserInfoURL
	if userInfoURL == "" {
		userInfoURL = "https://openidconnect.googleapis.com/v1/userinfo"
	}
	infoReq, err := http.NewRequestWithContext(ctx, http.MethodGet, userInfoURL, nil)
	if err != nil {
		return GoogleUserInfo{}, err
	}
	infoReq.Header.Set("Authorization", "Bearer "+tokenBody.AccessToken)
	infoResp, err := client.Do(infoReq)
	if err != nil {
		return GoogleUserInfo{}, fmt.Errorf("%w: userinfo request failed", ErrOAuthExchangeFailed)
	}
	defer infoResp.Body.Close()
	if infoResp.StatusCode < 200 || infoResp.StatusCode >= 300 {
		return GoogleUserInfo{}, fmt.Errorf("%w: userinfo status %d", ErrOAuthExchangeFailed, infoResp.StatusCode)
	}
	var info GoogleUserInfo
	if err := json.NewDecoder(infoResp.Body).Decode(&info); err != nil {
		return GoogleUserInfo{}, fmt.Errorf("%w: invalid userinfo response", ErrOAuthExchangeFailed)
	}
	return info, nil
}

// Providers reports which authentication methods are active on this server.
func (s *AuthService) Providers() model.AuthProvidersResponse {
	return model.AuthProvidersResponse{
		Google:                    s.googleOAuth != nil,
		EmailVerificationRequired: s.requireEmailVerification,
	}
}

// StartGoogleAuth creates a single-use CSRF state and returns the Google authorization URL.
func (s *AuthService) StartGoogleAuth(ctx context.Context, accountType, redirectURI, returnOrigin string) (string, error) {
	if s.googleOAuth == nil {
		return "", ErrOAuthNotConfigured
	}
	flowStore, ok := s.repo.(AuthFlowStore)
	if !ok {
		return "", ErrOAuthNotConfigured
	}
	rawState, err := randomToken()
	if err != nil {
		return "", err
	}
	acctType := "student"
	if strings.EqualFold(strings.TrimSpace(accountType), "teacher") {
		acctType = "teacher"
	}
	err = flowStore.SaveOAuthState(ctx, model.OAuthState{
		StateHash:    HashToken(rawState),
		Provider:     googleProviderName,
		AccountType:  acctType,
		ReturnOrigin: strings.TrimRight(strings.TrimSpace(returnOrigin), "/"),
		ExpiresAt:    time.Now().UTC().Add(oauthStateTTL),
	})
	if err != nil {
		return "", err
	}
	return s.googleOAuth.AuthURL(rawState, redirectURI), nil
}

// CompleteGoogleCallback verifies state, exchanges the Google auth code, finds/creates the user,
// and returns a short-lived one-time exchange ticket plus the validated return origin.
func (s *AuthService) CompleteGoogleCallback(ctx context.Context, state, code, redirectURI string) (exchangeCode string, returnOrigin string, err error) {
	if s.googleOAuth == nil {
		return "", "", ErrOAuthNotConfigured
	}
	flowStore, ok := s.repo.(AuthFlowStore)
	if !ok {
		return "", "", ErrOAuthNotConfigured
	}
	if strings.TrimSpace(state) == "" {
		return "", "", ErrOAuthStateInvalid
	}
	storedState, err := flowStore.ConsumeOAuthState(ctx, HashToken(state))
	if err != nil || storedState.Provider != googleProviderName {
		return "", "", ErrOAuthStateInvalid
	}
	returnOrigin = storedState.ReturnOrigin
	if strings.TrimSpace(code) == "" {
		return "", returnOrigin, ErrOAuthExchangeFailed
	}

	info, err := s.googleOAuth.ExchangeAndFetchUser(ctx, code, redirectURI)
	if err != nil {
		return "", returnOrigin, err
	}
	info.Email = strings.ToLower(strings.TrimSpace(info.Email))
	info.Sub = strings.TrimSpace(info.Sub)
	info.Name = strings.TrimSpace(info.Name)
	info.Picture = strings.TrimSpace(info.Picture)
	if info.Sub == "" || !emailRE.MatchString(info.Email) {
		return "", returnOrigin, ErrOAuthExchangeFailed
	}
	if !info.EmailVerified {
		return "", returnOrigin, ErrOAuthEmailUnverified
	}
	if info.Name == "" {
		info.Name = strings.SplitN(info.Email, "@", 2)[0]
	}

	u, err := s.findOrCreateGoogleUser(ctx, flowStore, info, storedState.AccountType)
	if err != nil {
		return "", returnOrigin, err
	}
	if u.Disabled {
		return "", returnOrigin, ErrDisabledUser
	}

	ticket, err := randomToken()
	if err != nil {
		return "", returnOrigin, err
	}
	if err := flowStore.SaveOAuthExchangeCode(ctx, HashToken(ticket), u.ID, time.Now().UTC().Add(oauthExchangeCodeTTL)); err != nil {
		return "", returnOrigin, err
	}
	return ticket, returnOrigin, nil
}

func (s *AuthService) findOrCreateGoogleUser(ctx context.Context, flowStore AuthFlowStore, info GoogleUserInfo, accountType string) (model.User, error) {
	// 1. Existing Google link
	if u, err := flowStore.GetUserByOAuth(ctx, googleProviderName, info.Sub); err == nil {
		if u.Disabled {
			return model.User{}, ErrDisabledUser
		}
		_ = flowStore.MarkEmailVerified(ctx, u.ID, info.Picture)
		return u, nil
	}

	// 2. Existing user with same verified email -> link Google account seamlessly
	if existing, _, err := s.repo.GetUserByEmail(ctx, info.Email); err == nil {
		if existing.Disabled {
			return model.User{}, ErrDisabledUser
		}
		if err := flowStore.UpsertOAuthAccount(ctx, existing.ID, googleProviderName, info.Sub, info.Email); err != nil {
			return model.User{}, err
		}
		_ = flowStore.MarkEmailVerified(ctx, existing.ID, info.Picture)
		if existing.Image == "" && info.Picture != "" {
			existing.Image = info.Picture
		}
		return existing, nil
	}

	// 3. Brand-new user via Google OAuth
	created, err := flowStore.CreateUserWithImage(ctx, info.Name, info.Email, "", info.Picture, true)
	if err != nil {
		// Race condition: email created concurrently; try looking up again
		if errors.Is(err, repository.ErrEmailTaken) {
			if existing, _, lookupErr := s.repo.GetUserByEmail(ctx, info.Email); lookupErr == nil {
				if existing.Disabled {
					return model.User{}, ErrDisabledUser
				}
				_ = flowStore.UpsertOAuthAccount(ctx, existing.ID, googleProviderName, info.Sub, info.Email)
				return existing, nil
			}
		}
		return model.User{}, err
	}
	if err := flowStore.UpsertOAuthAccount(ctx, created.ID, googleProviderName, info.Sub, info.Email); err != nil {
		return model.User{}, err
	}
	roleKey := platformRoleForRegistration(accountType)
	if err := s.repo.CreatePlatformAssignment(ctx, created.ID, roleKey, created.ID); err != nil {
		return model.User{}, err
	}
	_ = s.repo.InsertAuditLog(ctx, created.ID, string(authz.ActionIAMAssignRole), auditResourceUser(created.ID), "allow", "", "", map[string]any{
		"roleKey": roleKey, "scope": "platform", "source": "google_oauth",
	})
	return created, nil
}

// ExchangeGoogleCode trades the one-time callback ticket for a normal HQuizlet session.
func (s *AuthService) ExchangeGoogleCode(ctx context.Context, rawCode string) (model.SessionResponse, error) {
	flowStore, ok := s.repo.(AuthFlowStore)
	if !ok {
		return model.SessionResponse{}, ErrOAuthNotConfigured
	}
	code := strings.TrimSpace(rawCode)
	if code == "" {
		return model.SessionResponse{}, ErrOAuthCodeInvalid
	}
	userID, err := flowStore.ConsumeOAuthExchangeCode(ctx, HashToken(code))
	if err != nil {
		return model.SessionResponse{}, ErrOAuthCodeInvalid
	}
	u, err := s.repo.GetUserByID(ctx, userID)
	if err != nil {
		return model.SessionResponse{}, ErrOAuthCodeInvalid
	}
	if u.Disabled {
		return model.SessionResponse{}, ErrDisabledUser
	}
	return s.newSession(ctx, u)
}
