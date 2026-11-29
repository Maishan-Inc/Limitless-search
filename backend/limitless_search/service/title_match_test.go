package service

import (
	"pansou/model"
	"testing"
)

func TestMergeResultsByTypeMatchesFormattedLongTitle(t *testing.T) {
	query := "地狱模式喜欢速通游戏的玩家在废设定异世界无双"
	results := []model.SearchResult{{Channel: "anime", Title: "动漫合集", Links: []model.Link{
		{Type: "quark", URL: "https://pan.quark.cn/s/related", WorkTitle: "地狱模式 ～喜欢速通游戏的玩家在废设定异世界无双～ (2026)"},
		{Type: "quark", URL: "https://pan.quark.cn/s/unrelated", WorkTitle: "开局地狱模式我逆天改命"},
	}}}
	links := mergeResultsByType(results, query, nil)["quark"]
	if len(links) != 1 || links[0].URL != "https://pan.quark.cn/s/related" {
		t.Fatalf("want only work-specific related link, got %+v", links)
	}
	if links[0].Source != "tg:anime" {
		t.Fatalf("lost attribution: %+v", links[0])
	}
}

func TestMergeResultsByTypeRequiresAllExplicitTerms(t *testing.T) {
	results := []model.SearchResult{{Channel: "anime", Title: "无职转生 720p", Links: []model.Link{{Type: "quark", URL: "https://pan.quark.cn/s/720p"}}}, {Channel: "anime", Title: "1080p 无职转生", Links: []model.Link{{Type: "quark", URL: "https://pan.quark.cn/s/1080p"}}}}
	links := mergeResultsByType(results, "无职转生 1080p", nil)["quark"]
	if len(links) != 1 || links[0].URL != "https://pan.quark.cn/s/1080p" {
		t.Fatalf("unexpected links: %+v", links)
	}
}
