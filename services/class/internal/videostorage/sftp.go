// Package videostorage stores private class videos outside the public asset store.
package videostorage

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

type File interface {
	io.ReadSeekCloser
	Stat() (os.FileInfo, error)
}

type Store interface {
	Put(context.Context, string, io.Reader) error
	Open(context.Context, string) (File, error)
	Delete(context.Context, string) error
}

type Config struct {
	Host, User, Root, HostFingerprint      string
	HostKeyAlgorithm                       string
	Port                                   int
	Password, PasswordFile, PrivateKeyFile string
	MaxConnections                         int
}

type pooledSFTP struct {
	client   *sftp.Client
	ssh      *ssh.Client
	conn     net.Conn
	lastUsed time.Time
}

func (p *pooledSFTP) close() {
	_ = p.client.Close()
	_ = p.ssh.Close()
	_ = p.conn.Close()
}

const sftpIdleTTL = 90 * time.Second

type SFTP struct {
	images    bool
	cfg       Config
	sshConfig *ssh.ClientConfig
	slots     chan struct{}
	poolMu    sync.Mutex
	idle      []*pooledSFTP
}

// Refresh a bounded I/O deadline so a hung remote server cannot hold every
// connection slot forever; context cancellation still closes the socket sooner.
type idleConn struct{ net.Conn }

func (c *idleConn) Read(p []byte) (int, error) {
	c.Conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	return c.Conn.Read(p)
}
func (c *idleConn) Write(p []byte) (int, error) {
	c.Conn.SetWriteDeadline(time.Now().Add(60 * time.Second))
	return c.Conn.Write(p)
}

func New(cfg Config) (*SFTP, error) {
	if cfg.Host == "" || cfg.User == "" || cfg.Port < 1 || cfg.Port > 65535 || !strings.HasPrefix(cfg.Root, "/") || cfg.Root == "/" {
		return nil, errors.New("video SFTP requires host, user, valid port and an absolute non-root directory")
	}
	if !strings.HasPrefix(cfg.HostFingerprint, "SHA256:") || len(cfg.HostFingerprint) != 50 {
		return nil, errors.New("VIDEO_SFTP_HOST_FINGERPRINT must contain the trusted SHA256 SSH fingerprint")
	}
	var auth []ssh.AuthMethod
	if cfg.PasswordFile != "" {
		data, err := os.ReadFile(cfg.PasswordFile)
		if err != nil {
			return nil, fmt.Errorf("read video SFTP password file: %w", err)
		}
		cfg.Password = strings.TrimRight(string(data), "\r\n")
	}
	if cfg.Password != "" {
		auth = append(auth, ssh.Password(cfg.Password))
	}
	if cfg.PrivateKeyFile != "" {
		data, err := os.ReadFile(cfg.PrivateKeyFile)
		if err != nil {
			return nil, fmt.Errorf("read video SFTP key: %w", err)
		}
		key, err := ssh.ParsePrivateKey(data)
		if err != nil {
			return nil, errors.New("invalid video SFTP private key")
		}
		auth = append(auth, ssh.PublicKeys(key))
	}
	if len(auth) == 0 {
		return nil, errors.New("video SFTP requires a password file or private key")
	}
	if cfg.MaxConnections < 1 || cfg.MaxConnections > 32 {
		return nil, errors.New("VIDEO_SFTP_MAX_CONNECTIONS must be between 1 and 32")
	}
	sshConfig := &ssh.ClientConfig{
		User: cfg.User, Auth: auth, Timeout: 10 * time.Second,
		HostKeyCallback: func(_ string, _ net.Addr, key ssh.PublicKey) error {
			if subtle.ConstantTimeCompare([]byte(ssh.FingerprintSHA256(key)), []byte(cfg.HostFingerprint)) != 1 {
				return errors.New("video SFTP host fingerprint mismatch")
			}
			return nil
		},
	}
	if cfg.HostKeyAlgorithm != "" {
		sshConfig.HostKeyAlgorithms = []string{cfg.HostKeyAlgorithm}
	}
	return &SFTP{cfg: cfg, slots: make(chan struct{}, cfg.MaxConnections), sshConfig: sshConfig}, nil
}

