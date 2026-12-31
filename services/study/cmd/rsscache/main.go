package main

import (
	"context"
	"github.com/hunguyen1324/hquizlet-platform/services/study/internal/neta"
	"log"
	"net/http"
	"sync"
	"time"
)

func main() {
	var mu sync.RWMutex
	var data []byte
	var updated time.Time
	go func() {
		for {
			delay := time.Hour
			raw, err := neta.DownloadRSS(context.Background())
			if err == nil {
				mu.Lock()
				data, updated = raw, time.Now()
				mu.Unlock()
				log.Printf("RSS ready: %d bytes", len(raw))
				delay = 6 * time.Hour
			} else {
				log.Printf("RSS unavailable: %v", err)
			}
			time.Sleep(delay)
		}
	}()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /feed/", func(w http.ResponseWriter, r *http.Request) {
		mu.RLock()
		raw, age := data, time.Since(updated)
		mu.RUnlock()
		if age > 12*time.Hour {
			http.Error(w, "RSS unavailable", 503)
			return
		}
		w.Header().Set("Content-Type", "application/rss+xml")
		w.Write(raw)
	})
	s := http.Server{Addr: "127.0.0.1:8941", Handler: mux, ReadTimeout: 5 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 30 * time.Second}
	log.Fatal(s.ListenAndServe())
}
