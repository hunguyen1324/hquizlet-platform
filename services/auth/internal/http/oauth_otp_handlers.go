package http

import (
	"encoding/json"
	"errors"
	"log"
	"math"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/config"
	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/model"
	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/service"
)

func providersHandler(svc *service.AuthService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, svc.Providers())
	}
}

func sendRegistrationCodeHandler(svc *service.AuthService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input model.SendVerificationCodeInput
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&input); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
			return
		}
		resp, err := svc.SendRegistrationCode(r.Context(), input)
		if err != nil {
			writeServiceError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, resp)
	}
}

func googleStartHandler(svc *service.AuthService, cfg config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		accountType := r.URL.Query().Get("accountType")
		returnOrigin := resolveReturnOrigin(r.URL.Query().Get("origin"), r.Header.Get("Referer"), cfg)
		redirectURI := resolveGoogleRedirectURI(r, cfg)

		authURL, err := svc.StartGoogleAuth(r.Context(), accountType, redirectURI, returnOrigin)
		if err != nil {
			if errors.Is(err, service.ErrOAuthNotConfigured) {
				redirectWithError(w, r, returnOrigin, "google_not_configured")
				return
			}
			log.Printf("[auth] google start error: %v", err)
			redirectWithError(w, r, returnOrigin, "google_start_failed")
			return
		}
		http.Redirect(w, r, authURL, http.StatusFound)
	}
}

func googleCallbackHandler(svc *service.AuthService, cfg config.Config) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		fallbackOrigin := defaultFrontendOrigin(cfg)
		if errParam := strings.TrimSpace(r.URL.Query().Get("error")); errParam != "" {
			redirectWithError(w, r, fallbackOrigin, "google_cancelled")
			return
		}
		state := r.URL.Query().Get("state")
		code := r.URL.Query().Get("code")
		redirectURI := resolveGoogleRedirectURI(r, cfg)

		ticket, returnOrigin, err := svc.CompleteGoogleCallback(r.Context(), state, code, redirectURI)
		if returnOrigin == "" {
			returnOrigin = fallbackOrigin
		}
		if err != nil {
			log.Printf("[auth] google callback error: %v", err)
			codeKey := "google_failed"
			switch {
			case errors.Is(err, service.ErrOAuthStateInvalid):
				codeKey = "google_state_invalid"
			case errors.Is(err, service.ErrOAuthEmailUnverified):
				codeKey = "google_email_unverified"
			case errors.Is(err, service.ErrDisabledUser):
				codeKey = "account_disabled"
			case errors.Is(err, service.ErrOAuthNotConfigured):
				codeKey = "google_not_configured"
			}
			redirectWithError(w, r, returnOrigin, codeKey)
			return
		}

		target := returnOrigin + "/auth/google/callback?code=" + url.QueryEscape(ticket)
		http.Redirect(w, r, target, http.StatusFound)
	}
}

func googleExchangeHandler(svc *service.AuthService) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input model.GoogleExchangeInput
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&input); err != nil {
			writeError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
			return
		}
		resp, err := svc.ExchangeGoogleCode(r.Context(), input.Code)
		if err != nil {
			writeServiceError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, resp)
	}
}

func redirectWithError(w http.ResponseWriter, r *http.Request, origin, code string) {
	target := strings.TrimRight(origin, "/") + "/auth/google/callback?error=" + url.QueryEscape(code)
	http.Redirect(w, r, target, http.StatusFound)
}

func resolveGoogleRedirectURI(r *http.Request, cfg config.Config) string {
	if cfg.GoogleRedirectURI != "" {
		return cfg.GoogleRedirectURI
	}
	scheme := strings.TrimSpace(r.Header.Get("X-Forwarded-Proto"))
	if scheme == "" {
		if r.TLS != nil {
			scheme = "https"
		} else {
			scheme = "http"
		}
	}
	host := strings.TrimSpace(r.Header.Get("X-Forwarded-Host"))
	if host == "" {
		host = r.Host
	}
	prefix := strings.TrimRight(strings.TrimSpace(r.Header.Get("X-Forwarded-Prefix")), "/")
	return scheme + "://" + host + prefix + "/v1/auth/google/callback"
}

func defaultFrontendOrigin(cfg config.Config) string {
	if cfg.FrontendURL != "" {
		return strings.TrimRight(cfg.FrontendURL, "/")
	}
	return "http://localhost:5173"
}

func resolveReturnOrigin(requested, referer string, cfg config.Config) string {
	for _, candidate := range []string{requested, extractOrigin(referer)} {
		origin := extractOrigin(candidate)
		if origin != "" && isAllowedFrontendOrigin(origin, cfg) {
			return origin
		}
	}
	return defaultFrontendOrigin(cfg)
}

func extractOrigin(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return ""
	}
	return u.Scheme + "://" + u.Host
}

func isAllowedFrontendOrigin(origin string, cfg config.Config) bool {
	if strings.EqualFold(origin, defaultFrontendOrigin(cfg)) {
		return true
	}
	for _, allowed := range cfg.AllowedFrontendOrigins {
		if strings.EqualFold(origin, strings.TrimRight(allowed, "/")) {
			return true
		}
	}
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	host := u.Hostname()
	if host == "localhost" || host == "127.0.0.1" {
		return true
	}
	if ip := net.ParseIP(host); ip != nil && ip.IsPrivate() {
		return true
	}
	return false
}

func writeCooldownError(w http.ResponseWriter, ce *service.VerificationCooldownError) {
	secs := int(math.Ceil(ce.RetryAfter.Seconds()))
	if secs < 1 {
		secs = 1
	}
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	writeJSON(w, http.StatusTooManyRequests, apiError{
		Code:      "VERIFICATION_COOLDOWN",
		Message:   "Vui lòng đợi " + strconv.Itoa(secs) + " giây trước khi gửi lại mã xác thực.",
		RequestID: requestID(w),
		Details:   map[string]any{"retryAfter": secs},
	})
}
