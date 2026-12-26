// Command gdrive-auth performs a one-time OAuth 2.0 desktop login to obtain a
// Google Drive refresh token and stores GDRIVE_REFRESH_TOKEN in .env.
package main

import (
	"bufio"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

const (
	authEndpoint  = "https://accounts.google.com/o/oauth2/v2/auth"
	tokenEndpoint = "https://oauth2.googleapis.com/token"
	driveScope    = "https://www.googleapis.com/auth/drive"
)

type installedClientFile struct {
	Installed struct {
		ClientID     string `json:"client_id"`
		ClientSecret string `json:"client_secret"`
	} `json:"installed"`
	Web struct {
		ClientID     string `json:"client_id"`
		ClientSecret string `json:"client_secret"`
	} `json:"web"`
}

type tokenResponse struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token"`
	ExpiresIn    int    `json:"expires_in"`
	Scope        string `json:"scope"`
	TokenType    string `json:"token_type"`
	Error        string `json:"error"`
	ErrorDesc    string `json:"error_description"`
}

func main() {
	envPath := flag.String("env", ".env", "Path to .env file to read client credentials from and save GDRIVE_REFRESH_TOKEN to")
	clientJSON := flag.String("client-json", "", "Optional path to Google OAuth client_secret_*.json")
	addr := flag.String("addr", "127.0.0.1:8765", "Local OAuth callback bind address")
	timeout := flag.Duration("timeout", 10*time.Minute, "Max time to wait for browser authorization")
	flag.Parse()

	clientID, clientSecret, err := loadClientCredentials(*envPath, *clientJSON)
	if err != nil {
		log.Fatalf("load client credentials: %v", err)
	}

	state, err := randomHex(24)
	if err != nil {
		log.Fatalf("generate state: %v", err)
	}

	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatalf("listen %s: %v", *addr, err)
	}
	defer ln.Close()

	redirectURI := fmt.Sprintf("http://%s/callback", ln.Addr().String())
	q := url.Values{}
	q.Set("client_id", clientID)
	q.Set("redirect_uri", redirectURI)
	q.Set("response_type", "code")
	q.Set("scope", driveScope)
	q.Set("access_type", "offline")
	q.Set("prompt", "consent")
	q.Set("state", state)
	authURL := authEndpoint + "?" + q.Encode()

	fmt.Println("OAUTH_URL=" + authURL)
	fmt.Println("Waiting for Google OAuth callback on " + redirectURI + " ...")

	done := make(chan error, 1)
	mux := http.NewServeMux()
	mux.HandleFunc("/callback", func(w http.ResponseWriter, r *http.Request) {
		if errParam := r.URL.Query().Get("error"); errParam != "" {
			msg := "Google OAuth trả về lỗi: " + errParam
			renderHTML(w, http.StatusBadRequest, "Ủy quyền thất bại", msg)
			done <- errors.New(msg)
			return
		}
		if r.URL.Query().Get("state") != state {
			renderHTML(w, http.StatusBadRequest, "Sai mã bảo mật (state)", "Vui lòng mở lại liên kết ủy quyền mới nhất.")
			return
		}
		code := r.URL.Query().Get("code")
		if code == "" {
			renderHTML(w, http.StatusBadRequest, "Thiếu authorization code", "Không nhận được mã code từ Google.")
			return
		}

		tok, err := exchangeCode(clientID, clientSecret, redirectURI, code)
		if err != nil {
			renderHTML(w, http.StatusBadGateway, "Đổi token thất bại", err.Error())
			done <- err
			return
		}
		if tok.RefreshToken == "" {
			err := errors.New("Google không trả về refresh_token (hãy thu hồi quyền app cũ rồi thử lại với prompt=consent)")
			renderHTML(w, http.StatusBadGateway, "Thiếu refresh_token", err.Error())
			done <- err
			return
		}

		if err := upsertEnvKey(*envPath, "GDRIVE_REFRESH_TOKEN", tok.RefreshToken); err != nil {
			renderHTML(w, http.StatusInternalServerError, "Không ghi được .env", err.Error())
			done <- err
			return
		}

		renderHTML(w, http.StatusOK, "Thành công!", "Đã lấy và lưu GDRIVE_REFRESH_TOKEN vào file .env. Bạn có thể đóng tab này và quay lại khung chat.")
		done <- nil
	})

	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	go func() {
		if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			done <- err
		}
	}()

	select {
	case err := <-done:
		_ = srv.Close()
		if err != nil {
			log.Fatalf("oauth failed: %v", err)
		}
		fmt.Printf("OK: saved GDRIVE_REFRESH_TOKEN to %s\n", *envPath)
	case <-time.After(*timeout):
		_ = srv.Close()
		log.Fatalf("timed out after %s waiting for authorization", *timeout)
	}
}

