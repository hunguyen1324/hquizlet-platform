package http

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode"
)

var (
	htmlTagRe       = regexp.MustCompile(`<[^>]+>`)
	fullwidthBrktRe = regexp.MustCompile(`[（）「」『』【】〔〕〈〉《》\(\)\[\]]`)
	jpClusterRe     = regexp.MustCompile(`[\p{Han}\p{Hiragana}\p{Katakana}ー]+`)
	latinWordRe     = regexp.MustCompile(`[a-zA-Z]+`)
	hyphenWordRe    = regexp.MustCompile(`[a-zA-Z]+-[a-zA-Z-]+`)
	whitespaceRe    = regexp.MustCompile(`\s+`)
	enPunctRe       = regexp.MustCompile(`["""'',.:;!?()\[\]{}]`)
	nonSpaceRe      = regexp.MustCompile(`\S+`)
)

// jpFunctionWordBlocklist mirrors quizlet-clone's FUNCTION_WORD_BLOCKLIST.
var jpFunctionWordBlocklist = map[string]struct{}{
	"は": {}, "が": {}, "を": {}, "に": {}, "で": {}, "と": {}, "も": {}, "の": {}, "へ": {}, "や": {}, "か": {},
	"な": {}, "ね": {}, "よ": {}, "わ": {}, "ぞ": {}, "ぜ": {}, "さ": {}, "ら": {},
	"て": {}, "た": {}, "だ": {}, "ど": {}, "し": {}, "ば": {}, "つ": {}, "ず": {}, "ぬ": {}, "れ": {}, "せ": {},
	"です": {}, "ます": {}, "まし": {}, "ませ": {}, "ない": {}, "なく": {}, "なかっ": {}, "なかった": {}, "ません": {},
	"けど": {}, "けれど": {}, "けれども": {},
	"たら": {}, "なら": {}, "ても": {}, "でも": {}, "じゃ": {}, "って": {}, "ので": {}, "のに": {},
	"でし": {}, "でしょ": {}, "ましょ": {}, "てい": {}, "てお": {}, "ており": {}, "おり": {}, "あり": {},
	"いる": {}, "ある": {}, "する": {}, "なる": {}, "おく": {}, "みる": {}, "くる": {}, "いく": {},
	"もらう": {}, "あげる": {}, "くれる": {}, "できる": {}, "いう": {},
	"い": {}, "う": {}, "え": {}, "お": {}, "き": {}, "く": {}, "け": {}, "こ": {},
	"ぎ": {}, "ぐ": {}, "げ": {}, "ご": {}, "み": {}, "む": {}, "め": {},
	"り": {}, "る": {}, "ろ": {}, "ひ": {}, "ふ": {}, "ほ": {}, "び": {}, "ぶ": {}, "べ": {}, "ぼ": {},
	"ぴ": {}, "ぷ": {}, "ぺ": {}, "ぽ": {}, "ち": {}, "ぢ": {}, "づ": {}, "じ": {}, "ん": {},
}

var jpProperNounPatterns = []string{
	"place", "person", "proper", "given name", "family name",
	"surname", "organization", "company", "product", "unclassified",
}

