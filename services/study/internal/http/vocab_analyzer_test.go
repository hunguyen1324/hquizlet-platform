package http

import (
	"slices"
	"testing"
)

func TestExtractVocabPhrasesJapanese(t *testing.T) {
	phrases, isJP, isEN := extractVocabPhrases("スポーツで（汗）をかいたので、シャワーをあびた。", "あせ", "ja-JP")
	if !isJP || isEN {
		t.Fatalf("expected Japanese detection, got isJP=%v isEN=%v", isJP, isEN)
	}
	for _, want := range []string{"スポーツ", "汗", "シャワー", "あせ"} {
		if !slices.Contains(phrases, want) {
			t.Errorf("expected phrase %q in %v", want, phrases)
		}
	}
	for _, blocked := range []string{"で", "を", "ので", "た"} {
		if slices.Contains(phrases, blocked) {
			t.Errorf("did not expect function word %q in %v", blocked, phrases)
		}
	}
}

func TestExtractVocabPhrasesAutoDetectsJapaneseWithDefaultEnLang(t *testing.T) {
	phrases, isJP, _ := extractVocabPhrases("新しい道路がもうすぐ完成する。", "かんせい", "en-US")
	if !isJP {
		t.Fatalf("expected Japanese auto-detection even when termLanguage is en-US")
	}
	if !slices.Contains(phrases, "完成") || !slices.Contains(phrases, "道路") {
		t.Errorf("expected kanji vocabulary words in %v", phrases)
	}
}

func TestExtractVocabPhrasesEnglish(t *testing.T) {
	phrases, isJP, isEN := extractVocabPhrases(
		"Please review the over-the-counter product line ______ before launch.",
		"carefully",
		"en-US",
	)
	if isJP || !isEN {
		t.Fatalf("expected English detection, got isJP=%v isEN=%v", isJP, isEN)
	}
	if !slices.Contains(phrases, "over-the-counter") {
		t.Errorf("expected hyphenated phrase in %v", phrases)
	}
	if !slices.Contains(phrases, "carefully") {
		t.Errorf("expected answer word 'carefully' in %v", phrases)
	}
	if slices.Contains(phrases, "line carefully") {
		t.Errorf("should not form cross-boundary bigram between question and answer: %v", phrases)
	}
}

func TestMatchesTermBoundary(t *testing.T) {
	cases := []struct {
		term   string
		phrase string
		want   bool
	}{
		{"汗", "汗", true},
		{"汗をかく", "汗", true},
		{"line", "line", true},
		{"deadline", "line", false},
		{"product line", "line", true},
		{"carefully / cautiously", "carefully", true},
		{"countertop", "counter", false},
	}
	for _, tc := range cases {
		got := matchesTermBoundary(tc.term, tc.phrase)
		if got != tc.want {
			t.Errorf("matchesTermBoundary(%q, %q) = %v, want %v", tc.term, tc.phrase, got, tc.want)
		}
	}
}

func TestMatchesGrammarPoint(t *testing.T) {
	sources := []string{
		stripQuestionHTML("スポーツで（汗）をかいたので、シャワーをあびた。"),
		"あせ",
		"Dùng ～ので để diễn tả nguyên nhân khách quan.",
	}
	if !matchesGrammarPoint("N + ～ので / ～から", sources) {
		t.Errorf("expected ～ので grammar point to match")
	}
	if matchesGrammarPoint("～にもかかわらず", sources) {
		t.Errorf("did not expect unrelated grammar point to match")
	}
	enSources := []string{"Although it rained heavily, the match continued."}
	if !matchesGrammarPoint("Although / Even though", enSources) {
		t.Errorf("expected English grammar point 'Although' to match")
	}
}
