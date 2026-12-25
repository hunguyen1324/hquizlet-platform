package http

import (
	"testing"

	"github.com/hunguyen1324/hquizlet-platform/services/class/internal/manga"
)

func TestCleanMangaSearchTerm(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"退学 (nghỉ học, bỏ học)", "退学"},
		{"たいがく（退学）[N3]", "たいがく"},
		{"異常 / いじょう", "異常"},
		{"  間取り  ", "間取り"},
		{"", ""},
	}
	for _, tc := range cases {
		if got := cleanMangaSearchTerm(tc.in); got != tc.want {
			t.Fatalf("cleanMangaSearchTerm(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestJoinMangaBlockLinesAndExtractMatches(t *testing.T) {
	blocks := []manga.Block{
		{
			Box:   [4]float64{10, 20, 100, 200},
			Lines: []string{"これはある家の", "間取りである"},
		},
		{
			Box:   [4]float64{120, 30, 210, 220},
			Lines: []string{"あなたは、この家の異", "常さがわかるだろうか"},
		},
		{
			Box:   [4]float64{250, 40, 340, 180},
			Lines: []string{"Hello", "World"},
		},
	}

	// Cross-line Japanese match ("異常" split between "異" and "常")
	matches := extractMangaBlockMatches(blocks, "異常")
	if len(matches) != 1 || matches[0].BlockIndex != 1 {
		t.Fatalf("expected 1 match at block 1, got %+v", matches)
	}
	if matches[0].Sentence != "あなたは、この家の異常さがわかるだろうか" {
		t.Fatalf("unexpected joined sentence: %q", matches[0].Sentence)
	}

	// Case-insensitive English match with spaces preserved between Latin lines
	enMatches := extractMangaBlockMatches(blocks, "hello world")
	if len(enMatches) != 1 || enMatches[0].BlockIndex != 2 || enMatches[0].Sentence != "Hello World" {
		t.Fatalf("unexpected English match: %+v", enMatches)
	}
}
