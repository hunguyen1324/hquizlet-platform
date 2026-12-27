// Package gdrive provides a dependency-free Google Drive API v3 client for
// storing and byte-range streaming binary assets (videos, manga images, audio).
package gdrive

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultAPIBaseURL    = "https://www.googleapis.com/drive/v3"
	defaultUploadBaseURL = "https://www.googleapis.com/upload/drive/v3"
	defaultTokenURL      = "https://oauth2.googleapis.com/token"
	driveScope           = "https://www.googleapis.com/auth/drive"

	minResumableChunk     = 256 * 1024
	defaultResumableChunk = 8 * 1024 * 1024
	maxCacheEntries       = 4096
)

// ErrNotFound reports that no object exists in Google Drive for the given key.
var ErrNotFound = errors.New("gdrive: object not found")

// Config configures a Google Drive storage client.
// Either OAuth2 refresh-token credentials (ClientID + ClientSecret + RefreshToken)
// or a Service Account JSON file (CredentialsFile) must be provided.
type Config struct {
	ClientID        string
	ClientSecret    string
	RefreshToken    string
	CredentialsFile string
	FolderID        string

	// Optional overrides (mainly for tests).
	HTTPClient    *http.Client
	APIBaseURL    string
	UploadBaseURL string
	TokenURL      string
	ChunkSize     int
}

// Enabled reports whether enough auth and folder config is present to use Google Drive.
func (c Config) Enabled() bool {
	if strings.TrimSpace(c.FolderID) == "" {
		return false
	}
	if strings.TrimSpace(c.CredentialsFile) != "" {
		return true
	}
	return strings.TrimSpace(c.ClientID) != "" &&
		strings.TrimSpace(c.ClientSecret) != "" &&
		strings.TrimSpace(c.RefreshToken) != ""
}

// ObjectInfo holds metadata for one Drive file mapped to a logical storage key.
type ObjectInfo struct {
	ID      string
	Name    string
	Size    int64
	ModTime time.Time
}

// Client talks to Google Drive API v3 with automatic token refresh and
// in-memory key-to-fileID caching.
type Client struct {
	folderID      string
	apiBaseURL    string
	uploadBaseURL string
	chunkSize     int
	httpClient    *http.Client
	auth          *tokenManager

	mu    sync.RWMutex
	cache map[string]ObjectInfo
}

type serviceAccountKey struct {
	ClientEmail string `json:"client_email"`
	PrivateKey  string `json:"private_key"`
	TokenURI    string `json:"token_uri"`
}

type tokenManager struct {
	clientID     string
	clientSecret string
	refreshToken string

	saEmail string
	saKey   *rsa.PrivateKey

	tokenURL   string
	httpClient *http.Client

	mu        sync.Mutex
	token     string
	expiresAt time.Time
}

