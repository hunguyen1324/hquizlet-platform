package http

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/videostorage"
)

const (
	streamingMinFreeDiskBytes = 96 * 1024 * 1024  // 96 MiB minimum free /tmp to run streaming HLS
	streamingBackpressureCap  = 64 * 1024 * 1024  // pause FFmpeg input proxy when >= 64 MiB awaits upload
	streamingHardDirLimit     = 256 * 1024 * 1024 // safety guard on temp dir size
)

func videoUploadConcurrency() int {
	if raw := strings.TrimSpace(os.Getenv("VIDEO_UPLOAD_CONCURRENCY")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n >= 1 && n <= 8 {
			return n
		}
	}
	return 4
}

// hlsBackpressureGate throttles the loopback HTTP input proxy whenever local
// un-uploaded HLS segments reach capBytes, so fast remuxing never exhausts a
// small app server's disk or RAM.
type hlsBackpressureGate struct {
	mu       sync.Mutex
	capBytes int64
	pending  int64
	notify   chan struct{}
}

func newHLSBackpressureGate(capBytes int64) *hlsBackpressureGate {
	return &hlsBackpressureGate{
		capBytes: capBytes,
		notify:   make(chan struct{}),
	}
}

func (g *hlsBackpressureGate) SetPending(bytes int64) {
	g.mu.Lock()
	g.pending = bytes
	if g.pending < g.capBytes {
		close(g.notify)
		g.notify = make(chan struct{})
	}
	g.mu.Unlock()
}

func (g *hlsBackpressureGate) Wait(ctx context.Context) error {
	for {
		g.mu.Lock()
		if g.pending < g.capBytes {
			g.mu.Unlock()
			return nil
		}
		ch := g.notify
		g.mu.Unlock()
		select {
		case <-ch:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

type gatedReadSeeker struct {
	mu      *sync.Mutex
	src     videostorage.File
	ctx     context.Context
	gate    *hlsBackpressureGate
	pos     int64
	size    int64
	modTime time.Time
}

func (g *gatedReadSeeker) Read(p []byte) (int, error) {
	if g.gate != nil {
		if err := g.gate.Wait(g.ctx); err != nil {
			return 0, err
		}
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if _, err := g.src.Seek(g.pos, io.SeekStart); err != nil {
		return 0, err
	}
	n, err := g.src.Read(p)
	g.pos += int64(n)
	return n, err
}

func (g *gatedReadSeeker) Seek(offset int64, whence int) (int64, error) {
	var abs int64
	switch whence {
	case io.SeekStart:
		abs = offset
	case io.SeekCurrent:
		abs = g.pos + offset
	case io.SeekEnd:
		abs = g.size + offset
	default:
		return 0, errors.New("invalid whence")
	}
	if abs < 0 {
		return 0, errors.New("negative seek position")
	}
	g.pos = abs
	return abs, nil
}

// startLoopbackVideoProxy serves a remote videostorage.File over 127.0.0.1 with
// HTTP Range support so ffprobe/ffmpeg can seek directly against Google Drive
// without downloading the full source video to local disk.
func startLoopbackVideoProxy(ctx context.Context, src videostorage.File, gate *hlsBackpressureGate) (string, func(), error) {
	info, err := src.Stat()
	if err != nil {
		return "", nil, err
	}
	var rnd [16]byte
	if _, err := rand.Read(rnd[:]); err != nil {
		return "", nil, err
	}
	path := "/" + hex.EncodeToString(rnd[:])
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", nil, err
	}
	var srcMu sync.Mutex
	srv := &http.Server{
		ReadHeaderTimeout: 10 * time.Second,
		Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.URL.Path != path || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
				http.NotFound(w, r)
				return
			}
			rs := &gatedReadSeeker{
				mu:      &srcMu,
				src:     src,
				ctx:     r.Context(),
				gate:    gate,
				size:    info.Size(),
				modTime: info.ModTime(),
			}
			http.ServeContent(w, r, info.Name(), info.ModTime(), rs)
		}),
	}
	go func() { _ = srv.Serve(ln) }()
	stop := func() {
		_ = srv.Close()
		_ = ln.Close()
	}
	go func() {
		<-ctx.Done()
		stop()
	}()
	return "http://" + ln.Addr().String() + path, stop, nil
}

