package main

import (
	"bufio"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/packages/authz"
)

type serviceHealth struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	Status string `json:"status"`
}

type verifiedIdentity struct {
	Authenticated bool     `json:"authenticated"`
	UserID        int64    `json:"userId"`
	Email         string   `json:"email"`
	Name          string   `json:"name"`
	Role          string   `json:"role"`
	PlatformRoles []string `json:"platformRoles"`
	OrgRoles      []string `json:"orgRoles"`
}

var authCache = newTokenCache(60 * time.Second)
var internalSigningKey = env("INTERNAL_SIGNING_KEY", "")

// Tuned upstream HTTP client: Go's http.DefaultTransport defaults to
// MaxIdleConnsPerHost=2, which causes TCP churn when serving parallel manga
// spreads, prefetches, and concurrent users.
var upstreamClient = &http.Client{
	CheckRedirect: func(_ *http.Request, _ []*http.Request) error {
		return http.ErrUseLastResponse
	},
	Transport: &http.Transport{
		DialContext: (&net.Dialer{
			Timeout:   10 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		MaxIdleConns:          256,
		MaxIdleConnsPerHost:   64,
		MaxConnsPerHost:       0,
		IdleConnTimeout:       90 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
	},
}

func signInternalIdentity(userID int64, role, platformRoles string, ts int64) string {
	if internalSigningKey == "" {
		return ""
	}
	msg := strconv.FormatInt(userID, 10) + "|" + role + "|" + platformRoles + "|" + strconv.FormatInt(ts, 10)
	mac := hmac.New(sha256.New, []byte(internalSigningKey))
	mac.Write([]byte(msg))
	return hex.EncodeToString(mac.Sum(nil))
}

func platformRolesHeader(roles []string) string {
	return strings.Join(roles, ",")
}

func injectIdentityHeaders(r *http.Request, identity verifiedIdentity) {
	r.Header.Del("X-User-ID")
	r.Header.Del("X-User-Role")
	r.Header.Del("X-User-Roles")
	r.Header.Del("X-User-Org-Roles")
	r.Header.Del("X-Participant-ID")
	r.Header.Del("X-Live-Role")
	r.Header.Del("X-Class-Role")
	r.Header.Del("X-Member-ID")
	r.Header.Set("X-User-ID", strconv.FormatInt(identity.UserID, 10))
	r.Header.Set("X-User-Role", identity.Role)
	rolesHdr := platformRolesHeader(identity.PlatformRoles)
	orgHdr := strings.Join(identity.OrgRoles, ",")
	if orgHdr != "" {
		r.Header.Set("X-User-Org-Roles", orgHdr)
	}
	if rolesHdr != "" {
		r.Header.Set("X-User-Roles", rolesHdr)
	}

	if internalSigningKey != "" {
		ts := time.Now().Unix()
		sig := signInternalIdentity(identity.UserID, identity.Role, rolesHdr, ts)
		if orgHdr != "" {
			mac := hmac.New(sha256.New, []byte(internalSigningKey))
			fmt.Fprintf(mac, "%d|%s|%s|%s|%d", identity.UserID, identity.Role, rolesHdr, orgHdr, ts)
			sig = hex.EncodeToString(mac.Sum(nil))
		}
		r.Header.Set("X-Internal-Ts", strconv.FormatInt(ts, 10))
		r.Header.Set("X-Internal-Sig", sig)
	}
}

func main() {
	port := env("PORT", "8080")
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", health("gateway"))
	mux.HandleFunc("GET /healthz/services", servicesHealth)
	mux.HandleFunc("GET /metrics", rateLimitStats.writePrometheus)

	authURL := env("AUTH_SERVICE_URL", "http://localhost:8081")
	studyURL := env("STUDY_SERVICE_URL", "http://localhost:8082")
	quizURL := env("QUIZ_SERVICE_URL", "http://localhost:8083")
	classURL := env("CLASS_SERVICE_URL", "http://localhost:8084")
	paymentURL := env("PAYMENT_SERVICE_URL", "http://localhost:8085")
	fileURL := env("FILE_SERVICE_URL", "http://localhost:8086")
	mux.HandleFunc("/v1/auth/", authProxy(authURL))
	mux.HandleFunc("/v1/me/", authenticatedProxy(authURL, authURL))
	// Phase 2: personal dashboard statistics & smart review queue are owned by the study service.
	mux.HandleFunc("GET /v1/me/study-stats", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("GET /v1/me/reading-quiz", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("POST /v1/me/reading-quiz", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("GET /v1/me/readings", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("GET /v1/me/review-queue", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("POST /v1/me/review-queue/create-set", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("GET /v1/me/kanji-notes", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("PUT /v1/me/kanji-notes", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("GET /v1/massif", authenticatedProxy(authURL, studyURL))
	// Study verifies a scoped, expiring audio ticket for native media Range requests.
	mux.HandleFunc("GET /v1/quiz-audio", reverseProxy(studyURL))
	// Class validates a scoped video ticket and current permissions for every Range request.
	mux.HandleFunc("GET /v1/class-video-stream", reverseProxy(classURL))
	mux.HandleFunc("GET /v1/class-video-hls", authenticatedProxy(authURL, classURL))
	// /v1/study-sets/{id} goes to study; /v1/study-sets/{id}/quiz/* goes to quiz.
	mux.HandleFunc("/v1/study-sets", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/study-sets/", routeStudySets(authURL, studyURL, quizURL))
	mux.HandleFunc("/v1/quiz-sessions", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/quiz-sessions/", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/flashcards/", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/folders", authenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/folders/", authenticatedProxy(authURL, studyURL))

	// Phase 6: Live Session Routes [P6-GW-01]
	// Host endpoints -> authenticated proxy
	mux.HandleFunc("POST /v1/live-sessions", authenticatedProxy(authURL, quizURL))
	mux.HandleFunc("GET /v1/live-sessions/{sessionId}", authenticatedProxy(authURL, quizURL))
	mux.HandleFunc("POST /v1/live-sessions/{sessionId}/start", authenticatedProxy(authURL, quizURL))
	mux.HandleFunc("POST /v1/live-sessions/{sessionId}/questions/current/close", authenticatedProxy(authURL, quizURL))
	mux.HandleFunc("POST /v1/live-sessions/{sessionId}/questions/next", authenticatedProxy(authURL, quizURL))
	mux.HandleFunc("POST /v1/live-sessions/{sessionId}/end", authenticatedProxy(authURL, quizURL))
	mux.HandleFunc("GET /v1/live-sessions/{sessionId}/leaderboard", authenticatedOrParticipantProxy(authURL, quizURL))

	// Public join endpoint (rate-limited)
	mux.HandleFunc("POST /v1/live-sessions/{code}/join", rateLimitProxy(quizURL))

	// Player endpoints (participant token verified by Quiz service)
	mux.HandleFunc("POST /v1/live-sessions/{sessionId}/answers", participantProxy(quizURL))
	mux.HandleFunc("GET /v1/live-sessions/{sessionId}/player-state", participantProxy(quizURL))

	// SSE endpoint (host or player scope)
	mux.HandleFunc("GET /v1/live-sessions/{sessionId}/events", sseProxy(authURL, quizURL))

	// Phase 7: Class and Activity routes [P7-GW-01]
	mux.HandleFunc("/v1/classes", authenticatedProxy(authURL, classURL))
	mux.HandleFunc("/v1/classes/", authenticatedProxy(authURL, classURL))
	mux.HandleFunc("/v1/activity", authenticatedProxy(authURL, classURL))
	mux.HandleFunc("/v1/media", authenticatedProxy(authURL, classURL))
	mux.HandleFunc("/v1/media/", authenticatedProxy(authURL, classURL))
	mux.HandleFunc("GET /v1/media-stream", reverseProxy(classURL))
	mux.HandleFunc("/v1/manga", authenticatedProxy(authURL, classURL))
	mux.HandleFunc("/v1/manga/", authenticatedProxy(authURL, classURL))

	// Phase 9: File upload routes [P9-GW-01]
	mux.HandleFunc("POST /v1/files/presign", authenticatedProxy(authURL, fileURL))
	mux.HandleFunc("/v1/files/", authenticatedProxy(authURL, fileURL))
	mux.HandleFunc("GET /v1/files", authenticatedProxy(authURL, fileURL))

	// Phase 10: TTS & Language routes → Auth service
	mux.HandleFunc("GET /v1/tts", authenticatedProxy(authURL, authURL))
	mux.HandleFunc("GET /v1/languages", authenticatedProxy(authURL, authURL))

	// Phase 10: Import routes → Study service (authenticated)
	// Import routes are matched via /v1/study-sets/ wildcard above, no extra route needed

	// Phase 10: Template download → Study service (no auth required)
	mux.HandleFunc("GET /v1/templates/", reverseProxy(studyURL))

	// Phase 8: Payment, Wallet, and Entitlement routes [P8-GW-01]
	// Webhook: forwarded raw (NO authenticatedProxy), SePay verifies via Apikey header
	mux.HandleFunc("POST /v1/payments/webhooks/sepay", reverseProxy(paymentURL))
	// Internal endpoint for other services (Study service calls this)
	mux.HandleFunc("GET /internal/payment/", reverseProxy(paymentURL))
	// Authenticated payment routes
	mux.HandleFunc("GET /v1/wallet", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("GET /v1/wallet/transactions", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("POST /v1/payments/orders", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("GET /v1/payments/orders/pending", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("DELETE /v1/payments/orders/", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("GET /v1/payments/orders/", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("POST /v1/entitlements/purchase", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("GET /v1/entitlements/check", optionalAuthenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("GET /v1/entitlements", authenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("PUT /v1/study-sets/", routeStudySetPrice(authURL, studyURL, paymentURL))
	// Admin payment routes (coarse admin gate at the edge; services re-check each action)
	mux.HandleFunc("GET /v1/admin/payments/orders", adminAuthenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("GET /v1/admin/wallet/transactions", adminAuthenticatedProxy(authURL, paymentURL))
	mux.HandleFunc("POST /v1/admin/wallet/credit", adminAuthenticatedProxy(authURL, paymentURL))

	// Admin console routes -> auth service (users, roles, assignments, audit)
	mux.HandleFunc("/v1/admin/", adminAuthenticatedProxy(authURL, authURL))
	mux.HandleFunc("/v1/admin/study-sets", adminAuthenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/admin/study-sets/", adminAuthenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/admin/readings/neta", adminAuthenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/admin/study-system", adminAuthenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/admin/top-content", adminAuthenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/admin/study-stats", adminAuthenticatedProxy(authURL, studyURL))
	mux.HandleFunc("/v1/admin/class-stats", adminAuthenticatedProxy(authURL, classURL))
	mux.HandleFunc("/v1/admin/classes", adminAuthenticatedProxy(authURL, classURL))
	mux.HandleFunc("GET /v1/admin/payments/stats", adminAuthenticatedProxy(authURL, paymentURL))

	log.Printf("[gateway] listening on :%s (trusted proxies: %s)", port, trustedProxySpec)
	// Public per-IP limits run before routing; per-user and per-participant
	// budgets run inside the proxy helpers once the identity is verified.
	handler := cors(logging(requestID(rateLimits.ipRateLimit(mux))))
	if err := http.ListenAndServe(":"+port, handler); err != nil {
		log.Fatal(err)
	}
}

func routeStudySets(authTarget, studyTarget, quizTarget string) http.HandlerFunc {
	studyHandler := authenticatedProxy(authTarget, studyTarget)
	quizHandler := authenticatedProxy(authTarget, quizTarget)
	return func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "/quiz/") {
			quizHandler(w, r)
			return
		}
		studyHandler(w, r)
	}
}

// routeStudySetPrice routes PUT /v1/study-sets/{id}/price to payment service.
func routeStudySetPrice(authTarget, studyTarget, paymentTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/price") && r.Method == http.MethodPut {
			authenticatedProxy(authTarget, paymentTarget)(w, r)
			return
		}
		authenticatedProxy(authTarget, studyTarget)(w, r)
	}
}

func servicesHealth(w http.ResponseWriter, r *http.Request) {
	services := []serviceHealth{
		{Name: "gateway", URL: "http://localhost:" + env("PORT", "8080") + "/healthz"},
		{Name: "auth", URL: env("AUTH_SERVICE_URL", "http://localhost:8081") + "/healthz"},
		{Name: "study", URL: env("STUDY_SERVICE_URL", "http://localhost:8082") + "/healthz"},
		{Name: "quiz", URL: env("QUIZ_SERVICE_URL", "http://localhost:8083") + "/healthz"},
		{Name: "class", URL: env("CLASS_SERVICE_URL", "http://localhost:8084") + "/healthz"},
		{Name: "payment", URL: env("PAYMENT_SERVICE_URL", "http://localhost:8085") + "/healthz"},
		{Name: "file", URL: env("FILE_SERVICE_URL", "http://localhost:8086") + "/healthz"},
	}
	for i := range services {
		if services[i].Name == "gateway" {
			services[i].Status = "ok"
			continue
		}
		services[i].Status = checkHealth(r.Context(), services[i].URL)
	}
	writeJSON(w, http.StatusOK, map[string][]serviceHealth{"services": services})
}

func checkHealth(ctx context.Context, url string) string {
	ctx, cancel := context.WithTimeout(ctx, 800*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "offline"
	}
	resp, err := upstreamClient.Do(req)
	if err != nil {
		return "offline"
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "offline"
	}
	return "ok"
}

// authenticatedProxy verifies the bearer token with Auth before forwarding.
// Client-supplied X-User-ID is never trusted.
func authenticatedProxy(authTarget, serviceTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		identity, status, err := verifyIdentity(r.Context(), authTarget, r.Header.Get("Authorization"))
		if err != nil {
			if status == http.StatusUnauthorized {
				writeGatewayError(w, r, status, "UNAUTHORIZED", "authentication required")
				return
			}
			writeGatewayError(w, r, status, "AUTH_UNAVAILABLE", "authentication service unavailable")
			return
		}
		if !rateLimits.allowUser(w, r, identity.UserID, ruleAPIUser) {
			return
		}
		// Strip all client-supplied identity headers and inject
		injectIdentityHeaders(r, identity)
		reverseProxy(serviceTarget)(w, r)
	}
}

// canAccessAdminConsole is the gateway's coarse check for /v1/admin/*. Full admins pass via
// dashboard:ViewAdmin; the read-only PlatformSupport role passes via user:List. Services still
// re-check every action with authz.Can, so this only narrows unauthenticated traffic.
func canAccessAdminConsole(p authz.Principal) bool {
	res := authz.Resource{Type: "platform"}
	return authz.Can(p, authz.ActionDashboardViewAdmin, res) || authz.Can(p, authz.ActionUserList, res)
}

// adminAuthenticatedProxy verifies the bearer token and requires admin-console access
// before forwarding. Client-supplied identity headers are always replaced.
func adminAuthenticatedProxy(authTarget, serviceTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		identity, status, err := verifyIdentity(r.Context(), authTarget, r.Header.Get("Authorization"))
		if err != nil {
			if status == http.StatusUnauthorized {
				writeGatewayError(w, r, status, "UNAUTHORIZED", "authentication required")
				return
			}
			writeGatewayError(w, r, status, "AUTH_UNAVAILABLE", "authentication service unavailable")
			return
		}
		principal := authz.Principal{
			UserID:        identity.UserID,
			LegacyRole:    identity.Role,
			PlatformRoles: identity.PlatformRoles,
		}
		if !canAccessAdminConsole(principal) {
			writeGatewayError(w, r, http.StatusForbidden, "FORBIDDEN", "admin access required")
			return
		}
		adminRule := ruleAdminRead
		if r.Method != http.MethodGet {
			adminRule = ruleAdminWrite
		}
		if !rateLimits.allowUser(w, r, identity.UserID, adminRule) {
			return
		}
		injectIdentityHeaders(r, identity)
		reverseProxy(serviceTarget)(w, r)
	}
}

// optionalAuthenticatedProxy forwards anonymous requests, but verifies and
// injects identity when a bearer token is present.
func optionalAuthenticatedProxy(authTarget, serviceTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		r.Header.Del("X-User-ID")
		r.Header.Del("X-User-Role")
		r.Header.Del("X-User-Roles")
		r.Header.Del("X-User-Org-Roles")
		r.Header.Del("X-Participant-ID")
		r.Header.Del("X-Live-Role")
		r.Header.Del("X-Class-Role")
		r.Header.Del("X-Member-ID")

		if strings.HasPrefix(auth, "Bearer ") {
			identity, status, err := verifyIdentity(r.Context(), authTarget, auth)
			if err != nil {
				if status == http.StatusUnauthorized {
					writeGatewayError(w, r, status, "UNAUTHORIZED", "authentication required")
					return
				}
				writeGatewayError(w, r, status, "AUTH_UNAVAILABLE", "authentication service unavailable")
				return
			}
			injectIdentityHeaders(r, identity)
		}

		reverseProxy(serviceTarget)(w, r)
	}
}

// participantProxy forwards participant-token requests to Quiz for server-side verification.
// Never injects participant ID from client headers.
func participantProxy(serviceTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !rateLimits.allowParticipant(w, r, ruleLivePlayer) {
			return
		}
		// Strip spoofed identity headers
		r.Header.Del("X-User-ID")
		r.Header.Del("X-Participant-ID")
		r.Header.Del("X-Live-Role")
		// Forward the Authorization header as-is; Quiz service verifies the token
		reverseProxy(serviceTarget)(w, r)
	}
}

// authenticatedOrParticipantProxy accepts either host auth or participant token.
func authenticatedOrParticipantProxy(authTarget, serviceTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		auth := r.Header.Get("Authorization")
		if strings.HasPrefix(auth, "Bearer ") {
			// Try host auth first
			_, status, err := verifyIdentity(r.Context(), authTarget, auth)
			if err == nil && status == http.StatusOK {
				// Host authenticated
				identity, _, _ := verifyIdentity(r.Context(), authTarget, auth)
				injectIdentityHeaders(r, identity)
				reverseProxy(serviceTarget)(w, r)
				return
			}
			// Fall through to participant proxy
		}
		participantProxy(serviceTarget)(w, r)
	}
}

// rateLimitProxy is the public join proxy: it applies per-IP and per-room-code
// limits, and locks an IP out for a while after it burns through its budget of
// wrong room codes (room-code enumeration defence).
func rateLimitProxy(serviceTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// Strip all identity headers from public requests
		r.Header.Del("X-User-ID")
		r.Header.Del("X-Participant-ID")
		r.Header.Del("X-Live-Role")
		r.Header.Del("Authorization")

		ip := clientIPFromRequest(r)
		code := strings.ToUpper(strings.TrimSpace(liveSessionID(r.URL.Path)))
		if blocked, retry := rateLimits.badCodeBlocked("POST /v1/live-sessions/{code}/join", ip); blocked {
			writeRateLimited(w, r, retry)
			return
		}
		if allowed, retry := rateLimits.check("POST /v1/live-sessions/{code}/join", "ip:"+ip, ruleLiveJoinIP); !allowed {
			writeRateLimited(w, r, retry)
			return
		}
		if allowed, retry := rateLimits.check("POST /v1/live-sessions/{code}/join", "ipcode:"+ip+":"+code, ruleLiveJoinCode); !allowed {
			writeRateLimited(w, r, retry)
			return
		}

		recorder := &responseWriter{ResponseWriter: w, status: http.StatusOK}
		reverseProxy(serviceTarget)(recorder, r)
		if recorder.status == http.StatusNotFound && code != "" {
			rateLimits.recordBadCode(ip)
		}
	}
}

// sseProxy handles SSE streaming with proper flush and cancel propagation [P6-GW-02]
func sseProxy(authTarget, serviceTarget string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// Determine if this is a host or participant request
		auth := r.Header.Get("Authorization")
		isHost := false
		if strings.HasPrefix(auth, "Bearer ") {
			identity, status, err := verifyIdentity(r.Context(), authTarget, auth)
			if err == nil && status == http.StatusOK {
				isHost = true
				injectIdentityHeaders(r, identity)
			}
		}
		if !isHost {
			// Participant SSE
			r.Header.Del("X-User-ID")
			r.Header.Del("X-Participant-ID")
			r.Header.Del("X-Live-Role")
		}

		// Make upstream request with context for cancel propagation
		targetURL := strings.TrimRight(serviceTarget, "/") + r.URL.RequestURI()
		req, err := http.NewRequestWithContext(r.Context(), r.Method, targetURL, nil)
		if err != nil {
			writeGatewayError(w, r, http.StatusBadGateway, "BAD_GATEWAY", "invalid upstream request")
			return
		}
		req.Header = r.Header.Clone()
		// Replace any client-supplied forwarding chain with the resolved client IP.
		req.Header.Set("X-Forwarded-For", clientIPFromRequest(r))
		req.Header.Del("X-Real-IP")
		if r.Header.Get("X-Forwarded-Host") == "" {
			req.Header.Set("X-Forwarded-Host", r.Host)
		}
		if r.Header.Get("X-Forwarded-Proto") == "" {
			if r.TLS != nil {
				req.Header.Set("X-Forwarded-Proto", "https")
			} else {
				req.Header.Set("X-Forwarded-Proto", "http")
			}
		}

		// Don't use default client timeout for SSE
		client := &http.Client{Timeout: 0}
		resp, err := client.Do(req)
		if err != nil {
			writeGatewayError(w, r, http.StatusBadGateway, "UPSTREAM_UNAVAILABLE", "upstream unavailable")
			return
		}
		defer resp.Body.Close()

		// Set SSE headers
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("Connection", "keep-alive")
		w.Header().Set("X-Accel-Buffering", "no")
		w.WriteHeader(resp.StatusCode)

		flusher, ok := w.(http.Flusher)

		// Stream response with flush
		scanner := bufio.NewScanner(resp.Body)
		scanner.Buffer(make([]byte, 64*1024), 64*1024)
		for scanner.Scan() {
			line := scanner.Text()
			_, _ = io.WriteString(w, line+"\n")
			// Flush after each line for SSE
			if ok {
				flusher.Flush()
			}
			// Check client disconnect
			if r.Context().Err() != nil {
				return
			}
		}
	}
}

func verifyIdentity(ctx context.Context, authTarget, authorization string) (verifiedIdentity, int, error) {
	var identity verifiedIdentity
	token := strings.TrimSpace(strings.TrimPrefix(authorization, "Bearer "))
	if !strings.HasPrefix(authorization, "Bearer ") || token == "" {
		return identity, http.StatusUnauthorized, context.Canceled
	}

	if id, ok := authCache.Get(token); ok {
		return id, http.StatusOK, nil
	}

	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, strings.TrimRight(authTarget, "/")+"/internal/auth/verify", nil)
	if err != nil {
		return identity, http.StatusBadGateway, err
	}
	req.Header.Set("Authorization", authorization)
	resp, err := upstreamClient.Do(req)
	if err != nil {
		return identity, http.StatusBadGateway, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized {
		return identity, http.StatusUnauthorized, context.Canceled
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return identity, http.StatusBadGateway, context.Canceled
	}
	if err := json.NewDecoder(resp.Body).Decode(&identity); err != nil {
		return identity, http.StatusBadGateway, err
	}
	if !identity.Authenticated || identity.UserID <= 0 {
		return identity, http.StatusUnauthorized, context.Canceled
	}

	authCache.Set(token, identity)
	return identity, http.StatusOK, nil
}

func cors(next http.Handler) http.Handler {
	allowedOrigins := map[string]bool{
		"http://localhost:5173": true, "http://127.0.0.1:5173": true,
		"http://localhost:3000": true, "http://127.0.0.1:3000": true,
		"http://web:5173": true,
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if allowedOrigins[origin] || isAllowedDevOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Request-ID, Last-Event-ID, X-Admin-Password")
		w.Header().Set("Access-Control-Max-Age", "86400")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func isAllowedDevOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return false
	}
	if u.Port() != "5173" && u.Port() != "3000" {
		return false
	}
	host := u.Hostname()
	if host == "localhost" || host == "127.0.0.1" || host == "web" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsPrivate()
}

func requestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := strings.TrimSpace(r.Header.Get("X-Request-ID"))
		if id == "" {
			id = time.Now().UTC().Format("20060102150405.000000000")
		}
		w.Header().Set("X-Request-ID", id)
		r.Header.Set("X-Request-ID", id)
		next.ServeHTTP(w, r)
	})
}

func logging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		rw := &responseWriter{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(rw, r)
		log.Printf("[gateway] %s %s -> %d (%s)", r.Method, r.URL.Path, rw.status, time.Since(start).Round(time.Millisecond))
	})
}

type responseWriter struct {
	http.ResponseWriter
	status int
}

func (rw *responseWriter) WriteHeader(code int) {
	rw.status = code
	rw.ResponseWriter.WriteHeader(code)
}

func health(service string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"service": service, "status": "ok"})
	}
}

func authProxy(target string) http.HandlerFunc {
	proxy := reverseProxy(target)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && (strings.HasSuffix(r.URL.Path, "/logout") || strings.HasSuffix(r.URL.Path, "/logout-all") || strings.HasSuffix(r.URL.Path, "/refresh")) {
			token := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
			if token != "" {
				authCache.Delete(token)
			}
		}
		proxy(w, r)
	}
}

func reverseProxy(target string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		targetURL := strings.TrimRight(target, "/") + r.URL.RequestURI()
		req, err := http.NewRequestWithContext(r.Context(), r.Method, targetURL, r.Body)
		if err != nil {
			writeGatewayError(w, r, http.StatusBadGateway, "BAD_GATEWAY", "invalid upstream request")
			return
		}
		req.Header = r.Header.Clone()
		// Replace any client-supplied forwarding chain with the resolved client IP.
		req.Header.Set("X-Forwarded-For", clientIPFromRequest(r))
		req.Header.Del("X-Real-IP")
		if r.Header.Get("X-Forwarded-Host") == "" {
			req.Header.Set("X-Forwarded-Host", r.Host)
		}
		if r.Header.Get("X-Forwarded-Proto") == "" {
			if r.TLS != nil {
				req.Header.Set("X-Forwarded-Proto", "https")
			} else {
				req.Header.Set("X-Forwarded-Proto", "http")
			}
		}
		resp, err := upstreamClient.Do(req)
		if err != nil {
			writeGatewayError(w, r, http.StatusBadGateway, "UPSTREAM_UNAVAILABLE", "upstream unavailable")
			return
		}
		defer resp.Body.Close()
		for key, values := range resp.Header {
			for _, value := range values {
				w.Header().Add(key, value)
			}
		}
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, resp.Body)
	}
}

type errorEnvelope struct {
	Code      string         `json:"code"`
	Message   string         `json:"message"`
	RequestID string         `json:"requestId"`
	Details   map[string]any `json:"details"`
}

func writeGatewayError(w http.ResponseWriter, r *http.Request, status int, code, message string) {
	writeJSON(w, status, errorEnvelope{Code: code, Message: message, RequestID: r.Header.Get("X-Request-ID"), Details: map[string]any{}})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func env(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
