package service

import (
	"encoding/json"
	"html"
	"sort"
	"strings"
	"unicode"

	"github.com/woliubang256/wmind/backend/internal/domain"
)

// searchEnvelope 只反序列化导图里的用户可见文字字段。
//
// 刻意忽略样式、主题、扩展与内嵌附件（base64），避免搜索 "font"、"data"
// 或颜色值时命中无关 JSON 键名与二进制编码，也避免大附件带来多余内存分配。
type searchEnvelope struct {
	Sheets []searchSheet `json:"sheets"`
}

type searchSheet struct {
	Title          string             `json:"title"`
	RootTopic      *searchTopic       `json:"rootTopic"`
	FloatingTopics []searchTopic      `json:"floatingTopics"`
	Summaries      []searchAnnotation `json:"summaries"`
	Boundaries     []searchAnnotation `json:"boundaries"`
	Relationships  []searchAnnotation `json:"relationships"`
}

type searchTopic struct {
	Title      string             `json:"title"`
	Labels     []string           `json:"labels"`
	Notes      searchNotes        `json:"notes"`
	Summaries  []searchAnnotation `json:"summaries"`
	Boundaries []searchAnnotation `json:"boundaries"`
	Children   struct {
		Attached []searchTopic `json:"attached"`
		Detached []searchTopic `json:"detached"`
	} `json:"children"`
}

type searchNotes struct {
	Plain string `json:"plain"`
	HTML  string `json:"html"`
}

type searchAnnotation struct {
	Title string `json:"title"`
}

// matchMap 对单张导图执行标题 + 结构化内容匹配（大小写不敏感）。
//
// 返回是否命中，以及从内容中提取的匹配片段（若仅标题命中则返回空片段，
// 避免卡片上把标题重复展示两遍）。
func matchMap(m *domain.Map, keyword string) (matched bool, snippet string) {
	lower := strings.ToLower(keyword)
	if lower == "" {
		return true, ""
	}
	titleMatched := strings.Contains(strings.ToLower(m.Title), lower)
	contentMatched, contentSnippet := findDocumentMatch(m.Document, lower, normalizeWhitespace(m.Title))
	if contentSnippet != "" {
		return true, contentSnippet
	}
	return titleMatched || contentMatched, ""
}

func findDocumentMatch(raw []byte, lowerKeyword, normalizedTitle string) (matched bool, snippet string) {
	if len(raw) == 0 || lowerKeyword == "" {
		return false, ""
	}
	var doc searchEnvelope
	if err := json.Unmarshal(raw, &doc); err != nil {
		return false, ""
	}
	var sawSameAsTitle bool
	visit := func(text string) string {
		s := matchTextSnippet(text, lowerKeyword)
		if s == "" {
			return ""
		}
		if normalizedTitle != "" && normalizeWhitespace(text) == normalizedTitle {
			sawSameAsTitle = true
			return ""
		}
		return s
	}
	for i := range doc.Sheets {
		sheet := &doc.Sheets[i]
		if s := visit(sheet.Title); s != "" {
			return true, s
		}
		if s := findTopicSnippet(sheet.RootTopic, visit, 0); s != "" {
			return true, s
		}
		for j := range sheet.FloatingTopics {
			if s := findTopicSnippet(&sheet.FloatingTopics[j], visit, 0); s != "" {
				return true, s
			}
		}
		for j := range sheet.Summaries {
			if s := visit(sheet.Summaries[j].Title); s != "" {
				return true, s
			}
		}
		for j := range sheet.Boundaries {
			if s := visit(sheet.Boundaries[j].Title); s != "" {
				return true, s
			}
		}
		for j := range sheet.Relationships {
			if s := visit(sheet.Relationships[j].Title); s != "" {
				return true, s
			}
		}
	}
	return sawSameAsTitle, ""
}

