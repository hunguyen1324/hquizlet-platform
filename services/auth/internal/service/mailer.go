package service

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"log"
	"net/http"
	"net/smtp"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/auth/internal/config"
)

// EmailSender sends transactional authentication emails (verification codes).
type EmailSender interface {
	SendVerificationCode(ctx context.Context, toEmail, toName, code string, ttl time.Duration) error
}

// NewEmailSender builds the best configured mailer: Resend -> SMTP -> DevLog (opt-in).
func NewEmailSender(cfg config.Config) EmailSender {
	if cfg.ResendAPIKey != "" {
		return &ResendMailer{
			apiKey:     cfg.ResendAPIKey,
			from:       cfg.EmailFrom,
			httpClient: &http.Client{Timeout: 10 * time.Second},
		}
	}
	if cfg.SMTPHost != "" {
		return &SMTPMailer{
			host: cfg.SMTPHost,
			port: cfg.SMTPPort,
			user: cfg.SMTPUser,
			pass: cfg.SMTPPass,
			from: cfg.EmailFrom,
		}
	}
	if cfg.DevLogOTP {
		return &DevLogMailer{}
	}
	return nil
}

// ResendMailer sends email via Resend HTTP API (matching quizlet-clone setup).
type ResendMailer struct {
	apiKey     string
	from       string
	endpoint   string
	httpClient *http.Client
}

func (m *ResendMailer) SendVerificationCode(ctx context.Context, toEmail, toName, code string, ttl time.Duration) error {
	endpoint := m.endpoint
	if endpoint == "" {
		endpoint = "https://api.resend.com/emails"
	}
	mins := int(ttl.Minutes())
	if mins < 1 {
		mins = 10
	}
	greeting := "Chào bạn,"
	if name := strings.TrimSpace(toName); name != "" {
		greeting = fmt.Sprintf("Chào %s,", html.EscapeString(name))
	}
	subject := fmt.Sprintf("[HQuizlet] Mã xác thực đăng ký: %s", code)
	htmlBody := fmt.Sprintf(`<!doctype html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;">
    <p style="margin:0 0 8px;font-size:13px;font-weight:700;letter-spacing:0.06em;color:#4255ff;text-transform:uppercase;">HQuizlet Platform</p>
    <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0f172a;">Xác thực địa chỉ email</h1>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155;">%s<br/>Nhập mã xác thực dưới đây để hoàn tất tạo tài khoản HQuizlet của bạn:</p>
    <div style="margin:24px 0;padding:18px;background:#eef0ff;border-radius:12px;text-align:center;">
      <span style="font-size:32px;font-weight:800;letter-spacing:0.3em;color:#4255ff;">%s</span>
    </div>
    <p style="margin:0 0 8px;font-size:13px;color:#64748b;">Mã có hiệu lực trong <strong>%d phút</strong>. Tuyệt đối không chia sẻ mã này cho bất kỳ ai.</p>
    <p style="margin:0;font-size:13px;color:#94a3b8;">Nếu bạn không yêu cầu đăng ký tài khoản, vui lòng bỏ qua email này.</p>
  </div>
</body>
</html>`, greeting, html.EscapeString(code), mins)
	textBody := fmt.Sprintf("Mã xác thực đăng ký HQuizlet của bạn là: %s\nMã có hiệu lực trong %d phút.", code, mins)

	payload, err := json.Marshal(map[string]any{
		"from":    m.from,
		"to":      []string{toEmail},
		"subject": subject,
		"html":    htmlBody,
		"text":    textBody,
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+m.apiKey)
	req.Header.Set("Content-Type", "application/json")

	client := m.httpClient
	if client == nil {
		client = &http.Client{Timeout: 10 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("resend request failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("resend returned %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}

// SMTPMailer sends verification emails over standard SMTP (e.g. Gmail App Password, Brevo, Mailpit).
type SMTPMailer struct {
	host string
	port string
	user string
	pass string
	from string
}

func (m *SMTPMailer) SendVerificationCode(_ context.Context, toEmail, _ string, code string, ttl time.Duration) error {
	mins := int(ttl.Minutes())
	if mins < 1 {
		mins = 10
	}
	fromAddr := extractBareEmail(m.from)
	if fromAddr == "" {
		fromAddr = m.user
	}
	msg := strings.Join([]string{
		fmt.Sprintf("From: %s", m.from),
		fmt.Sprintf("To: %s", toEmail),
		fmt.Sprintf("Subject: [HQuizlet] Ma xac thuc dang ky: %s", code),
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		fmt.Sprintf("Ma xac thuc dang ky tai khoan HQuizlet cua ban la: %s\nMa co hieu luc trong %d phut.", code, mins),
	}, "\r\n")
	addr := m.host + ":" + m.port
	var auth smtp.Auth
	if m.user != "" || m.pass != "" {
		auth = smtp.PlainAuth("", m.user, m.pass, m.host)
	}
	return smtp.SendMail(addr, auth, fromAddr, []string{toEmail}, []byte(msg))
}

func extractBareEmail(raw string) string {
	if start := strings.Index(raw, "<"); start >= 0 {
		if end := strings.Index(raw[start:], ">"); end > 1 {
			return strings.TrimSpace(raw[start+1 : start+end])
		}
	}
	return strings.TrimSpace(raw)
}

// DevLogMailer prints OTP codes to server logs for local development without an email provider.
type DevLogMailer struct{}

func (m *DevLogMailer) SendVerificationCode(_ context.Context, toEmail, _ string, code string, ttl time.Duration) error {
	log.Printf("[auth][dev-otp] verification code for %s = %s (expires in %s)", toEmail, code, ttl)
	return nil
}
