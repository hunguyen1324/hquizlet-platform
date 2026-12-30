package service

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/model"
)

const (
	otpTTL             = 10 * time.Minute
	otpCooldown        = 60 * time.Second
	otpMaxPerHour      = 5
	otpMaxAttempts     = 5
	otpCodeLength      = 6
)

var (
	ErrEmailDeliveryUnavailable     = errors.New("email delivery service is not configured or unavailable")
	ErrVerificationCodeInvalid      = errors.New("invalid verification code")
	ErrVerificationCodeExpired      = errors.New("verification code expired or not found")
	ErrVerificationTooManyAttempts  = errors.New("too many invalid verification attempts")
	ErrVerificationHourlyLimit      = errors.New("too many verification codes requested")
)

// VerificationCooldownError carries the exact seconds remaining before a resend is allowed.
type VerificationCooldownError struct {
	RetryAfter time.Duration
}

func (e *VerificationCooldownError) Error() string {
	return "please wait before requesting another verification code"
}

// SendRegistrationCode generates a 6-digit OTP, stores its SHA-256 hash, and emails it.
func (s *AuthService) SendRegistrationCode(ctx context.Context, input model.SendVerificationCodeInput) (model.SendVerificationCodeResponse, error) {
	email := strings.ToLower(strings.TrimSpace(input.Email))
	if !emailRE.MatchString(email) {
		return model.SendVerificationCodeResponse{}, &ValidationError{Field: "email", Msg: "Vui lòng nhập địa chỉ email hợp lệ."}
	}

	flowStore, ok := s.repo.(AuthFlowStore)
	if !ok || s.mailer == nil {
		return model.SendVerificationCodeResponse{}, ErrEmailDeliveryUnavailable
	}

	// Reject already registered emails upfront so users get immediate feedback.
	if _, _, err := s.repo.GetUserByEmail(ctx, email); err == nil {
		return model.SendVerificationCodeResponse{}, ErrEmailTaken
	}

	now := time.Now().UTC()
	if latest, err := flowStore.GetLatestEmailVerificationCode(ctx, email); err == nil {
		if elapsed := now.Sub(latest.CreatedAt); elapsed < otpCooldown {
			return model.SendVerificationCodeResponse{}, &VerificationCooldownError{RetryAfter: otpCooldown - elapsed}
		}
	}
	if recentCount, err := flowStore.CountRecentVerificationCodes(ctx, email, now.Add(-time.Hour)); err == nil && recentCount >= otpMaxPerHour {
		return model.SendVerificationCodeResponse{}, ErrVerificationHourlyLimit
	}

	code, err := generateNumericOTP(otpCodeLength)
	if err != nil {
		return model.SendVerificationCodeResponse{}, err
	}

	if err := flowStore.CreateEmailVerificationCode(ctx, email, HashToken(code), now.Add(otpTTL)); err != nil {
		return model.SendVerificationCodeResponse{}, err
	}

	if err := s.mailer.SendVerificationCode(ctx, email, strings.TrimSpace(input.Name), code, otpTTL); err != nil {
		return model.SendVerificationCodeResponse{}, fmt.Errorf("%w: %v", ErrEmailDeliveryUnavailable, err)
	}

	return model.SendVerificationCodeResponse{
		Sent:             true,
		ExpiresInSeconds: int(otpTTL.Seconds()),
		CooldownSeconds:  int(otpCooldown.Seconds()),
	}, nil
}

func (s *AuthService) verifyRegistrationCode(ctx context.Context, email, rawCode string) (int64, error) {
	code := strings.TrimSpace(rawCode)
	if len(code) != otpCodeLength {
		return 0, &ValidationError{Field: "verificationCode", Msg: "Vui lòng nhập đủ mã xác thực gồm 6 chữ số."}
	}
	for _, ch := range code {
		if ch < '0' || ch > '9' {
			return 0, &ValidationError{Field: "verificationCode", Msg: "Mã xác thực chỉ gồm 6 chữ số."}
		}
	}

	flowStore, ok := s.repo.(AuthFlowStore)
	if !ok {
		return 0, ErrEmailDeliveryUnavailable
	}

	rec, err := flowStore.GetLatestEmailVerificationCode(ctx, email)
	if err != nil || rec.ConsumedAt != nil || !rec.ExpiresAt.After(time.Now().UTC()) {
		return 0, ErrVerificationCodeExpired
	}
	if rec.Attempts >= otpMaxAttempts {
		return 0, ErrVerificationTooManyAttempts
	}

	givenHash := HashToken(code)
	if subtle.ConstantTimeCompare([]byte(givenHash), []byte(rec.CodeHash)) != 1 {
		_ = flowStore.IncrementVerificationAttempts(ctx, rec.ID)
		return 0, ErrVerificationCodeInvalid
	}

	return rec.ID, nil
}

func generateNumericOTP(digits int) (string, error) {
	var b strings.Builder
	b.Grow(digits)
	ten := big.NewInt(10)
	for i := 0; i < digits; i++ {
		n, err := rand.Int(rand.Reader, ten)
		if err != nil {
			return "", err
		}
		b.WriteByte(byte('0' + n.Int64()))
	}
	return b.String(), nil
}