// New creates a validated Google Drive API client.
func New(cfg Config) (*Client, error) {
	cfg.FolderID = strings.TrimSpace(cfg.FolderID)
	if cfg.FolderID == "" {
		return nil, errors.New("gdrive: folder ID is required")
	}

	httpClient := cfg.HTTPClient
	if httpClient == nil {
		transport := &http.Transport{
			Proxy: http.ProxyFromEnvironment,
			DialContext: (&net.Dialer{
				Timeout:   15 * time.Second,
				KeepAlive: 30 * time.Second,
			}).DialContext,
			MaxIdleConns:          32,
			MaxIdleConnsPerHost:   16,
			IdleConnTimeout:       90 * time.Second,
			TLSHandshakeTimeout:   10 * time.Second,
			ResponseHeaderTimeout: 60 * time.Second,
		}
		httpClient = &http.Client{Transport: transport}
	}

	tokenURL := strings.TrimRight(strings.TrimSpace(cfg.TokenURL), "/")
	if tokenURL == "" {
		tokenURL = defaultTokenURL
	}

	tm := &tokenManager{
		tokenURL:   tokenURL,
		httpClient: httpClient,
	}

	if credFile := strings.TrimSpace(cfg.CredentialsFile); credFile != "" {
		raw, err := os.ReadFile(credFile)
		if err != nil {
			return nil, fmt.Errorf("gdrive: read credentials file: %w", err)
		}
		var sa serviceAccountKey
		if err := json.Unmarshal(raw, &sa); err != nil {
			return nil, fmt.Errorf("gdrive: parse credentials file: %w", err)
		}
		if sa.ClientEmail == "" || sa.PrivateKey == "" {
			return nil, errors.New("gdrive: service account JSON missing client_email or private_key")
		}
		priv, err := parseRSAPrivateKey([]byte(sa.PrivateKey))
		if err != nil {
			return nil, fmt.Errorf("gdrive: parse service account private_key: %w", err)
		}
		tm.saEmail = sa.ClientEmail
		tm.saKey = priv
		if cfg.TokenURL == "" && strings.TrimSpace(sa.TokenURI) != "" {
			tm.tokenURL = strings.TrimSpace(sa.TokenURI)
		}
	} else {
		tm.clientID = strings.TrimSpace(cfg.ClientID)
		tm.clientSecret = strings.TrimSpace(cfg.ClientSecret)
		tm.refreshToken = strings.TrimSpace(cfg.RefreshToken)
		if tm.clientID == "" || tm.clientSecret == "" || tm.refreshToken == "" {
			return nil, errors.New("gdrive: configure either GDRIVE_CREDENTIALS_FILE or GDRIVE_CLIENT_ID + GDRIVE_CLIENT_SECRET + GDRIVE_REFRESH_TOKEN")
		}
	}

	apiBase := strings.TrimRight(strings.TrimSpace(cfg.APIBaseURL), "/")
	if apiBase == "" {
		apiBase = defaultAPIBaseURL
	}
	uploadBase := strings.TrimRight(strings.TrimSpace(cfg.UploadBaseURL), "/")
	if uploadBase == "" {
		uploadBase = defaultUploadBaseURL
	}

	chunkSize := cfg.ChunkSize
	if chunkSize <= 0 {
		chunkSize = defaultResumableChunk
	}
	if chunkSize < minResumableChunk || chunkSize%minResumableChunk != 0 {
		return nil, fmt.Errorf("gdrive: chunk size must be a positive multiple of %d", minResumableChunk)
	}

	return &Client{
		folderID:      cfg.FolderID,
		apiBaseURL:    apiBase,
		uploadBaseURL: uploadBase,
		chunkSize:     chunkSize,
		httpClient:    httpClient,
		auth:          tm,
		cache:         make(map[string]ObjectInfo),
	}, nil
}

