package readingquiz

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"regexp"
	"strings"
)

var ErrVault = errors.New("Máy chủ chưa thể mở kho khóa NVIDIA.")
var ErrKey = errors.New("Khóa NVIDIA không hợp lệ hoặc không có quyền dùng model.")
var validKey = regexp.MustCompile("^nvapi-[A-Za-z0-9_-]{20,256}$")

func vault() (cipher.AEAD, error) {
	b, e := base64.StdEncoding.DecodeString(os.Getenv("READING_KEY_SECRET"))
	if e != nil || len(b) != 32 {
		return nil, ErrVault
	}
	block, e := aes.NewCipher(b)
	if e != nil {
		return nil, ErrVault
	}
	return cipher.NewGCMWithRandomNonce(block)
}
func aad(uid int64) []byte { return []byte(fmt.Sprintf("nvidia:%d", uid)) }
func (s Service) SetKey(ctx context.Context, uid int64, key string) error {
	parts := strings.Fields(key)
	if len(parts) == 2 && strings.EqualFold(parts[0], "Bearer") {
		parts = parts[1:]
	}
	if uid <= 0 || len(parts) != 1 || !validKey.MatchString(parts[0]) {
		return ErrKey
	}
	v, e := vault()
	if e != nil {
		return e
	}
	_, e = s.DB.ExecContext(ctx, `INSERT INTO reading_keys(user_id,secret) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret`, uid, v.Seal(nil, nil, []byte(parts[0]), aad(uid)))
	return e
}
func (s Service) RemoveKey(ctx context.Context, uid int64) error {
	_, e := s.DB.ExecContext(ctx, `WITH removed AS (DELETE FROM reading_keys WHERE user_id=$1) DELETE FROM reading_daily WHERE user_id=$1`, uid)
	return e
}
func (s Service) key(ctx context.Context, uid int64) (string, error) {
	var b []byte
	e := s.DB.QueryRowContext(ctx, "SELECT secret FROM reading_keys WHERE user_id=$1", uid).Scan(&b)
	if errors.Is(e, sql.ErrNoRows) {
		return "", ErrUnavailable
	}
	if e != nil {
		return "", e
	}
	v, e := vault()
	if e != nil {
		return "", e
	}
	p, e := v.Open(nil, nil, b, aad(uid))
	if e != nil {
		return "", ErrVault
	}
	return string(p), nil
}