// putHLSStreaming converts a remote video to AES-128 encrypted HLS using near-zero
// app server disk: FFmpeg reads source bytes over a loopback Range proxy while
// completed .ts segments are uploaded incrementally to remote storage and deleted
// immediately from /tmp.
func (h *Handler) putHLSStreaming(ctx context.Context, object string, source videostorage.File, store videostorage.StreamingHLS, report func(int, string)) error {
	if len(h.hlsSecret) != 32 {
		return errors.New("HLS encryption is not configured")
	}
	select {
	case transcodeSlot <- struct{}{}:
		defer func() { <-transcodeSlot }()
	default:
		return errors.New("video converter busy")
	}
	ctx, cancel := context.WithTimeout(ctx, 60*time.Minute)
	defer cancel()

	dir, err := os.MkdirTemp("", "hquizlet-hls-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)

	if free, diskErr := videoDiskFree(dir); diskErr != nil || free < streamingMinFreeDiskBytes {
		return errors.New("insufficient temporary disk space for video processing")
	}
	if err := os.WriteFile(filepath.Join(dir, "key"), hlsKey(h.hlsSecret, object), 0600); err != nil {
		return err
	}
	if err := os.WriteFile(filepath.Join(dir, "keyinfo"), []byte("key\n"+filepath.Join(dir, "key")+"\n"), 0600); err != nil {
		return err
	}

	gate := newHLSBackpressureGate(streamingBackpressureCap)
	sourceURL, stopProxy, err := startLoopbackVideoProxy(ctx, source, gate)
	if err != nil {
		return fmt.Errorf("start streaming proxy: %w", err)
	}
	defer stopProxy()

	plan := probeHLSPlan(ctx, sourceURL)
	var duration float64
	if report != nil {
		duration = probeHLSDuration(ctx, sourceURL)
		if duration > 0 {
			report(5, "encoding")
		} else {
			report(-1, "encoding")
		}
	}

	runAttempt := func(p hlsPlan) error {
		attemptCtx, attemptCancel := context.WithCancel(ctx)
		defer attemptCancel()

		pub, err := store.BeginHLS(attemptCtx, object)
		if err != nil {
			return err
		}
		committed := false
		defer func() {
			if !committed {
				abortCtx, abortCancel := context.WithTimeout(context.Background(), 20*time.Second)
				defer abortCancel()
				_ = pub.Abort(abortCtx)
			}
		}()

		gate.SetPending(0)
		var stateMu sync.Mutex
		queued := map[string]bool{}
		var totalBytes atomic.Int64
		var errOnce sync.Once
		var uploadErr error
		setErr := func(err error) {
			errOnce.Do(func() {
				uploadErr = err
				attemptCancel()
			})
		}

		workers := videoUploadConcurrency()
		segCh := make(chan string, workers*4)
		var uploadWG sync.WaitGroup
		for i := 0; i < workers; i++ {
			uploadWG.Add(1)
			go func() {
				defer uploadWG.Done()
				for name := range segCh {
					if attemptCtx.Err() != nil {
						continue
					}
					fullPath := filepath.Join(dir, name)
					f, err := os.Open(fullPath)
					if err != nil {
						setErr(err)
						continue
					}
					info, err := f.Stat()
					if err != nil {
						f.Close()
						setErr(err)
						continue
					}
					segSize := info.Size()
					if h.videoMaxBytes > 0 && totalBytes.Add(segSize) > h.videoMaxBytes*3 {
						f.Close()
						setErr(errors.New("converted video exceeds size limit"))
						continue
					}
					err = pub.PutSegment(attemptCtx, name, f, segSize)
					f.Close()
					if err != nil {
						setErr(err)
						continue
					}
					_ = os.Remove(fullPath)
					// Recompute pending dir size to release backpressure promptly.
					if entries, rerr := os.ReadDir(dir); rerr == nil {
						var pending int64
						for _, e := range entries {
							if hlsSegmentName.MatchString(e.Name()) {
								if einfo, ierr := e.Info(); ierr == nil {
									pending += einfo.Size()
								}
							}
						}
						gate.SetPending(pending)
					}
				}
			}()
		}

		ffmpegDone := make(chan struct{})
		scannerDone := make(chan struct{})

		enqueueReady := func(finalPass bool) error {
			entries, err := os.ReadDir(dir)
			if err != nil {
				return err
			}
			var segs []string
			var pendingBytes int64
			for _, e := range entries {
				name := e.Name()
				if !hlsSegmentName.MatchString(name) {
					continue
				}
				if info, ierr := e.Info(); ierr == nil {
					pendingBytes += info.Size()
				}
				segs = append(segs, name)
			}
			gate.SetPending(pendingBytes)
			if pendingBytes > streamingHardDirLimit {
				return errors.New("streaming HLS temp dir exceeded safety limit")
			}
			sort.Strings(segs)
			// While FFmpeg is still running, leave the highest-numbered segment alone
			// because FFmpeg may still be actively writing to it.
			ready := segs
			if !finalPass && len(ready) > 0 {
				ready = ready[:len(ready)-1]
			}
			for _, name := range ready {
				stateMu.Lock()
				already := queued[name]
				if !already {
					queued[name] = true
				}
				stateMu.Unlock()
				if already {
					continue
				}
				select {
				case segCh <- name:
				case <-attemptCtx.Done():
					return attemptCtx.Err()
				}
			}
			return nil
		}

		go func() {
			defer close(scannerDone)
			ticker := time.NewTicker(150 * time.Millisecond)
			defer ticker.Stop()
			for {
				select {
				case <-ffmpegDone:
					return
				case <-attemptCtx.Done():
					return
				case <-ticker.C:
					if derr := enqueueReady(false); derr != nil {
						setErr(derr)
						return
					}
				}
			}
		}()

		var stderr boundedFFmpegLog
		args := hlsFFmpegArgsForInput(dir, sourceURL, p)
		if report != nil {
			args = append([]string{"-progress", "pipe:1", "-nostats"}, args...)
		}
		cmd := exec.CommandContext(attemptCtx, "ffmpeg", args...)
		if env := loopbackCommandEnv(sourceURL); env != nil {
			cmd.Env = env
		}
		cmd.Stderr = &stderr
		if report != nil {
			cmd.Stdout = &ffmpegProgressWriter{duration: duration, report: report, highest: 5}
		}
		ffErr := cmd.Run()
		close(ffmpegDone)
		<-scannerDone
		gate.SetPending(0)

		if ffErr == nil && uploadErr == nil {
			if report != nil {
				report(92, "storing")
			}
			if err := enqueueReady(true); err != nil {
				setErr(err)
			}
		}
		close(segCh)
		uploadWG.Wait()

		if uploadErr != nil {
			return uploadErr
		}
		if ffErr != nil {
			if ctx.Err() != nil {
				return fmt.Errorf("video conversion cancelled: %w", ctx.Err())
			}
			return fmt.Errorf("FFmpeg conversion failed: %w: %s", ffErr, strings.TrimSpace(stderr.String()))
		}
		playlist, err := os.ReadFile(filepath.Join(dir, "index.m3u8"))
		if err != nil {
			return err
		}
		if err := pub.Commit(attemptCtx, string(playlist)); err != nil {
			return err
		}
		committed = true
		return nil
	}

	started := time.Now()
	err = runAttempt(plan)
	if err != nil && plan.copyVideo && ctx.Err() == nil {
		// Clean partial local outputs and retry with full re-encoding.
		if entries, rerr := os.ReadDir(dir); rerr == nil {
			for _, e := range entries {
				if e.Name() == "index.m3u8" || hlsSegmentName.MatchString(e.Name()) {
					_ = os.Remove(filepath.Join(dir, e.Name()))
				}
			}
		}
		log.Printf("[class] streaming HLS remux failed; retrying with video encoding: %v", err)
		plan.copyVideo = false
		err = runAttempt(plan)
	}
	if err != nil {
		return err
	}
	log.Printf("[class] streaming HLS mode=%s elapsed=%s", plan.mode(), time.Since(started).Round(time.Millisecond))
	return nil
}
