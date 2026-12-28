package util

import (
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"sync/atomic"
	"time"

	"pansou/config"
)

var searchTransport atomic.Pointer[http.Transport]

// InitHTTPClient shares one connection pool across Telegram and plugins.
func InitHTTPClient() {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.MaxIdleConns = 200
	transport.MaxIdleConnsPerHost = 24
	transport.MaxConnsPerHost = 64
	transport.DialContext = (&net.Dialer{Timeout: 5 * time.Second, KeepAlive: 30 * time.Second}).DialContext
	transport.TLSHandshakeTimeout = 5 * time.Second
	transport.ResponseHeaderTimeout = 25 * time.Second
	if cfg := config.AppConfig; cfg != nil && cfg.UseProxy {
		proxyURL, err := url.Parse(cfg.ProxyURL)
		if err == nil && proxyURL.Hostname() != "" {
			switch proxyURL.Scheme {
			case "http", "https", "socks5", "socks5h":
				transport.Proxy = http.ProxyURL(proxyURL)
			default:
				err = fmt.Errorf("unsupported search proxy scheme")
			}
		} else if err == nil {
			err = fmt.Errorf("invalid search proxy address")
		}
		if err != nil {
			transport.Proxy = func(*http.Request) (*url.URL, error) { return nil, fmt.Errorf("invalid PROXY configuration") }
		}
	}
	if previous := searchTransport.Swap(transport); previous != nil {
		previous.CloseIdleConnections()
	}
}

func NewSearchHTTPClient(timeout time.Duration) *http.Client {
	transport := searchTransport.Load()
	if transport == nil {
		return &http.Client{Timeout: timeout}
	}
	return &http.Client{Transport: transport, Timeout: timeout}
}

func GetHTTPClient() *http.Client { return NewSearchHTTPClient(60 * time.Second) }

// FetchHTML 获取HTML内容
func FetchHTML(targetURL string) (string, error) {
	// 使用优化后的HTTP客户端
	client := GetHTTPClient()

	// 创建请求
	req, err := http.NewRequest("GET", targetURL, nil)
	if err != nil {
		return "", err
	}

	// 设置请求头
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36")
	req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8")
	req.Header.Set("Accept-Language", "en-US,en;q=0.5")
	req.Header.Set("Connection", "keep-alive")
	req.Header.Set("Upgrade-Insecure-Requests", "1")

	// 发送请求
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	// 读取响应体
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", err
	}

	return string(body), nil
}

// BuildSearchURL 构建搜索URL
func BuildSearchURL(channel string, keyword string, nextPageParam string) string {
	baseURL := "https://t.me/s/" + channel
	if keyword != "" {
		baseURL += "?q=" + url.QueryEscape(keyword)
		if nextPageParam != "" {
			baseURL += "&" + nextPageParam
		}
	}
	return baseURL
}
