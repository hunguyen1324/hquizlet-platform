package http

import (
	"testing"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/youtubecaptions"
)

func TestExtractVideoCueMatches(t *testing.T) {
	cues := []youtubecaptions.Cue{
		{Start: 1.0, End: 4.5, Text: "こんにちは、今日はたいへんですね"},
		{Start: 5.0, End: 8.2, Text: "天気はとてもいいです"},
		{Start: 10.0, End: 13.5, Text: "それは本当にたいへんだった"},
		{Start: 14.0, End: 17.0, Text: "Hello, Taihen practice"},
	}

	ja := extractVideoCueMatches(cues, "たいへん", 3)
	if len(ja) != 2 || ja[0].Start != 1.0 || ja[1].Start != 10.0 {
		t.Fatalf("unexpected Japanese cue matches: %+v", ja)
	}

	en := extractVideoCueMatches(cues, "TAIHEN", 3)
	if len(en) != 1 || en[0].Start != 14.0 {
		t.Fatalf("unexpected case-insensitive cue match: %+v", en)
	}
}
