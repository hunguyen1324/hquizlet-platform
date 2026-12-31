package main

import (
	"fmt"
	"os"
	"path/filepath"
)

func checkTinyASR(dir string) error {
	if !filepath.IsAbs(dir) {
		return fmt.Errorf("STT_TINYASR_DIR must be absolute")
	}
	for _, name := range []string{"hq-tinyasr", "ja.tzf", "vi.tzf", "en-es-it-pt.tzf", "silero_vad.onnx", "tinylid.bin"} {
		path := filepath.Join(dir, name)
		info, err := os.Stat(path)
		if err != nil {
			return err
		}
		if !info.Mode().IsRegular() || info.Size() == 0 || (name == "hq-tinyasr" && info.Mode()&0111 == 0) {
			return fmt.Errorf("invalid TinyASR file: %s", path)
		}
	}
	return nil
}
func (a *app) recognizerArgs(dir, input, lang string) []string {
	args := []string{"-n", "-E", "75", "/opt/whisper/transcribe.lock"}
	if a.tinyASR != "" {
		return append(args, filepath.Join(a.tinyASR, "hq-tinyasr"), a.tinyASR, lang, input, filepath.Join(dir, "result.srt"))
	}
	return append(args, "/opt/whisper/whisper.cpp/build/bin/whisper-cli", "-m", "/opt/whisper/models/ggml-base-q5_1.bin", "-f", input, "-l", lang, "-t", "1", "-otxt", "-osrt", "-of", filepath.Join(dir, "result"))
}