var enStopWords = map[string]struct{}{
	"the": {}, "a": {}, "an": {}, "is": {}, "are": {}, "was": {}, "were": {}, "be": {}, "been": {}, "being": {}, "have": {}, "has": {}, "had": {},
	"do": {}, "does": {}, "did": {}, "will": {}, "would": {}, "could": {}, "should": {}, "may": {}, "might": {}, "shall": {}, "can": {},
	"to": {}, "of": {}, "in": {}, "on": {}, "at": {}, "by": {}, "for": {}, "with": {}, "about": {}, "as": {}, "into": {}, "through": {},
	"and": {}, "or": {}, "but": {}, "nor": {}, "so": {}, "yet": {}, "both": {}, "either": {}, "neither": {}, "not": {}, "no": {},
	"this": {}, "that": {}, "these": {}, "those": {}, "it": {}, "its": {}, "he": {}, "she": {}, "they": {}, "we": {}, "you": {}, "i": {},
	"all": {}, "each": {}, "every": {}, "any": {}, "some": {}, "such": {}, "than": {}, "then": {}, "when": {}, "where": {}, "which": {},
	"who": {}, "how": {}, "what": {}, "if": {}, "because": {}, "since": {}, "while": {}, "although": {}, "though": {},
	"from": {}, "up": {}, "out": {}, "after": {}, "before": {}, "between": {}, "under": {}, "during": {}, "without": {},
	"among": {}, "however": {}, "therefore": {}, "also": {}, "just": {}, "very": {}, "more": {}, "most": {}, "much": {}, "many": {},
	"own": {}, "same": {}, "other": {}, "another": {}, "my": {}, "our": {}, "your": {}, "his": {}, "her": {}, "their": {},
	"said": {}, "says": {}, "say": {}, "make": {}, "made": {}, "get": {}, "got": {}, "give": {}, "gave": {}, "take": {}, "took": {},
	"one": {}, "two": {}, "three": {}, "four": {}, "five": {}, "first": {}, "second": {}, "last": {}, "new": {}, "old": {},
	"use": {}, "used": {}, "using": {}, "know": {}, "known": {}, "come": {}, "came": {}, "going": {}, "want": {}, "need": {},
	"well": {}, "good": {}, "great": {}, "only": {}, "even": {}, "back": {}, "here": {}, "there": {}, "now": {}, "still": {},
	"him": {}, "them": {}, "me": {}, "us": {}, "mine": {}, "yours": {}, "ours": {}, "theirs": {},
}

func stripQuestionHTML(s string) string {
	s = htmlTagRe.ReplaceAllString(s, " ")
	s = strings.ReplaceAll(s, "&nbsp;", " ")
	s = fullwidthBrktRe.ReplaceAllString(s, " ")
	return strings.TrimSpace(s)
}

func containsJapanese(s string) bool {
	for _, r := range s {
		if unicode.In(r, unicode.Han, unicode.Hiragana, unicode.Katakana) {
			return true
		}
	}
	return false
}

func isKanjiRune(r rune) bool {
	return (r >= 0x4e00 && r <= 0x9fff) || (r >= 0x3400 && r <= 0x4dbf)
}

func isHiraganaRune(r rune) bool {
	return r >= 0x3041 && r <= 0x3096
}

func isKatakanaRune(r rune) bool {
	return (r >= 0x30a0 && r <= 0x30ff) || r == 'ー'
}

func isPureKanji(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if !isKanjiRune(r) {
			return false
		}
	}
	return true
}

func isPureHiragana(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if !isHiraganaRune(r) {
			return false
		}
	}
	return true
}

func isPureKatakana(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if !isKatakanaRune(r) {
			return false
		}
	}
	return true
}

func likelySingleJPWord(s string) bool {
	runes := []rune(s)
	if len(runes) > 4 || len(runes) == 0 {
		return false
	}
	if isPureKanji(s) {
		return true
	}
	if isPureKatakana(s) {
		return true
	}
	if isPureHiragana(s) && len(runes) <= 3 {
		return true
	}
	return false
}