var keyPattern = regexp.MustCompile(`^[a-f0-9]{32}\.(mp4|webm)$`)
var mangaImageKeyPattern = regexp.MustCompile(`^[a-f0-9]{32}\.(jpg|png|webp)$`)

// NewImages uses the same private server with a separate image-only key policy.
func NewImages(cfg Config) (*SFTP, error) {
	s, err := New(cfg)
	if err == nil {
		s.images = true
	}
	return s, err
}

func (s *SFTP) filename(key string) (string, error) {
	if (!s.images && !keyPattern.MatchString(key)) || (s.images && !mangaImageKeyPattern.MatchString(key)) {
		return "", errors.New("invalid video storage key")
	}
	return path.Join(s.cfg.Root, key), nil
}

func (s *SFTP) popIdle() *pooledSFTP {
	now := time.Now()
	s.poolMu.Lock()
	defer s.poolMu.Unlock()
	for len(s.idle) > 0 {
		n := len(s.idle) - 1
		p := s.idle[n]
		s.idle[n] = nil
		s.idle = s.idle[:n]
		if now.Sub(p.lastUsed) > sftpIdleTTL {
			p.close()
			continue
		}
		return p
	}
	return nil
}

func (s *SFTP) putIdle(p *pooledSFTP) {
	p.lastUsed = time.Now()
	s.poolMu.Lock()
	if len(s.idle) >= s.cfg.MaxConnections {
		s.poolMu.Unlock()
		p.close()
		return
	}
	s.idle = append(s.idle, p)
	s.poolMu.Unlock()
}

// Close closes all idle pooled SSH/SFTP connections.
func (s *SFTP) Close() error {
	s.poolMu.Lock()
	idle := s.idle
	s.idle = nil
	s.poolMu.Unlock()
	for _, p := range idle {
		p.close()
	}
	return nil
}

func (s *SFTP) dial(ctx context.Context) (*pooledSFTP, error) {
	addr := net.JoinHostPort(s.cfg.Host, strconv.Itoa(s.cfg.Port))
	conn, err := (&net.Dialer{Timeout: 10 * time.Second, KeepAlive: 30 * time.Second}).DialContext(ctx, "tcp", addr)
	if err != nil {
		return nil, err
	}
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	handshakeTimer := time.AfterFunc(10*time.Second, func() { conn.Close() })
	cc, chans, reqs, err := ssh.NewClientConn(&idleConn{conn}, addr, s.sshConfig)
	handshakeTimer.Stop()
	if err != nil {
		stop()
		conn.Close()
		return nil, err
	}
	sshClient := ssh.NewClient(cc, chans, reqs)
	opts := []sftp.ClientOption{}
	if s.images {
		// Sequential full-file reads (manga pages) benefit from concurrent pipelining;
		// video streams rely on Seek/ReadAt (HTTP Range & ZIP HLS central directory).
		opts = append(opts, sftp.UseConcurrentReads(true), sftp.MaxConcurrentRequestsPerFile(64))
	}
	client, err := sftp.NewClient(sshClient, opts...)
	stop()
	if err != nil {
		sshClient.Close()
		conn.Close()
		return nil, err
	}
	if ctx.Err() != nil {
		_ = client.Close()
		_ = sshClient.Close()
		_ = conn.Close()
		return nil, ctx.Err()
	}
	return &pooledSFTP{client: client, ssh: sshClient, conn: conn, lastUsed: time.Now()}, nil
}