func findTopicSnippet(topic *searchTopic, visit func(string) string, depth int) string {
	if topic == nil || depth > maxDocumentDepth {
		return ""
	}
	if s := visit(topic.Title); s != "" {
		return s
	}
	for _, label := range topic.Labels {
		if s := visit(label); s != "" {
			return s
		}
	}
	if s := visit(topic.Notes.Plain); s != "" {
		return s
	}
	if topic.Notes.Plain == "" && topic.Notes.HTML != "" {
		if s := visit(stripHTMLTags(topic.Notes.HTML)); s != "" {
			return s
		}
	}
	for i := range topic.Summaries {
		if s := visit(topic.Summaries[i].Title); s != "" {
			return s
		}
	}
	for i := range topic.Boundaries {
		if s := visit(topic.Boundaries[i].Title); s != "" {
			return s
		}
	}
	for i := range topic.Children.Attached {
		if s := findTopicSnippet(&topic.Children.Attached[i], visit, depth+1); s != "" {
			return s
		}
	}
	for i := range topic.Children.Detached {
		if s := findTopicSnippet(&topic.Children.Detached[i], visit, depth+1); s != "" {
			return s
		}
	}
	return ""
}

func stripHTMLTags(raw string) string {
	var b strings.Builder
	b.Grow(len(raw))
	inTag := false
	for _, r := range raw {
		if r == '<' {
			inTag = true
			b.WriteByte(' ')
			continue
		}
		if r == '>' {
			inTag = false
			continue
		}
		if !inTag {
			b.WriteRune(r)
		}
	}
	return html.UnescapeString(b.String())
}

func normalizeWhitespace(text string) string {
	var b strings.Builder
	b.Grow(len(text))
	lastSpace := true
	for _, r := range text {
		if unicode.IsSpace(r) {
			if !lastSpace {
				b.WriteByte(' ')
				lastSpace = true
			}
			continue
		}
		b.WriteRune(r)
		lastSpace = false
	}
	return strings.TrimSpace(b.String())
}

// matchTextSnippet 在折叠空白后的纯文本中查找关键词并截取可读上下文片段。
func matchTextSnippet(rawText, lowerKeyword string) string {
	cleaned := normalizeWhitespace(rawText)
	if cleaned == "" {
		return ""
	}
	lowerText := strings.ToLower(cleaned)
	idx := strings.Index(lowerText, lowerKeyword)
	if idx < 0 {
		return ""
	}
	// 按 rune 索引截取，避免切在多字节 UTF-8 字符中间。
	runes := []rune(cleaned)
	prefixRunes := len([]rune(lowerText[:idx]))
	kwRunes := len([]rune(lowerKeyword))
	if prefixRunes > len(runes) {
		prefixRunes = len(runes)
	}
	const contextRadius = 22
	start := prefixRunes - contextRadius
	if start < 0 {
		start = 0
	}
	end := prefixRunes + kwRunes + contextRadius
	if end > len(runes) {
		end = len(runes)
	}
	var b strings.Builder
	if start > 0 {
		b.WriteString("…")
	}
	b.WriteString(string(runes[start:end]))
	if end < len(runes) {
		b.WriteString("…")
	}
	return b.String()
}

// sortMaps 与 SQL 排序保持完全一致，并以 ID 降序打破同毫秒并列。
func sortMaps(items []*domain.Map, order domain.MapSort) {
	sort.Slice(items, func(i, j int) bool {
		a, b := items[i], items[j]
		switch order {
		case domain.MapSortTitle:
			if a.Title != b.Title {
				return a.Title < b.Title
			}
		case domain.MapSortCreated:
			if !a.CreatedAt.Equal(b.CreatedAt) {
				return a.CreatedAt.After(b.CreatedAt)
			}
		default:
			if !a.UpdatedAt.Equal(b.UpdatedAt) {
				return a.UpdatedAt.After(b.UpdatedAt)
			}
		}
		return a.ID > b.ID
	})
}