// segmentJapaneseCluster splits a Japanese cluster into vocabulary-sized segments
// using script-transition boundaries (Kanji / Katakana / Hiragana) and common particles.
func segmentJapaneseCluster(cluster string) []string {
	runes := []rune(cluster)
	if len(runes) == 0 {
		return nil
	}

	type scriptKind int
	const (
		scriptOther scriptKind = iota
		scriptKanji
		scriptKatakana
		scriptHiragana
	)
	kindOf := func(r rune) scriptKind {
		switch {
		case isKanjiRune(r):
			return scriptKanji
		case isKatakanaRune(r):
			return scriptKatakana
		case isHiraganaRune(r):
			return scriptHiragana
		default:
			return scriptOther
		}
	}

	// 1. Group contiguous runes by script.
	type span struct {
		kind scriptKind
		text string
	}
	var spans []span
	start := 0
	curKind := kindOf(runes[0])
	for i := 1; i < len(runes); i++ {
		k := kindOf(runes[i])
		if k != curKind {
			spans = append(spans, span{kind: curKind, text: string(runes[start:i])})
			start = i
			curKind = k
		}
	}
	spans = append(spans, span{kind: curKind, text: string(runes[start:])})

	// 2. Emit candidate segments:
	// - Pure kanji spans and katakana spans are emitted directly.
	// - Kanji + short okurigana hiragana (1-2 runes before particles/conjunctions) is also emitted
	//   so words like 痛い, 食べる, 書く match flashcards alongside bare kanji stems.
	// - Longer hiragana spans are split on common single-char particles.
	var out []string
	splitHiraganaParticles := func(h string) []string {
		hr := []rune(h)
		var parts []string
		buf := make([]rune, 0, len(hr))
		for _, r := range hr {
			switch r {
			case 'は', 'が', 'を', 'に', 'で', 'と', 'も', 'の', 'へ', 'や', 'か', 'ね', 'よ':
				if len(buf) > 0 {
					parts = append(parts, string(buf))
					buf = buf[:0]
				}
			default:
				buf = append(buf, r)
			}
		}
		if len(buf) > 0 {
			parts = append(parts, string(buf))
		}
		return parts
	}

	for i, sp := range spans {
		switch sp.kind {
		case scriptKatakana:
			out = append(out, sp.text)
		case scriptKanji:
			out = append(out, sp.text)
			// Combine kanji + leading okurigana (e.g. 新しい, 困った -> 困っ, 食べる)
			if i+1 < len(spans) && spans[i+1].kind == scriptHiragana {
				hParts := splitHiraganaParticles(spans[i+1].text)
				if len(hParts) > 0 {
					firstH := []rune(hParts[0])
					if len(firstH) >= 1 && len(firstH) <= 3 {
						combined := sp.text + string(firstH)
						if len([]rune(combined)) <= 7 {
							out = append(out, combined)
						}
					}
				}
			}
		case scriptHiragana:
			for _, part := range splitHiraganaParticles(sp.text) {
				if len([]rune(part)) >= 2 {
					out = append(out, part)
				}
			}
		}
	}
	return out
}

