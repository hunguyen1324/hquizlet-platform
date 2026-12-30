package config

import (
	"os"
	"strings"
	"time"
)

type Config struct {
	Port                     string
	DatabaseURL              string
	SessionTTL               time.Duration
	GoogleClientID           string
	GoogleClientSecret       string
	GoogleRedirectURI        string
	FrontendURL              string
	AllowedFrontendOrigins   []string
	ResendAPIKey             string
	EmailFrom                string
	SMTPHost                 string
	SMTPPort                 string
	SMTPUser                 string
	SMTPPass                 string
	RequireEmailVerification bool
	DevLogOTP                bool
}

func Load() Config {
	ttl := 30 * 24 * time.Hour
	if raw := os.Getenv("SESSION_TTL"); raw != "" {
		if d, err := time.ParseDuration(raw); err == nil {
			ttl = d
		}
	}
	frontendURL := strings.TrimRight(firstEnv("FRONTEND_URL", "NEXT_PUBLIC_APP_URL", "http://localhost:5173"), "/")
	var allowed []string
	if raw := os.Getenv("ALLOWED_FRONTEND_ORIGINS"); raw != "" {
		for _, part := range strings.Split(raw, ",") {
			if trimmed := strings.TrimRight(strings.TrimSpace(part), "/"); trimmed != "" {
				allowed = append(allowed, trimmed)
			}
		}
	}
	return Config{
		Port:                     env("PORT", "8081"),
		DatabaseURL:              env("DATABASE_URL", "postgres://hquizlet:hquizlet@localhost:5432/hquizlet?sslmode=disable"),
		SessionTTL:               ttl,
		GoogleClientID:           firstEnv("GOOGLE_CLIENT_ID", "AUTH_GOOGLE_ID", ""),
		GoogleClientSecret:       firstEnv("GOOGLE_CLIENT_SECRET", "AUTH_GOOGLE_SECRET", ""),
		GoogleRedirectURI:        strings.TrimSpace(os.Getenv("GOOGLE_REDIRECT_URI")),
		FrontendURL:              frontendURL,
		AllowedFrontendOrigins:   allowed,
		ResendAPIKey:             strings.TrimSpace(os.Getenv("RESEND_API_KEY")),
		EmailFrom:                firstEnv("AUTH_EMAIL_FROM", "ALERT_FROM_EMAIL", "HQuizlet <onboarding@resend.dev>"),
		SMTPHost:                 strings.TrimSpace(os.Getenv("SMTP_HOST")),
		SMTPPort:                 env("SMTP_PORT", "587"),
		SMTPUser:                 strings.TrimSpace(os.Getenv("SMTP_USER")),
		SMTPPass:                 os.Getenv("SMTP_PASS"),
		RequireEmailVerification: envBool("REQUIRE_EMAIL_VERIFICATION", true),
		DevLogOTP:                envBool("AUTH_DEV_LOG_OTP", false),
	}
}

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func firstEnv(primary, secondary, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(primary)); v != "" {
		return v
	}
	if v := strings.TrimSpace(os.Getenv(secondary)); v != "" {
		return v
	}
	return fallback
}

func envBool(key string, fallback bool) bool {
	raw := strings.TrimSpace(strings.ToLower(os.Getenv(key)))
	if raw == "" {
		return fallback
	}
	switch raw {
	case "1", "true", "yes", "on":
		return true
	case "0", "false", "no", "off":
		return false
	default:
		return fallback
	}
}