// acquire borrows a bounded pooled SSH/SFTP connection. Cancellation closes the
// underlying socket immediately; healthy connections are returned to the pool
// to avoid paying a full TCP+SSH handshake per manga page or video segment.
func (s *SFTP) acquire(ctx context.Context, fresh bool) (*sftp.Client, bool, func(healthy bool), error) {
	select {
	case s.slots <- struct{}{}:
	case <-ctx.Done():
		return nil, false, nil, ctx.Err()
	}
	releaseSlot := func() { <-s.slots }

	var p *pooledSFTP
	reused := false
	if !fresh {
		p = s.popIdle()
		reused = p != nil
	}
	if p == nil {
		var err error
		p, err = s.dial(ctx)
		if err != nil {
			releaseSlot()
			return nil, false, nil, err
		}
	}

	var cancelled sync.Once
	wasCancelled := false
	stop := context.AfterFunc(ctx, func() {
		cancelled.Do(func() {
			wasCancelled = true
			p.conn.Close()
		})
	})

	var once sync.Once
	done := func(healthy bool) {
		once.Do(func() {
			stopped := stop()
			if healthy && stopped && !wasCancelled && ctx.Err() == nil {
				// Clear deadlines before parking in the idle pool.
				_ = p.conn.SetDeadline(time.Time{})
				s.putIdle(p)
			} else {
				p.close()
			}
			releaseSlot()
		})
	}
	return p.client, reused, done, nil
}

// Each operation owns a bounded SSH connection. Cancellation closes the socket,
// including blocked SFTP reads/writes; streams are never loaded into RAM in full.
func (s *SFTP) connect(ctx context.Context) (*sftp.Client, func(), error) {
	client, _, done, err := s.acquire(ctx, false)
	if err != nil {
		return nil, nil, err
	}
	return client, func() { done(true) }, nil
}

func (s *SFTP) Put(ctx context.Context, key string, src io.Reader) error {
	name, err := s.filename(key)
	if err != nil {
		return err
	}
	c, _, done, err := s.acquire(ctx, false)
	if err != nil {
		return err
	}
	healthy := false
	defer func() { done(healthy) }()
	// Keep incomplete uploads separate from playable files.
	f, err := c.OpenFile(name+".part", os.O_WRONLY|os.O_CREATE|os.O_EXCL)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(f, src)
	closeErr := f.Close()
	if copyErr != nil || closeErr != nil {
		c.Remove(name + ".part")
		return errors.Join(copyErr, closeErr)
	}
	if err := c.PosixRename(name+".part", name); err != nil {
		c.Remove(name + ".part")
		return err
	}
	healthy = true
	return nil
}

type remoteFile struct {
	*sftp.File
	done   func(healthy bool)
	broken bool
}

func (f *remoteFile) Read(p []byte) (int, error) {
	n, err := f.File.Read(p)
	if err != nil && !errors.Is(err, io.EOF) {
		f.broken = true
	}
	return n, err
}

func (f *remoteFile) Seek(offset int64, whence int) (int64, error) {
	pos, err := f.File.Seek(offset, whence)
	if err != nil {
		f.broken = true
	}
	return pos, err
}

func (f *remoteFile) Close() error {
	err := f.File.Close()
	f.done(!f.broken && err == nil)
	return err
}

func (s *SFTP) Open(ctx context.Context, key string) (File, error) {
	name, err := s.filename(key)
	if err != nil {
		return nil, err
	}
	c, reused, done, err := s.acquire(ctx, false)
	if err != nil {
		return nil, err
	}
	f, err := c.Open(name)
	if err != nil {
		done(os.IsNotExist(err))
		if reused && !os.IsNotExist(err) && ctx.Err() == nil {
			// Stale pooled connection: retry once on a fresh SSH/SFTP session.
			c, _, done, err = s.acquire(ctx, true)
			if err != nil {
				return nil, err
			}
			f, err = c.Open(name)
			if err != nil {
				done(os.IsNotExist(err))
				return nil, err
			}
			return &remoteFile{File: f, done: done}, nil
		}
		return nil, err
	}
	return &remoteFile{File: f, done: done}, nil
}

func (s *SFTP) Delete(ctx context.Context, key string) error {
	name, err := s.filename(key)
	if err != nil {
		return err
	}
	c, reused, done, err := s.acquire(ctx, false)
	if err != nil {
		return err
	}
	err = c.Remove(name)
	if err != nil && reused && !os.IsNotExist(err) && ctx.Err() == nil {
		done(false)
		c, _, done, err = s.acquire(ctx, true)
		if err != nil {
			return err
		}
		err = c.Remove(name)
	}
	if os.IsNotExist(err) {
		done(true)
		return nil
	}
	done(err == nil)
	return err
}
