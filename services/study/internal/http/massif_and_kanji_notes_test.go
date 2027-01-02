package http

import "testing"

func TestParseMassifHighlighted(t *testing.T) {
	plain, segs := parseMassifHighlighted("新しい<em>改造</em>を始める。", "新しい改造を始める。")
	if plain != "新しい改造を始める。" {
		t.Fatalf("unexpected plain: %q", plain)
	}
	if len(segs) != 3 {
		t.Fatalf("expected 3 segments, got %d: %+v", len(segs), segs)
	}
	if segs[0].Text != "新しい" || segs[0].Hit {
		t.Fatalf("unexpected seg[0]: %+v", segs[0])
	}
	if segs[1].Text != "改造" || !segs[1].Hit {
		t.Fatalf("unexpected seg[1]: %+v", segs[1])
	}
	if segs[2].Text != "を始める。" || segs[2].Hit {
		t.Fatalf("unexpected seg[2]: %+v", segs[2])
	}
}
