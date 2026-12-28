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
	empty   bool
	phrase  string
	terms   []string
	aliases []string
}

// Explicit series aliases are kept narrow so generic words such as “slime” do not
// merge unrelated works or weaken the existing AND semantics for ordinary queries.
var titleAliasGroups = [][]string{{
	"关于我转生变成史莱姆这档事", "关于我变成史莱姆这档事", "关于我转生成史莱姆这档事", "关于我转生成为史莱姆这档事",
	"关於我轉生變成史萊姆這檔事", "關於我轉生變成史萊姆這檔事", "關於我變成史萊姆這檔事", "關於我轉生成史萊姆這檔事",
	"关于我转生变成史莱姆的那件事", "关于我转生成为史莱姆的那件事", "关于我转生后成为史莱姆的那件事", "关于我转生成为史莱姆一事",
	"转生变成史莱姆这档事", "转生成史莱姆这档事", "转生成史莱姆的那件事", "關於我轉生後成為史萊姆的那件事",
	"転生したらスライムだった件", "That Time I Got Reincarnated as a Slime", "TenSura",
}}

type titleAlias struct {
	canonical string
	aliases   []string
}

var titleAliases = func() map[string]titleAlias {
	result := make(map[string]titleAlias)
	for _, group := range titleAliasGroups {
		alias := titleAlias{canonical: group[0]}
		for _, title := range group {
			alias.aliases = append(alias.aliases, normalizeSearchTitle(title))
		}
		for _, key := range alias.aliases {
			result[key] = alias
		}
	}
	return result
}()

// CanonicalSearchTitle expands a known alias before querying exact-match sources.
func CanonicalSearchTitle(keyword string) string {
	if alias, found := titleAliases[normalizeSearchTitle(keyword)]; found {
		return alias.canonical
	}
	return strings.TrimSpace(keyword)
}

func NewTitleKeywordMatcher(keyword string) TitleKeywordMatcher {
	m := TitleKeywordMatcher{empty: strings.TrimSpace(keyword) == "", phrase: normalizeSearchTitle(keyword)}
	m.aliases = titleAliases[m.phrase].aliases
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
		for _, alias := range m.aliases {
			// Short abbreviations must match the whole field rather than a substring.
			if alias == "tensura" && normalized[i] != alias {
				continue
			}
			if strings.Contains(normalized[i], alias) {
				return true
			}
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