// extractVocabPhrases extracts Japanese or English vocabulary phrases from question + answer.
func extractVocabPhrases(questionText, correctAnswer, language string) ([]string, bool, bool) {
	plainQ := stripQuestionHTML(questionText)
	plainA := stripQuestionHTML(correctAnswer)
	parts := make([]string, 0, 2)
	if plainQ != "" {
		parts = append(parts, plainQ)
	}
	if plainA != "" {
		parts = append(parts, plainA)
	}
	plainText := strings.Join(parts, "\n")
	if plainText == "" {
		return nil, false, false
	}

	langLower := strings.ToLower(strings.TrimSpace(language))
	hasJP := containsJapanese(plainText)
	isJapanese := hasJP || strings.HasPrefix(langLower, "ja")
	isEnglish := !isJapanese && (langLower == "" || strings.HasPrefix(langLower, "en"))

	if isJapanese {
		clusters := jpClusterRe.FindAllString(plainText, -1)
		seen := make(map[string]struct{})
		candidates := make([]string, 0, 20)
		addCandidate := func(w string) {
			w = strings.TrimSpace(w)
			if w == "" {
				return
			}
			if _, blocked := jpFunctionWordBlocklist[w]; blocked {
				return
			}
			if _, ok := seen[w]; ok {
				return
			}
			seen[w] = struct{}{}
			candidates = append(candidates, w)
		}

		for _, cluster := range clusters {
			if likelySingleJPWord(cluster) {
				if len([]rune(cluster)) >= 1 && (len([]rune(cluster)) >= 2 || isPureKanji(cluster)) {
					addCandidate(cluster)
				}
				continue
			}
			for _, raw := range segmentJapaneseCluster(cluster) {
				t := strings.TrimSpace(raw)
				runes := []rune(t)
				if len(runes) < 1 || len(runes) > 7 {
					continue
				}
				if len(runes) == 1 && !isKanjiRune(runes[0]) {
					continue
				}
				if isPureHiragana(t) && len(runes) <= 3 {
					continue
				}
				if isPureHiragana(t) && strings.ContainsRune("っんーぁぃぅぇぉ", runes[0]) {
					continue
				}
				if runes[len(runes)-1] == 'っ' {
					t = string(runes[:len(runes)-1])
					runes = []rune(t)
					if len(runes) == 0 {
						continue
					}
					if len(runes) == 1 && !isKanjiRune(runes[0]) {
						continue
					}
				}
				addCandidate(t)
			}
		}
		if len(candidates) > 20 {
			candidates = candidates[:20]
		}
		return candidates, true, false
	}

	if isEnglish {
		normalizeSeg := func(seg string) string {
			seg = enPunctRe.ReplaceAllString(seg, " ")
			seg = whitespaceRe.ReplaceAllString(seg, " ")
			return strings.TrimSpace(seg)
		}
		rawSegs := strings.Split(plainText, "\n")
		segments := make([]string, 0, len(rawSegs))
		for _, s := range rawSegs {
			if ns := normalizeSeg(s); ns != "" {
				segments = append(segments, ns)
			}
		}
		normalizedText := strings.Join(segments, " ")
		candidateSet := make(map[string]struct{})

		// 1. Hyphenated phrases
		for _, h := range hyphenWordRe.FindAllString(normalizedText, -1) {
			lower := strings.ToLower(h)
			hParts := strings.Split(lower, "-")
			allStop := true
			for _, p := range hParts {
				if _, isStop := enStopWords[p]; !isStop && len(p) > 2 {
					allStop = false
					break
				}
			}
			if !allStop && len(lower) >= 5 {
				candidateSet[lower] = struct{}{}
			}
		}

		// 2. Single meaningful words
		textForWords := strings.ReplaceAll(normalizedText, "-", " ")
		rawTokens := nonSpaceRe.FindAllString(textForWords, -1)
		tokens := latinWordRe.FindAllString(textForWords, -1)
		isLikelyProperNoun := func(idx int) bool {
			if idx <= 0 || idx >= len(rawTokens) {
				return false
			}
			orig := rawTokens[idx]
			if len(orig) == 0 {
				return false
			}
			isFirstUpper := orig[0] >= 'A' && orig[0] <= 'Z'
			allUpper := orig == strings.ToUpper(orig) && len(orig) >= 2
			return isFirstUpper && !allUpper
		}
		for idx, tok := range tokens {
			w := strings.ToLower(tok)
			if _, isStop := enStopWords[w]; len(w) >= 4 && !isStop && !isLikelyProperNoun(idx) {
				candidateSet[w] = struct{}{}
			}
		}

		// 3. Bigrams containing an answer token (per segment to avoid cross-boundary)
		answerLower := strings.ToLower(strings.ReplaceAll(plainA, "-", " "))
		answerTokens := make(map[string]struct{})
		for _, w := range latinWordRe.FindAllString(answerLower, -1) {
			if len(w) >= 3 {
				answerTokens[w] = struct{}{}
			}
		}
		for _, seg := range segments {
			segTokens := latinWordRe.FindAllString(strings.ReplaceAll(seg, "-", " "), -1)
			for i := 0; i < len(segTokens)-1; i++ {
				w1 := strings.ToLower(segTokens[i])
				w2 := strings.ToLower(segTokens[i+1])
				_, s1 := enStopWords[w1]
				_, s2 := enStopWords[w2]
				_, a1 := answerTokens[w1]
				_, a2 := answerTokens[w2]
				if !s1 && !s2 && len(w1) >= 3 && len(w2) >= 3 && (a1 || a2) {
					candidateSet[w1+" "+w2] = struct{}{}
				}
			}
		}

		// 4. Score and sort
		type scoredPhrase struct {
			term  string
			score int
		}
		scored := make([]scoredPhrase, 0, len(candidateSet))
		for c := range candidateSet {
			words := strings.Split(strings.ReplaceAll(c, "-", " "), " ")
			hasAns := false
			for _, w := range words {
				if _, ok := answerTokens[w]; ok {
					hasAns = true
					break
				}
			}
			score := len(c)
			if hasAns {
				score += 100
			}
			if strings.Contains(c, " ") || strings.Contains(c, "-") {
				score += 10
			}
			scored = append(scored, scoredPhrase{term: c, score: score})
		}
		sort.Slice(scored, func(i, j int) bool {
			if scored[i].score != scored[j].score {
				return scored[i].score > scored[j].score
			}
			return scored[i].term < scored[j].term
		})
		out := make([]string, 0, min(12, len(scored)))
		for i := 0; i < len(scored) && i < 12; i++ {
			out = append(out, scored[i].term)
		}
		return out, false, true
	}

	// Fallback: both CJK and Latin >= 3 chars
	seen := make(map[string]struct{})
	var out []string
	for _, w := range jpClusterRe.FindAllString(plainText, -1) {
		if _, ok := seen[w]; !ok {
			seen[w] = struct{}{}
			out = append(out, w)
		}
	}
	for _, w := range latinWordRe.FindAllString(plainText, -1) {
		lw := strings.ToLower(w)
		if len(lw) >= 3 {
			if _, ok := seen[lw]; !ok {
				seen[lw] = struct{}{}
				out = append(out, lw)
			}
		}
	}
	return out, false, false
}

