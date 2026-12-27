package config

import "testing"

func TestResolveProxyURL(t *testing.T) {
	const host = "host.docker.internal"
	for _, tt := range []struct{ raw, gateway, want string }{
		{"127.0.0.1:7890", host, "http://host.docker.internal:7890"},
		{"localhost:7890", "", "http://localhost:7890"},
		{"http://127.0.0.1:7890", host, "http://host.docker.internal:7890"},
		{"socks5://user:p%40ss@localhost:1080", host, "socks5://user:p%40ss@host.docker.internal:1080"},
		{"https://[::1]:8000", host, "https://host.docker.internal:8000"},
		{"http://127.0.0.1:7890", "", "http://127.0.0.1:7890"},
		{"http://192.168.1.7:7890", host, "http://192.168.1.7:7890"},
		{"socks5://proxy:7897", host, "socks5://proxy:7897"},
		{"", host, ""},
	} {
		if got := resolveProxyURL(tt.raw, tt.gateway); got != tt.want {
			t.Errorf("resolveProxyURL(%q, %q) = %q, want %q", tt.raw, tt.gateway, got, tt.want)
		}
	}
}