func loadClientCredentials(envPath, clientJSON string) (string, string, error) {
	if clientJSON != "" {
		raw, err := os.ReadFile(clientJSON)
		if err != nil {
			return "", "", err
		}
		var f installedClientFile
		if err := json.Unmarshal(raw, &f); err != nil {
			return "", "", err
		}
		if f.Installed.ClientID != "" && f.Installed.ClientSecret != "" {
			return f.Installed.ClientID, f.Installed.ClientSecret, nil
		}
		if f.Web.ClientID != "" && f.Web.ClientSecret != "" {
			return f.Web.ClientID, f.Web.ClientSecret, nil
		}
		return "", "", errors.New("client_id/client_secret not found in JSON")
	}

	id := strings.TrimSpace(os.Getenv("GDRIVE_CLIENT_ID"))
	secret := strings.TrimSpace(os.Getenv("GDRIVE_CLIENT_SECRET"))
	if id != "" && secret != "" {
		return id, secret, nil
	}

	envMap, err := readEnvFile(envPath)
	if err != nil {
		return "", "", err
	}
	if id == "" {
		id = envMap["GDRIVE_CLIENT_ID"]
	}
	if secret == "" {
		secret = envMap["GDRIVE_CLIENT_SECRET"]
	}
	if id == "" || secret == "" {
		return "", "", fmt.Errorf("GDRIVE_CLIENT_ID and GDRIVE_CLIENT_SECRET must be set in env or %s", envPath)
	}
	return id, secret, nil
}

func readEnvFile(path string) (map[string]string, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	out := map[string]string{}
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		out[strings.TrimSpace(k)] = strings.Trim(strings.TrimSpace(v), `"'`)
	}
	return out, sc.Err()
}

func upsertEnvKey(path, key, value string) error {
	raw, err := os.ReadFile(path)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	content := strings.ReplaceAll(string(raw), "\r\n", "\n")
	lines := strings.Split(content, "\n")
	prefix := key + "="
	replaced := false
	for i, line := range lines {
		if strings.HasPrefix(strings.TrimSpace(line), prefix) {
			lines[i] = prefix + value
			replaced = true
			break
		}
	}
	if !replaced {
		if len(lines) > 0 && lines[len(lines)-1] == "" {
			lines[len(lines)-1] = prefix + value
			lines = append(lines, "")
		} else {
			lines = append(lines, prefix+value, "")
		}
	}
	return os.WriteFile(path, []byte(strings.Join(lines, "\n")), 0600)
}

func exchangeCode(clientID, clientSecret, redirectURI, code string) (tokenResponse, error) {
	form := url.Values{}
	form.Set("code", code)
	form.Set("client_id", clientID)
	form.Set("client_secret", clientSecret)
	form.Set("redirect_uri", redirectURI)
	form.Set("grant_type", "authorization_code")

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.PostForm(tokenEndpoint, form)
	if err != nil {
		return tokenResponse{}, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return tokenResponse{}, err
	}
	var tok tokenResponse
	if err := json.Unmarshal(body, &tok); err != nil {
		return tokenResponse{}, fmt.Errorf("decode token response (%d): %w", resp.StatusCode, err)
	}
	if resp.StatusCode != http.StatusOK || tok.Error != "" {
		return tokenResponse{}, fmt.Errorf("token endpoint error (%d): %s %s", resp.StatusCode, tok.Error, tok.ErrorDesc)
	}
	return tok, nil
}

func randomHex(n int) (string, error) {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func renderHTML(w http.ResponseWriter, status int, title, body string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	fmt.Fprintf(w, `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>%s</title>
<style>body{font-family:system-ui,sans-serif;max-width:560px;margin:64px auto;padding:0 20px;line-height:1.6}h1{margin-bottom:8px}</style>
</head><body><h1>%s</h1><p>%s</p></body></html>`,
		html.EscapeString(title), html.EscapeString(title), html.EscapeString(body))
}
