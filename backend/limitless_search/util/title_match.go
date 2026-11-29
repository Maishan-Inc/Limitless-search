package util

import (
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// TitleKeywordMatcher compares titles while tolerating formatting differences.
// It keeps letters, numbers and meaningful symbols, so season numbers and names
// such as C++ and C# remain distinct. Explicit whitespace-separated terms retain
// the existing AND-search behavior.
type TitleKeywordMatcher struct {
	empty  bool
	phrase string
	terms  []string
}

func NewTitleKeywordMatcher(keyword string) TitleKeywordMatcher {
	m := TitleKeywordMatcher{empty: strings.TrimSpace(keyword) == "", phrase: normalizeSearchTitle(keyword)}
	for _, term := range strings.Fields(keyword) {
		if normalized := normalizeSearchTitle(term); normalized != "" {
			m.terms = append(m.terms, normalized)
		}
	}
	return m
}

func (m TitleKeywordMatcher) Matches(title string) bool {
	return m.MatchesFields(title)
}

// MatchesFields preserves AND semantics when terms appear across title/content.
func (m TitleKeywordMatcher) MatchesFields(fields ...string) bool {
	if m.empty {
		return true
	}
	if m.phrase == "" {
		return false
	}
	normalized := make([]string, len(fields))
	for i, field := range fields {
		normalized[i] = normalizeSearchTitle(field)
		if strings.Contains(normalized[i], m.phrase) {
			return true
		}
	}
	if len(m.terms) < 2 {
		return false
	}
	for _, term := range m.terms {
		found := false
		for _, field := range normalized {
			if strings.Contains(field, term) {
				found = true
				break
			}
		}
		if !found {
			return false
		}
	}
	return true
}

func normalizeSearchTitle(value string) string {
	var out strings.Builder
	for _, r := range norm.NFKC.String(value) {
		if unicode.IsLetter(r) || unicode.IsNumber(r) || unicode.IsMark(r) || strings.ContainsRune("+#&%", r) {
			out.WriteRune(unicode.ToLower(r))
		}
	}
	return out.String()
}