// matchesTermBoundary checks if phrase matches flashcard term at exact or delimiter boundary.
func matchesTermBoundary(term, phrase string) bool {
	t := strings.TrimSpace(term)
	p := strings.TrimSpace(phrase)
	if t == "" || p == "" {
		return false
	}
	if strings.EqualFold(t, p) {
		return true
	}
	isMultiWord := strings.Contains(p, " ") || strings.Contains(p, "-")
	if isMultiWord {
		return strings.Contains(strings.ToLower(t), strings.ToLower(p))
	}
	// Single kanji matches conjugated prefix forms (困 -> 困る, 汗 -> 汗をかく)
	pRunes := []rune(p)
	if len(pRunes) == 1 && isKanjiRune(pRunes[0]) && strings.HasPrefix(t, p) {
		return true
	}
	escaped := regexp.QuoteMeta(p)
	re := regexp.MustCompile(`(?i)(^|[\s/\(（【〔《〈])` + escaped + `($|[\s/\)）】〕》〉,、。])`)
	return re.MatchString(t)
}

// filterJapaneseProperNouns queries Jisho concurrently (best-effort) to filter out proper nouns.
func filterJapaneseProperNouns(ctx context.Context, candidates []string) []string {
	if len(candidates) == 0 {
		return nil
	}
	client := &http.Client{Timeout: 2500 * time.Millisecond}
	proper := make(map[string]bool)
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, 5)

	for _, w := range candidates {
		wg.Add(1)
		go func(word string) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			req, err := http.NewRequestWithContext(ctx, http.MethodGet,
				"https://jisho.org/api/v1/search/words?keyword="+url.QueryEscape(word), nil)
			if err != nil {
				return
			}
			resp, err := client.Do(req)
			if err != nil {
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return
			}
			var payload struct {
				Data []struct {
					Japanese []struct {
						Word    string `json:"word"`
						Reading string `json:"reading"`
					} `json:"japanese"`
					Senses []struct {
						PartsOfSpeech []string `json:"parts_of_speech"`
					} `json:"senses"`
				} `json:"data"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil || len(payload.Data) == 0 {
				return
			}
			matched := payload.Data[0]
			for _, entry := range payload.Data {
				for _, j := range entry.Japanese {
					if j.Word == word || j.Reading == word {
						matched = entry
						break
					}
				}
			}
			for _, sense := range matched.Senses {
				for _, pos := range sense.PartsOfSpeech {
					low := strings.ToLower(pos)
					for _, bad := range jpProperNounPatterns {
						if strings.Contains(low, bad) {
							mu.Lock()
							proper[word] = true
							mu.Unlock()
							return
						}
					}
				}
			}
		}(w)
	}
	wg.Wait()

	out := make([]string, 0, len(candidates))
	for _, w := range candidates {
		if !proper[w] {
			out = append(out, w)
		}
	}
	return out
}

type dictLookupResult struct {
	Definition string
	Example    string
	Hint       string
}

func lookupTempCardDefinition(ctx context.Context, phrase string, isJapanese, isEnglish bool) dictLookupResult {
	client := &http.Client{Timeout: 2500 * time.Millisecond}
	var res dictLookupResult

	if isJapanese {
		var reading, enDef, viTrans string
		var wg sync.WaitGroup
		wg.Add(2)
		go func() {
			defer wg.Done()
			req, err := http.NewRequestWithContext(ctx, http.MethodGet,
				"https://jisho.org/api/v1/search/words?keyword="+url.QueryEscape(phrase), nil)
			if err != nil {
				return
			}
			resp, err := client.Do(req)
			if err != nil {
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return
			}
			var payload struct {
				Data []struct {
					Japanese []struct {
						Word    string `json:"word"`
						Reading string `json:"reading"`
					} `json:"japanese"`
					Senses []struct {
						EnglishDefinitions []string `json:"english_definitions"`
					} `json:"senses"`
				} `json:"data"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil || len(payload.Data) == 0 {
				return
			}
			entry := payload.Data[0]
			for _, e := range payload.Data {
				for _, j := range e.Japanese {
					if j.Word == phrase || j.Reading == phrase {
						entry = e
						break
					}
				}
			}
			if len(entry.Japanese) > 0 {
				reading = entry.Japanese[0].Reading
			}
			if len(entry.Senses) > 0 && len(entry.Senses[0].EnglishDefinitions) > 0 {
				defs := entry.Senses[0].EnglishDefinitions
				if len(defs) > 2 {
					defs = defs[:2]
				}
				enDef = strings.Join(defs, "; ")
			}
		}()
		go func() {
			defer wg.Done()
			req, err := http.NewRequestWithContext(ctx, http.MethodGet,
				"https://api.mymemory.translated.net/get?q="+url.QueryEscape(phrase)+"&langpair=ja|vi", nil)
			if err != nil {
				return
			}
			resp, err := client.Do(req)
			if err != nil {
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return
			}
			var payload struct {
				ResponseData struct {
					TranslatedText string `json:"translatedText"`
				} `json:"responseData"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&payload); err == nil {
				tv := strings.TrimSpace(payload.ResponseData.TranslatedText)
				if tv != "" && !strings.EqualFold(tv, phrase) {
					viTrans = tv
				}
			}
		}()
		wg.Wait()

		meaning := viTrans
		if meaning == "" {
			meaning = enDef
		}
		if reading != "" && reading != phrase && meaning != "" {
			res.Definition = fmt.Sprintf("（%s）%s", reading, meaning)
		} else if meaning != "" {
			res.Definition = meaning
		} else if reading != "" && reading != phrase {
			res.Definition = reading
		}
		if viTrans != "" && enDef != "" {
			res.Hint = enDef
		}
		return res
	}

	if isEnglish {
		isMultiWord := strings.Contains(phrase, " ") || strings.Contains(phrase, "-")
		var enDef, example, viClean string
		var wg sync.WaitGroup
		wg.Add(2)
		go func() {
			defer wg.Done()
			if isMultiWord {
				return
			}
			req, err := http.NewRequestWithContext(ctx, http.MethodGet,
				"https://api.dictionaryapi.dev/api/v2/entries/en/"+url.PathEscape(phrase), nil)
			if err != nil {
				return
			}
			resp, err := client.Do(req)
			if err != nil {
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return
			}
			var entries []struct {
				Meanings []struct {
					PartOfSpeech string `json:"partOfSpeech"`
					Definitions  []struct {
						Definition string `json:"definition"`
						Example    string `json:"example"`
					} `json:"definitions"`
				} `json:"meanings"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&entries); err != nil || len(entries) == 0 || len(entries[0].Meanings) == 0 {
				return
			}
			m := entries[0].Meanings[0]
			if len(m.Definitions) > 0 {
				def := strings.TrimSpace(m.Definitions[0].Definition)
				if def != "" {
					if m.PartOfSpeech != "" {
						enDef = fmt.Sprintf("(%s) %s", m.PartOfSpeech[:1], def)
					} else {
						enDef = def
					}
				}
				example = strings.TrimSpace(m.Definitions[0].Example)
			}
		}()
		go func() {
			defer wg.Done()
			req, err := http.NewRequestWithContext(ctx, http.MethodGet,
				"https://api.mymemory.translated.net/get?q="+url.QueryEscape(phrase)+"&langpair=en|vi", nil)
			if err != nil {
				return
			}
			resp, err := client.Do(req)
			if err != nil {
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return
			}
			var payload struct {
				ResponseData struct {
					TranslatedText string `json:"translatedText"`
				} `json:"responseData"`
			}
			if err := json.NewDecoder(resp.Body).Decode(&payload); err == nil {
				tv := strings.TrimSpace(payload.ResponseData.TranslatedText)
				if tv != "" && !strings.EqualFold(tv, phrase) {
					viClean = tv
				}
			}
		}()
		wg.Wait()

		if viClean != "" {
			res.Definition = viClean
			if enDef != "" {
				res.Hint = enDef
			}
		} else {
			res.Definition = enDef
		}
		res.Example = example
	}
	return res
}

