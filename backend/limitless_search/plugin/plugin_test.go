package plugin

import (
	"testing"

	"pansou/model"
)

func TestFilterResultsByKeywordNormalizesLongTitle(t *testing.T) {
	results := []model.SearchResult{
		{UniqueID: "related", Title: "地狱模式 ～喜欢速通游戏的玩家在废设定异世界无双～"},
		{UniqueID: "unrelated", Title: "开局地狱模式我逆天改命"},
	}
	got := FilterResultsByKeyword(results, "地狱模式喜欢速通游戏的玩家在废设定异世界无双")
	if len(got) != 1 || got[0].UniqueID != "related" {
		t.Fatalf("unexpected filtered results: %+v", got)
	}
}

func TestFilterResultsByKeywordPreservesTermsAcrossFields(t *testing.T) {
	results := []model.SearchResult{
		{UniqueID: "related", Title: "无职转生", Content: "1080P"},
		{UniqueID: "wrong-quality", Title: "无职转生", Content: "720P"},
	}
	got := FilterResultsByKeyword(results, "无职转生 ～ 1080p")
	if len(got) != 1 || got[0].UniqueID != "related" {
		t.Fatalf("unexpected filtered results: %+v", got)
	}
	if got := FilterResultsByKeyword(results, "～！"); len(got) != 0 {
		t.Fatalf("punctuation-only query must not match: %+v", got)
	}
}
