package http

import (
	"testing"
	"time"
)

func TestComputeSM2Progression(t *testing.T) {
	now := time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)

	// Fresh card rated "good": rep 1 -> 1 day, rep 2 -> 6 days, rep 3 -> round(6 * 2.5) = 15 days.
	s1 := ComputeSM2(SM2State{EaseFactor: sm2DefaultEase}, "good", now)
	if s1.Repetitions != 1 || s1.IntervalDays != 1 || s1.EaseFactor != 2.5 {
		t.Fatalf("first good unexpected: %+v", s1)
	}
	s2 := ComputeSM2(s1, "good", now)
	if s2.Repetitions != 2 || s2.IntervalDays != 6 {
		t.Fatalf("second good unexpected: %+v", s2)
	}
	s3 := ComputeSM2(s2, "good", now)
	if s3.Repetitions != 3 || s3.IntervalDays != 15 {
		t.Fatalf("third good unexpected: %+v", s3)
	}

	// Graduated card rated "hard": keeps progress with gentle ×1.2 growth instead of resetting to 0.
	hard := ComputeSM2(s3, "hard", now)
	if hard.IntervalDays != 18 || hard.EaseFactor != 2.35 || hard.Repetitions != 3 {
		t.Fatalf("hard on graduated card unexpected: %+v", hard)
	}

	// Fresh card rated "hard": learning step of 10 minutes.
	hardFresh := ComputeSM2(SM2State{EaseFactor: sm2DefaultEase}, "hard", now)
	if hardFresh.IntervalDays != 0 || hardFresh.DueAt.Sub(now) != 10*time.Minute {
		t.Fatalf("hard on fresh card unexpected: %+v", hardFresh)
	}

	// "again" resets reps, increments lapses, reduces ease factor, 1-minute re-queue.
	again := ComputeSM2(hard, "again", now)
	if again.Repetitions != 0 || again.IntervalDays != 0 || again.Lapses != 1 || again.EaseFactor != 2.15 || again.DueAt.Sub(now) != time.Minute {
		t.Fatalf("again unexpected: %+v", again)
	}

	// "easy" increases ease factor (capped at 3.0) and boosts interval.
	easy := ComputeSM2(SM2State{Repetitions: 2, IntervalDays: 10, EaseFactor: 2.95}, "easy", now)
	if easy.EaseFactor != 3.0 || easy.IntervalDays != 39 {
		t.Fatalf("easy unexpected: %+v", easy)
	}

	// Ease floor stays >= 1.3 and interval capped at 365 days.
	floor := ComputeSM2(SM2State{EaseFactor: 1.35}, "again", now)
	if floor.EaseFactor != 1.3 {
		t.Fatalf("expected ease floor 1.3, got %v", floor.EaseFactor)
	}
	capped := ComputeSM2(SM2State{Repetitions: 5, IntervalDays: 300, EaseFactor: 2.5}, "easy", now)
	if capped.IntervalDays != 365 {
		t.Fatalf("expected interval cap 365, got %d", capped.IntervalDays)
	}
}