func (tm *tokenManager) getToken(ctx context.Context, forceRefresh bool) (string, error) {
	tm.mu.Lock()
	defer tm.mu.Unlock()

	if !forceRefresh && tm.token != "" && time.Now().Add(60*time.Second).Before(tm.expiresAt) {
		return tm.token, nil
	}

	form := url.Values{}
	if tm.saKey != nil {
		assertion, err := tm.signedJWT()
		if err != nil {
			return "", err
		}
		form.Set("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer")
		form.Set("assertion", assertion)
	} else {
		form.Set("grant_type", "refresh_token")
		form.Set("client_id", tm.clientID)
		form.Set("client_secret", tm.clientSecret)
		form.Set("refresh_token", tm.refreshToken)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, tm.tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := tm.httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("gdrive token request: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	var parsed struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
		Error       string `json:"error"`
		ErrorDesc   string `json:"error_description"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", fmt.Errorf("gdrive token decode (%d): %w", resp.StatusCode, err)
	}
	if resp.StatusCode != http.StatusOK || parsed.AccessToken == "" {
		return "", fmt.Errorf("gdrive token error (%d): %s %s", resp.StatusCode, parsed.Error, parsed.ErrorDesc)
	}
	ttl := time.Duration(parsed.ExpiresIn) * time.Second
	if ttl <= 0 {
		ttl = 50 * time.Minute
	}
	tm.token = parsed.AccessToken
	tm.expiresAt = time.Now().Add(ttl)
	return tm.token, nil
}

func (tm *tokenManager) signedJWT() (string, error) {
	now := time.Now().Unix()
	headerJSON, _ := json.Marshal(map[string]string{
		"alg": "RS256",
		"typ": "JWT",
	})
	claimsJSON, _ := json.Marshal(map[string]any{
		"iss":   tm.saEmail,
		"scope": driveScope,
		"aud":   tm.tokenURL,
		"iat":   now,
		"exp":   now + 3600,
	})
	unsigned := base64.RawURLEncoding.EncodeToString(headerJSON) + "." +
		base64.RawURLEncoding.EncodeToString(claimsJSON)
	sum := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, tm.saKey, crypto.SHA256, sum[:])
	if err != nil {
		return "", err
	}
	return unsigned + "." + base64.RawURLEncoding.EncodeToString(sig), nil
}

func parseRSAPrivateKey(pemBytes []byte) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode(pemBytes)
	if block == nil {
		return nil, errors.New("invalid PEM block")
	}
	if key, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		if rsaKey, ok := key.(*rsa.PrivateKey); ok {
			return rsaKey, nil
		}
		return nil, errors.New("non-RSA PKCS8 private key")
	}
	return x509.ParsePKCS1PrivateKey(block.Bytes)
}

func (c *Client) doAuthed(ctx context.Context, buildReq func() (*http.Request, error)) (*http.Response, error) {
	for attempt := 0; attempt < 2; attempt++ {
		tok, err := c.auth.getToken(ctx, attempt == 1)
		if err != nil {
			return nil, err
		}
		req, err := buildReq()
		if err != nil {
			return nil, err
		}
		req.Header.Set("Authorization", "Bearer "+tok)
		resp, err := c.httpClient.Do(req)
		if err != nil {
			return nil, err
		}
		if resp.StatusCode == http.StatusUnauthorized && attempt == 0 {
			io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
			resp.Body.Close()
			continue
		}
		return resp, nil
	}
	return nil, errors.New("gdrive: unauthorized after token refresh")
}

func (c *Client) cacheGet(key string) (ObjectInfo, bool) {
	c.mu.RLock()
	info, ok := c.cache[key]
	c.mu.RUnlock()
	return info, ok
}

func (c *Client) cacheSet(key string, info ObjectInfo) {
	c.mu.Lock()
	if len(c.cache) >= maxCacheEntries {
		c.cache = make(map[string]ObjectInfo)
	}
	c.cache[key] = info
	c.mu.Unlock()
}

func (c *Client) cacheDelete(key string) {
	c.mu.Lock()
	delete(c.cache, key)
	c.mu.Unlock()
}

func escapeDriveQueryValue(v string) string {
	v = strings.ReplaceAll(v, `\`, `\\`)
	v = strings.ReplaceAll(v, `'`, `\'`)
	return v
}

type driveFileResource struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Size         string `json:"size"`
	ModifiedTime string `json:"modifiedTime"`
}

func (f driveFileResource) toObjectInfo() ObjectInfo {
	size, _ := strconv.ParseInt(f.Size, 10, 64)
	mod, _ := time.Parse(time.RFC3339, f.ModifiedTime)
	return ObjectInfo{
		ID:      f.ID,
		Name:    f.Name,
		Size:    size,
		ModTime: mod,
	}
}

func (c *Client) listByKey(ctx context.Context, key string) ([]ObjectInfo, error) {
	q := fmt.Sprintf("'%s' in parents and appProperties has { key='storage_key' and value='%s' } and trashed=false",
		escapeDriveQueryValue(c.folderID), escapeDriveQueryValue(key))
	params := url.Values{}
	params.Set("q", q)
	params.Set("fields", "files(id,name,size,modifiedTime)")
	params.Set("orderBy", "modifiedTime desc")
	params.Set("pageSize", "10")
	params.Set("supportsAllDrives", "true")
	params.Set("includeItemsFromAllDrives", "true")
	endpoint := c.apiBaseURL + "/files?" + params.Encode()

	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		return http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	})
	if err != nil {
		return nil, fmt.Errorf("gdrive list %q: %w", key, err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("gdrive list %q: status %d: %s", key, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var out struct {
		Files []driveFileResource `json:"files"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return nil, fmt.Errorf("gdrive list decode: %w", err)
	}
	infos := make([]ObjectInfo, 0, len(out.Files))
	for _, f := range out.Files {
		infos = append(infos, f.toObjectInfo())
	}
	return infos, nil
}

// Stat returns metadata for key, using the in-memory cache when warm.
func (c *Client) Stat(ctx context.Context, key string) (ObjectInfo, error) {
	if info, ok := c.cacheGet(key); ok {
		return info, nil
	}
	files, err := c.listByKey(ctx, key)
	if err != nil {
		return ObjectInfo{}, err
	}
	if len(files) == 0 {
		return ObjectInfo{}, ErrNotFound
	}
	c.cacheSet(key, files[0])
	return files[0], nil
}

// Put streams content from r into Google Drive using a resumable upload session.
// Existing older files for the same key are removed after the new upload completes.
func (c *Client) Put(ctx context.Context, key, contentType string, r io.Reader) (ObjectInfo, error) {
	if strings.TrimSpace(key) == "" {
		return ObjectInfo{}, errors.New("gdrive: empty key")
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}

	existing, _ := c.listByKey(ctx, key)

	sessionURI, err := c.initiateResumableUploadInFolder(ctx, c.folderID, key, key, contentType)
	if err != nil {
		return ObjectInfo{}, err
	}

	info, err := c.uploadResumableChunks(ctx, sessionURI, contentType, r)
	if err != nil {
		return ObjectInfo{}, err
	}
	c.cacheSet(key, info)

	// Best-effort cleanup of superseded versions with the same storage_key.
	for _, old := range existing {
		if old.ID != "" && old.ID != info.ID {
			_ = c.deleteByID(ctx, old.ID)
		}
	}
	return info, nil
}

// PutInFolder streams a new object directly into a specific Drive folder ID
// (e.g. a per-video HLS segment subfolder) without a prior duplicate-list query.
func (c *Client) PutInFolder(ctx context.Context, folderID, name, storageKey, contentType string, r io.Reader) (ObjectInfo, error) {
	if strings.TrimSpace(folderID) == "" || strings.TrimSpace(name) == "" {
		return ObjectInfo{}, errors.New("gdrive: folderID and name are required")
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	sessionURI, err := c.initiateResumableUploadInFolder(ctx, folderID, name, storageKey, contentType)
	if err != nil {
		return ObjectInfo{}, err
	}
	return c.uploadResumableChunks(ctx, sessionURI, contentType, r)
}

// PutInFolderMultipart uploads a small object (e.g. an HLS .ts segment <= 16 MiB)
// in a single HTTP request (multipart/related), cutting Google Drive upload
// latency in half compared to 2-step resumable uploads.
func (c *Client) PutInFolderMultipart(ctx context.Context, folderID, name, storageKey, contentType string, data []byte) (ObjectInfo, error) {
	if strings.TrimSpace(folderID) == "" || strings.TrimSpace(name) == "" {
		return ObjectInfo{}, errors.New("gdrive: folderID and name are required")
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	meta := map[string]any{
		"name":    name,
		"parents": []string{folderID},
	}
	if storageKey != "" {
		meta["appProperties"] = map[string]string{"storage_key": storageKey}
	}
	metaBytes, err := json.Marshal(meta)
	if err != nil {
		return ObjectInfo{}, err
	}
	var rnd [12]byte
	_, _ = rand.Read(rnd[:])
	boundary := "hquizlet-" + hex.EncodeToString(rnd[:])

	var payload bytes.Buffer
	payload.Grow(len(metaBytes) + len(data) + 256)
	fmt.Fprintf(&payload, "--%s\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n", boundary)
	payload.Write(metaBytes)
	fmt.Fprintf(&payload, "\r\n--%s\r\nContent-Type: %s\r\n\r\n", boundary, contentType)
	payload.Write(data)
	fmt.Fprintf(&payload, "\r\n--%s--\r\n", boundary)

	bodyBytes := payload.Bytes()
	endpoint := c.uploadBaseURL + "/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,size,modifiedTime"
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
		if err != nil {
			return nil, err
		}
		req.ContentLength = int64(len(bodyBytes))
		req.Header.Set("Content-Type", "multipart/related; boundary="+boundary)
		return req, nil
	})
	if err != nil {
		return ObjectInfo{}, fmt.Errorf("gdrive multipart upload %q: %w", name, err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return ObjectInfo{}, err
	}
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return ObjectInfo{}, fmt.Errorf("gdrive multipart upload %q: status %d: %s", name, resp.StatusCode, strings.TrimSpace(string(respBody)))
	}
	var res driveFileResource
	if err := json.Unmarshal(respBody, &res); err != nil {
		return ObjectInfo{}, fmt.Errorf("gdrive multipart decode: %w", err)
	}
	info := res.toObjectInfo()
	if info.Size == 0 && len(data) > 0 {
		info.Size = int64(len(data))
	}
	return info, nil
}

// EnsureFolder creates (or reuses) a subfolder inside the configured parent folder.
func (c *Client) EnsureFolder(ctx context.Context, name string) (string, error) {
	if strings.TrimSpace(name) == "" {
		return "", errors.New("gdrive: folder name is required")
	}
	meta := map[string]any{
		"name":     name,
		"mimeType": "application/vnd.google-apps.folder",
		"parents":  []string{c.folderID},
		"appProperties": map[string]string{
			"storage_key": name,
		},
	}
	metaBytes, err := json.Marshal(meta)
	if err != nil {
		return "", err
	}
	endpoint := c.apiBaseURL + "/files?supportsAllDrives=true&fields=id"
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(metaBytes))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json; charset=UTF-8")
		return req, nil
	})
	if err != nil {
		return "", fmt.Errorf("gdrive create folder %q: %w", name, err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return "", fmt.Errorf("gdrive create folder %q: status %d: %s", name, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var out struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(body, &out); err != nil || out.ID == "" {
		return "", fmt.Errorf("gdrive create folder %q: invalid response", name)
	}
	return out.ID, nil
}

// StartResumableUpload opens a Google Drive resumable upload session so callers
// can stream 256 KiB-aligned chunks directly to Drive with near-zero local disk.
func (c *Client) StartResumableUpload(ctx context.Context, key, contentType string) (string, error) {
	if strings.TrimSpace(key) == "" {
		return "", errors.New("gdrive: empty key")
	}
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	return c.initiateResumableUploadInFolder(ctx, c.folderID, key, key, contentType)
}

// QueryResumableOffset checks how many bytes Google Drive has already received
// for a resumable upload session (used to make chunk retries idempotent).
func (c *Client) QueryResumableOffset(ctx context.Context, sessionURI string) (int64, bool, error) {
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPut, sessionURI, nil)
		if err != nil {
			return nil, err
		}
		req.ContentLength = 0
		req.Header.Set("Content-Range", "bytes */*")
		return req, nil
	})
	if err != nil {
		return 0, false, err
	}
	defer resp.Body.Close()
	io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	if resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusCreated {
		return 0, true, nil
	}
	if resp.StatusCode == http.StatusPermanentRedirect || resp.StatusCode == 308 {
		rng := resp.Header.Get("Range")
		if rng == "" {
			return 0, false, nil
		}
		if _, endStr, ok := strings.Cut(strings.TrimPrefix(rng, "bytes="), "-"); ok {
			if end, err := strconv.ParseInt(endStr, 10, 64); err == nil && end >= 0 {
				return end + 1, false, nil
			}
		}
		return 0, false, nil
	}
	return 0, false, fmt.Errorf("gdrive resumable status: %d", resp.StatusCode)
}

// UploadResumableChunk sends one chunk to an active resumable session.
// If finalTotal < 0, chunk must be a positive multiple of 256 KiB and the
// upload remains open. If finalTotal >= 0, the upload is finalized.
func (c *Client) UploadResumableChunk(ctx context.Context, sessionURI, contentType string, offset int64, chunk []byte, finalTotal int64) (ObjectInfo, bool, error) {
	if contentType == "" {
		contentType = "application/octet-stream"
	}
	if finalTotal < 0 {
		if len(chunk) == 0 || len(chunk)%minResumableChunk != 0 {
			return ObjectInfo{}, false, fmt.Errorf("gdrive: intermediate chunk size %d must be a multiple of %d", len(chunk), minResumableChunk)
		}
		if err := c.putIntermediateChunk(ctx, sessionURI, contentType, chunk, offset); err != nil {
			return ObjectInfo{}, false, err
		}
		return ObjectInfo{}, false, nil
	}
	info, err := c.putFinalChunk(ctx, sessionURI, contentType, chunk, offset, finalTotal)
	if err != nil {
		return ObjectInfo{}, false, err
	}
	return info, true, nil
}

// CacheAndCleanupKey caches info for key and removes older Drive copies (best-effort).
func (c *Client) CacheAndCleanupKey(ctx context.Context, key string, info ObjectInfo) {
	c.cacheSet(key, info)
	if existing, err := c.listByKey(ctx, key); err == nil {
		for _, old := range existing {
			if old.ID != "" && old.ID != info.ID {
				_ = c.deleteByID(ctx, old.ID)
			}
		}
	}
}

func (c *Client) initiateResumableUploadInFolder(ctx context.Context, folderID, name, storageKey, contentType string) (string, error) {
	meta := map[string]any{
		"name":    name,
		"parents": []string{folderID},
	}
	if storageKey != "" {
		meta["appProperties"] = map[string]string{
			"storage_key": storageKey,
		}
	}
	metaBytes, err := json.Marshal(meta)
	if err != nil {
		return "", err
	}
	endpoint := c.uploadBaseURL + "/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,size,modifiedTime"
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(metaBytes))
		if err != nil {
			return nil, err
		}
		req.Header.Set("Content-Type", "application/json; charset=UTF-8")
		req.Header.Set("X-Upload-Content-Type", contentType)
		return req, nil
	})
	if err != nil {
		return "", fmt.Errorf("gdrive initiate upload %q: %w", name, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		return "", fmt.Errorf("gdrive initiate upload %q: status %d: %s", name, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	loc := resp.Header.Get("Location")
	if loc == "" {
		return "", errors.New("gdrive initiate upload: missing Location header")
	}
	return loc, nil
}

func (c *Client) uploadResumableChunks(ctx context.Context, sessionURI, contentType string, r io.Reader) (ObjectInfo, error) {
	buf := make([]byte, c.chunkSize)
	var offset int64

	for {
		n, readErr := readFullUpTo(r, buf)
		if readErr != nil && !errors.Is(readErr, io.EOF) {
			return ObjectInfo{}, readErr
		}
		isFinal := errors.Is(readErr, io.EOF)
		chunk := buf[:n]

		if n == 0 && offset == 0 {
			// Upload an empty file with a single finalized PUT.
			return c.putFinalChunk(ctx, sessionURI, contentType, nil, 0, 0)
		}
		if n == 0 && isFinal {
			// Previous chunk ended on an exact chunkSize boundary; finalize with total length.
			return c.putFinalChunk(ctx, sessionURI, contentType, nil, offset, offset)
		}

		if isFinal {
			return c.putFinalChunk(ctx, sessionURI, contentType, chunk, offset, offset+int64(n))
		}

		if err := c.putIntermediateChunk(ctx, sessionURI, contentType, chunk, offset); err != nil {
			return ObjectInfo{}, err
		}
		offset += int64(n)
	}
}

func readFullUpTo(r io.Reader, buf []byte) (int, error) {
	total := 0
	for total < len(buf) {
		n, err := r.Read(buf[total:])
		total += n
		if err != nil {
			return total, err
		}
	}
	return total, nil
}

func (c *Client) putIntermediateChunk(ctx context.Context, sessionURI, contentType string, chunk []byte, offset int64) error {
	end := offset + int64(len(chunk)) - 1
	contentRange := fmt.Sprintf("bytes %d-%d/*", offset, end)
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodPut, sessionURI, bytes.NewReader(chunk))
		if err != nil {
			return nil, err
		}
		req.ContentLength = int64(len(chunk))
		req.Header.Set("Content-Type", contentType)
		req.Header.Set("Content-Range", contentRange)
		return req, nil
	})
	if err != nil {
		return fmt.Errorf("gdrive upload chunk at %d: %w", offset, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusPermanentRedirect || resp.StatusCode == 308 || resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusCreated {
		io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		return nil
	}
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	return fmt.Errorf("gdrive upload chunk at %d: status %d: %s", offset, resp.StatusCode, strings.TrimSpace(string(body)))
}

func (c *Client) putFinalChunk(ctx context.Context, sessionURI, contentType string, chunk []byte, offset, total int64) (ObjectInfo, error) {
	var contentRange string
	if len(chunk) == 0 {
		contentRange = fmt.Sprintf("bytes */%d", total)
	} else {
		contentRange = fmt.Sprintf("bytes %d-%d/%d", offset, offset+int64(len(chunk))-1, total)
	}

	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		var bodyReader io.Reader
		if len(chunk) > 0 {
			bodyReader = bytes.NewReader(chunk)
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPut, sessionURI, bodyReader)
		if err != nil {
			return nil, err
		}
		req.ContentLength = int64(len(chunk))
		req.Header.Set("Content-Type", contentType)
		req.Header.Set("Content-Range", contentRange)
		return req, nil
	})
	if err != nil {
		return ObjectInfo{}, fmt.Errorf("gdrive finalize upload: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return ObjectInfo{}, err
	}
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return ObjectInfo{}, fmt.Errorf("gdrive finalize upload: status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var res driveFileResource
	if err := json.Unmarshal(body, &res); err != nil {
		return ObjectInfo{}, fmt.Errorf("gdrive finalize decode: %w", err)
	}
	info := res.toObjectInfo()
	if info.Size == 0 && total > 0 {
		info.Size = total
	}
	return info, nil
}

// GetRange opens a streaming byte-range reader for [start, start+length).
// If length < 0, streams from start to the end of the file.
func (c *Client) GetRange(ctx context.Context, key string, start, length int64) (io.ReadCloser, error) {
	if start < 0 {
		start = 0
	}
	for attempt := 0; attempt < 2; attempt++ {
		info, err := c.Stat(ctx, key)
		if err != nil {
			return nil, err
		}
		endpoint := fmt.Sprintf("%s/files/%s?alt=media&supportsAllDrives=true", c.apiBaseURL, url.PathEscape(info.ID))
		var rangeHeader string
		if length >= 0 {
			if length == 0 {
				return io.NopCloser(bytes.NewReader(nil)), nil
			}
			rangeHeader = fmt.Sprintf("bytes=%d-%d", start, start+length-1)
		} else if start > 0 {
			rangeHeader = fmt.Sprintf("bytes=%d-", start)
		}

		resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
			req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
			if err != nil {
				return nil, err
			}
			if rangeHeader != "" {
				req.Header.Set("Range", rangeHeader)
			}
			return req, nil
		})
		if err != nil {
			return nil, fmt.Errorf("gdrive download %q: %w", key, err)
		}
		if resp.StatusCode == http.StatusNotFound && attempt == 0 {
			io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
			resp.Body.Close()
			c.cacheDelete(key)
			continue
		}
		if resp.StatusCode == http.StatusNotFound {
			resp.Body.Close()
			return nil, ErrNotFound
		}
		if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
			body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
			resp.Body.Close()
			return nil, fmt.Errorf("gdrive download %q: status %d: %s", key, resp.StatusCode, strings.TrimSpace(string(body)))
		}
		return resp.Body, nil
	}
	return nil, ErrNotFound
}

// Delete removes all Drive files matching key inside the configured folder.
// Missing keys succeed so cleanup workers are idempotent.
func (c *Client) Delete(ctx context.Context, key string) error {
	c.cacheDelete(key)
	files, err := c.listByKey(ctx, key)
	if err != nil {
		return err
	}
	for _, f := range files {
		if err := c.deleteByID(ctx, f.ID); err != nil {
			return err
		}
	}
	return nil
}

// GetRangeByID streams [start, start+length) directly by Google Drive file ID.
// If length < 0, streams from start to EOF.
func (c *Client) GetRangeByID(ctx context.Context, fileID string, start, length int64) (io.ReadCloser, error) {
	if start < 0 {
		start = 0
	}
	endpoint := fmt.Sprintf("%s/files/%s?alt=media&supportsAllDrives=true", c.apiBaseURL, url.PathEscape(fileID))
	var rangeHeader string
	if length >= 0 {
		if length == 0 {
			return io.NopCloser(bytes.NewReader(nil)), nil
		}
		rangeHeader = fmt.Sprintf("bytes=%d-%d", start, start+length-1)
	} else if start > 0 {
		rangeHeader = fmt.Sprintf("bytes=%d-", start)
	}
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return nil, err
		}
		if rangeHeader != "" {
			req.Header.Set("Range", rangeHeader)
		}
		return req, nil
	})
	if err != nil {
		return nil, fmt.Errorf("gdrive download %s: %w", fileID, err)
	}
	if resp.StatusCode == http.StatusNotFound {
		resp.Body.Close()
		return nil, ErrNotFound
	}
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
		resp.Body.Close()
		return nil, fmt.Errorf("gdrive download %s: status %d: %s", fileID, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return resp.Body, nil
}

// DeleteByID removes a single Google Drive file or folder by ID (idempotent on 404).
func (c *Client) DeleteByID(ctx context.Context, fileID string) error {
	return c.deleteByID(ctx, fileID)
}

func (c *Client) deleteByID(ctx context.Context, fileID string) error {
	endpoint := fmt.Sprintf("%s/files/%s?supportsAllDrives=true", c.apiBaseURL, url.PathEscape(fileID))
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		return http.NewRequestWithContext(ctx, http.MethodDelete, endpoint, nil)
	})
	if err != nil {
		return fmt.Errorf("gdrive delete %s: %w", fileID, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNoContent || resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusNotFound {
		return nil
	}
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	return fmt.Errorf("gdrive delete %s: status %d: %s", fileID, resp.StatusCode, strings.TrimSpace(string(body)))
}

// CheckQuota verifies that the Google Drive account has at least needBytes free.
// Accounts without a finite quota limit (e.g. Workspace Shared Drives) pass.
func (c *Client) CheckQuota(ctx context.Context, needBytes int64) error {
	endpoint := c.apiBaseURL + "/about?fields=storageQuota"
	resp, err := c.doAuthed(ctx, func() (*http.Request, error) {
		return http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	})
	if err != nil {
		return fmt.Errorf("gdrive quota check: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("gdrive quota check: status %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var out struct {
		StorageQuota struct {
			Limit string `json:"limit"`
			Usage string `json:"usage"`
		} `json:"storageQuota"`
	}
	if err := json.Unmarshal(body, &out); err != nil {
		return fmt.Errorf("gdrive quota decode: %w", err)
	}
	limit, _ := strconv.ParseInt(out.StorageQuota.Limit, 10, 64)
	usage, _ := strconv.ParseInt(out.StorageQuota.Usage, 10, 64)
	if limit > 0 && limit-usage < needBytes {
		return fmt.Errorf("gdrive quota insufficient: free=%d need=%d", limit-usage, needBytes)
	}
	return nil
}
