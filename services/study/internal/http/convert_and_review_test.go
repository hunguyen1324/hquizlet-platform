package http

import (
	"database/sql"
	"testing"
)

func TestBuildSmartDistractors(t *testing.T) {
	pool := []convertCardRow{
		{ID: 1, Term: "Apple", Definition: "Quả táo", Synonyms: "Táo đỏ, Apple fruit"},
		{ID: 2, Term: "Red Apple", Definition: "Táo đỏ"},
		{ID: 3, Term: "Banana", Definition: "Quả chuối"},
		{ID: 4, Term: "Orange", Definition: "Quả cam"},
		{ID: 5, Term: "Mango", Definition: "Quả xoài"},
		{ID: 6, Term: "Encyclopedia", Definition: "Một cuốn bách khoa toàn thư cực kỳ dày và chi tiết"},
	}

	got := buildSmartDistractors(pool[0], pool[0].Definition, pool, false, 3)
	if len(got) != 3 {
		t.Fatalf("expected 3 distractors, got %d (%v)", len(got), got)
	}
	for _, d := range got {
		if d == "Quả táo" || d == "Táo đỏ" {
			t.Fatalf("distractor should exclude correct answer and synonyms, got %q", d)
		}
		if d == pool[5].Definition {
			t.Fatalf("expected length-balanced distractors before very long option, got %v", got)
		}
	}
}

func TestBuildClozePrompt(t *testing.T) {
	prompt, used := buildClozePrompt("apple", "Quả táo", "I eat an Apple every morning.")
	if !used {
		t.Fatalf("expected cloze replacement to succeed")
	}
	want := "Điền từ còn thiếu: I eat an _____ every morning. (Gợi ý: Quả táo)"
	if prompt != want {
		t.Fatalf("got %q, want %q", prompt, want)
	}

	fallback, usedFallback := buildClozePrompt("banana", "Quả chuối", "This sentence has no fruit.")
	if usedFallback {
		t.Fatalf("expected fallback when term is absent")
	}
	if fallback != "Nhập thuật ngữ tương ứng với: Quả chuối" {
		t.Fatalf("unexpected fallback prompt: %q", fallback)
	}
}

func TestResolveQuizCorrectText(t *testing.T) {
	q := convertQuizQuestionRow{
		QuestionType:  "multiple_choice",
		CorrectAnswer: sql.NullString{String: "B", Valid: true},
		Options: []convertOptionRow{
			{Text: "Quả chuối", Position: 0, IsCorrect: false},
			{Text: "Quả táo", Position: 1, IsCorrect: true},
			{Text: "Quả cam", Position: 2, IsCorrect: false},
		},
	}
	if got := resolveQuizCorrectText(q); got != "Quả táo" {
		t.Fatalf("expected resolved option text 'Quả táo', got %q", got)
	}

	tf := convertQuizQuestionRow{
		QuestionType:  "true_false",
		CorrectAnswer: sql.NullString{String: "true", Valid: true},
	}
	if got := resolveQuizCorrectText(tf); got != "Đúng" {
		t.Fatalf("expected 'Đúng', got %q", got)
	}
}
