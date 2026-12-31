package neta

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"golang.org/x/net/html"
)

const FeedURL = "https://1minute-neta.com/feed/"
const maxSize = 8 << 20

type Article struct {
	Lesson      *[4]string `json:"lesson,omitempty"`
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	URL         string     `json:"url"`
	PublishedAt time.Time  `json:"publishedAt"`
	Categories  []string   `json:"categories"`
	Text        string     `json:"text"`
}
type Feed struct {
	raw      []byte
	Articles []Article `json:"articles"`
	Skipped  int       `json:"skipped"`
}

func Fetch(ctx context.Context) (Feed, error) {
	if os.Getenv("NETA_VIDEO_CACHE") == "true" {
		c, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if feed, err := fetchURL(c, "http://100.95.74.107:8941/feed/"); err == nil {
			return feed, nil
		}
	}
	return fetchURL(ctx, FeedURL)
}
func DownloadRSS(ctx context.Context) ([]byte, error) {
	f, err := fetchURL(ctx, FeedURL)
	return f.raw, err
}
func fetchURL(ctx context.Context, source string) (Feed, error) {
	client := http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, source, nil)
	if err != nil {
		return Feed{}, err
	}
	req.Header.Set("User-Agent", "HQuizlet/1.0 RSS reader")
	resp, err := client.Do(req)
	if err != nil {
		return Feed{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		return Feed{}, fmt.Errorf("RSS returned %s", resp.Status)
	}
	return parse(resp.Body)
}

func parse(r io.Reader) (Feed, error) {
	var rss struct {
		Items []struct {
			Title      string   `xml:"title"`
			Link       string   `xml:"link"`
			GUID       string   `xml:"guid"`
			PubDate    string   `xml:"pubDate"`
			Categories []string `xml:"category"`
			Content    string   `xml:"http://purl.org/rss/1.0/modules/content/ encoded"`
		} `xml:"channel>item"`
	}
	data, err := io.ReadAll(io.LimitReader(r, maxSize+1))
	if err != nil {
		return Feed{}, err
	}
	if len(data) > maxSize {
		return Feed{}, errors.New("RSS exceeds size limit")
	}
	if err = xml.Unmarshal(data, &rss); err != nil {
		return Feed{}, err
	}
	var out Feed
	out.raw = data
	seen := map[string]bool{}
	for _, it := range rss.Items {
		out.Skipped++
		u, err := url.Parse(strings.TrimSpace(it.Link))
		if err != nil || u.Scheme != "https" || u.Host != "1minute-neta.com" || u.User != nil {
			continue
		}
		q := u.Query()
		for k := range q {
			if strings.HasPrefix(k, "utm_") {
				q.Del(k)
			}
		}
		u.RawQuery = q.Encode()
		u.Fragment = ""
		id := strings.TrimSpace(it.GUID)
		if id == "" {
			id = u.String()
		}
		date, err := http.ParseTime(strings.TrimSpace(it.PubDate))
		if err != nil {
			date, err = time.Parse(time.RFC1123Z, strings.TrimSpace(it.PubDate))
		}
		title := strings.TrimSpace(it.Title)
		if err != nil || title == "" || seen[id] || seen[u.String()] {
			continue
		}
		body := reading(it.Content)
		if body == "" {
			continue
		}
		seen[id], seen[u.String()] = true, true
		out.Articles = append(out.Articles, Article{ID: id, Title: title, URL: u.String(), PublishedAt: date.UTC(), Categories: it.Categories, Text: body})
		out.Skipped--
	}
	if len(out.Articles) == 0 {
		return Feed{}, errors.New("no readable RSS articles; check feed layout")
	}
	return out, nil
}

// Only the speech box contains the reading. Other boxes link to related posts.
func reading(raw string) string {
	doc, err := html.Parse(strings.NewReader(raw))
	if err != nil {
		return ""
	}
	for n := range doc.Descendants() {
		if n.Type != html.ElementNode || n.Data != "div" {
			continue
		}
		for _, a := range n.Attr {
			if a.Key != "class" {
				continue
			}
			for _, class := range strings.Fields(a.Val) {
				if strings.HasPrefix(class, "wp-block-cocoon-blocks-blank-box-") {
					var b strings.Builder
					writeText(&b, n)
					var lines []string
					for _, line := range strings.Split(b.String(), "\n") {
						if s := strings.TrimSpace(line); s != "" {
							lines = append(lines, s)
						}
					}
					return strings.Join(lines, "\n")
				}
			}
		}
	}
	return ""
}
func writeText(b *strings.Builder, n *html.Node) {
	if n.Type == html.TextNode {
		b.WriteString(n.Data)
		return
	}
	if n.Type != html.ElementNode {
		return
	}
	switch n.Data {
	case "script", "style", "ins", "iframe", "noscript", "figure", "rt", "rp", "template":
		return
	case "br", "p", "li", "div":
		b.WriteByte('\n')
	}
	for child := n.FirstChild; child != nil; child = child.NextSibling {
		writeText(b, child)
	}
	if n.Data == "p" || n.Data == "li" || n.Data == "div" {
		b.WriteByte('\n')
	}
}