var (
	grammarParenRe    = regexp.MustCompile(`[\(（\[【][^\)）\]】]*[\)）\]】]`)
	grammarSlotPrefix = regexp.MustCompile(`(?i)\b(n|v|a|adj|adv|noun|verb|clause|s)\b\s*[\+＋]?\s*`)
	grammarTildeRe    = regexp.MustCompile(`[～~〜…・\.]+`)
)

// extractGrammarPatterns extracts clean matchable patterns from a grammar point title
// e.g. "N + ～ので / ～から (vì)" -> ["ので", "から"].
func extractGrammarPatterns(title string) []string {
	cleaned := grammarParenRe.ReplaceAllString(title, " ")
	rawVariants := strings.FieldsFunc(cleaned, func(r rune) bool {
		return r == '/' || r == '／' || r == ',' || r == '、' || r == ';'
	})
	seen := make(map[string]struct{})
	var patterns []string
	for _, v := range rawVariants {
		v = grammarSlotPrefix.ReplaceAllString(v, " ")
		v = grammarTildeRe.ReplaceAllString(v, " ")
		v = strings.ReplaceAll(v, "+", " ")
		v = strings.ReplaceAll(v, "＋", " ")
		v = whitespaceRe.ReplaceAllString(strings.TrimSpace(v), " ")
		if v == "" {
			continue
		}
		// Keep full cleaned variant if meaningful, and also any Japanese chunk >= 2 runes.
		if containsJapanese(v) {
			for _, chunk := range jpClusterRe.FindAllString(v, -1) {
				if len([]rune(chunk)) >= 2 {
					if _, ok := seen[chunk]; !ok {
						seen[chunk] = struct{}{}
						patterns = append(patterns, chunk)
					}
				}
			}
		} else if len([]rune(v)) >= 3 {
			low := strings.ToLower(v)
			if _, ok := seen[low]; !ok {
				seen[low] = struct{}{}
				patterns = append(patterns, low)
			}
		}
	}
	return patterns
}

func matchesGrammarPoint(title string, sources []string) bool {
	patterns := extractGrammarPatterns(title)
	if len(patterns) == 0 {
		return false
	}
	for _, p := range patterns {
		if containsJapanese(p) {
			for _, src := range sources {
				if strings.Contains(src, p) {
					return true
				}
			}
		} else {
			re := regexp.MustCompile(`(?i)(^|[^\p{L}\p{N}])` + regexp.QuoteMeta(p) + `($|[^\p{L}\p{N}])`)
			for _, src := range sources {
				if re.MatchString(src) {
					return true
				}
			}
		}
	}
	return false
}
