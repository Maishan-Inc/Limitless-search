package util

import "testing"

func TestTitleKeywordMatcher(t *testing.T) {
	cases := []struct {
		name, keyword, title string
		want                 bool
	}{
		{"long subtitle", "地狱模式喜欢速通游戏的玩家在废设定异世界无双", "地狱模式 ～喜欢速通游戏的玩家在废设定异世界无双～ (2026)", true},
		{"punctuation in query", "地狱模式 ～喜欢速通游戏的玩家在废设定异世界无双～", "地狱模式喜欢速通游戏的玩家在废设定异世界无双", true},
		{"line breaks and punctuation", "被流放的开挂魔术师讴歌随心所欲第二人生", "被流放的开挂魔术师\n～讴歌随心所欲・第二人生～", true},
		{"full width Latin", "FX战士久留美", "ＦＸ战士久留美", true},
		{"English punctuation", "Re:Zero", "RE：ZERO", true},
		{"multiple terms", "无职转生 1080p", "1080P 无职转生 第二季", true},
		{"standalone decoration", "无职转生 ～ 1080p", "1080P 无职转生 第二季", true},
		{"all terms required", "无职转生 1080p", "无职转生 720p", false},
		{"long query not reduced to prefix", "地狱模式喜欢速通游戏的玩家在废设定异世界无双", "开局地狱模式我逆天改命", false},
		{"different work", "破灭之国", "转生成为了只有乙女游戏破灭Flag的邪恶大小姐", false},
		{"numeric distinction", "作品2", "作品3", false},
		{"meaningful plus", "C++", "C# 教程", false},
		{"meaningful hash", "C#", "C 教程", false},
		{"empty query", "", "任意作品", true},
		{"punctuation query", "～！", "任意作品", false},
		{"no alias guess", "回复术士的重来人生", "回复术士的重启人生", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := NewTitleKeywordMatcher(tc.keyword).Matches(tc.title); got != tc.want {
				t.Fatalf("keyword=%q title=%q got %v want %v", tc.keyword, tc.title, got, tc.want)
			}
		})
	}
}
