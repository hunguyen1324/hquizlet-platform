package neta

import (
	"strings"
	"testing"
)

const item = `<item><title>テスト</title><link>https://1minute-neta.com/abc/?utm_source=rss&amp;p=7</link>
<category>JLPT</category><guid>7</guid><pubDate>Wed, 30 Dec 2026 09:00:00 +0900</pubDate>
<content:encoded><![CDATA[<h2>Ignore</h2><div class="other wp-block-cocoon-blocks-blank-box-1">
<p>日本語<strong>です。</strong><script>bad</script></p><p>二<br>三</p><ins>ad</ins></div>
<div class="sticky"><p>Related</p></div>]]></content:encoded></item>`

func wrap(s string) string {
	return `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>` + s + `</channel></rss>`
}
func TestNetaParse(t *testing.T) {
	f, err := parse(strings.NewReader(wrap(item + item + "<item/>")))
	if err != nil || len(f.Articles) != 1 || f.Skipped != 2 {
		t.Fatal(f, err)
	}
	a := f.Articles[0]
	if a.Text != "日本語です。\n二\n三" || a.URL != "https://1minute-neta.com/abc/?p=7" || a.ID != "7" || a.PublishedAt.Hour() != 0 || a.Categories[0] != "JLPT" {
		t.Fatal(a)
	}
}
func TestNetaInvalid(t *testing.T) {
	for _, raw := range []string{"<rss>", wrap(""), wrap(strings.Replace(item, "blank-box", "unknown", 1)), wrap(strings.Replace(item, "1minute-neta.com", "other.example", 1))} {
		if _, err := parse(strings.NewReader(raw)); err == nil {
			t.Error("accepted invalid source")
		}
	}
}
