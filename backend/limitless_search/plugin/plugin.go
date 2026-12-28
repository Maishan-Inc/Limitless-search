package plugin

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gin-gonic/gin"
	"pansou/config"
	"pansou/model"
	"pansou/util"
)

// ============================================================
// 第一部分：接口定义和类型
// ============================================================

// AsyncSearchPlugin 异步搜索插件接口
type AsyncSearchPlugin interface {
	// Name 返回插件名称
	Name() string

	// Priority 返回插件优先级
	Priority() int

	// AsyncSearch 异步搜索方法
	AsyncSearch(keyword string, searchFunc func(*http.Client, string, map[string]interface{}) ([]model.SearchResult, error), mainCacheKey string, ext map[string]interface{}) ([]model.SearchResult, error)

	// Search 兼容性方法（内部调用AsyncSearch）
	Search(keyword string, ext map[string]interface{}) ([]model.SearchResult, error)

	// SkipServiceFilter 返回是否跳过Service层的关键词过滤
	// 对于磁力搜索等需要宽泛结果的插件，应返回true
	SkipServiceFilter() bool
}

// PluginWithWebHandler 支持Web路由的插件接口
// 插件可以选择实现此接口来注册自定义的HTTP路由
type PluginWithWebHandler interface {
	AsyncSearchPlugin // 继承搜索插件接口

	// RegisterWebRoutes 注册Web路由
	// router: gin的路由组，插件可以在此注册自己的路由
	RegisterWebRoutes(router *gin.RouterGroup)
}

// InitializablePlugin 支持延迟初始化的插件接口
// 插件可以实现此接口，将初始化逻辑延迟到真正被使用时执行
type InitializablePlugin interface {
	AsyncSearchPlugin // 继承搜索插件接口

	// Initialize 执行插件初始化（创建目录、加载数据等）
	// 只会被调用一次，应该是幂等的
	Initialize() error
}

// ============================================================
// 第二部分：全局变量和注册表
// ============================================================

// 全局异步插件注册表
var (
	globalRegistry     = make(map[string]AsyncSearchPlugin)
	globalRegistryLock sync.RWMutex
)

// 工作池和统计相关变量
var (
	// API响应缓存，键为关键词，值为缓存的响应（仅内存，不持久化）
	apiResponseCache = sync.Map{}

	// 工作池相关变量
	backgroundWorkerPool chan struct{}
	backgroundTasksCount atomic.Int32

	// 统计数据 (仅用于内部监控)
	cacheHits        int64 = 0
	cacheMisses      int64 = 0
	asyncCompletions int64 = 0

	// 初始化标志
	initialized bool = false
	initLock    sync.Mutex

	// 默认配置值
	defaultAsyncResponseTimeout = 4 * time.Second
	defaultPluginTimeout        = 30 * time.Second
	defaultCacheTTL             = 1 * time.Hour // 恢复但仅用于内存缓存
	defaultMaxBackgroundWorkers = 20
	defaultMaxBackgroundTasks   = 100

	// 缓存清理相关变量
	lastCleanupTime = time.Now()
	cleanupMutex    sync.Mutex
)

// Flights and cache entries share the same key across different plugin selections.
var asyncSearchInFlight sync.Map

const executionOption = "_limitless_plugin_execution"

type pluginExecution struct{ client *http.Client }

type cacheIdentity struct {
	Name    string
	Keyword string
	Options map[string]interface{}
}

// SearchCacheKey only includes options that influence the upstream result.
func SearchCacheKey(name, keyword string, ext map[string]interface{}) string {
	options := maps.Clone(ext)
	delete(options, "refresh")
	delete(options, executionOption)
	if len(options) == 0 {
		options = nil
	}
	encoded, err := json.Marshal(cacheIdentity{name, keyword, options})
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(encoded)
	return "plugin-v2-" + hex.EncodeToString(sum[:])
}

type cachedResponse struct {
	result    model.PluginSearchResult
	expiresAt time.Time
	err       error
}

type searchFlight struct {
	done   chan struct{}
	result model.PluginSearchResult
	err    error
}

// ============================================================
// 第三部分：插件注册和管理
// ============================================================

// RegisterGlobalPlugin 注册异步插件到全局注册表
func RegisterGlobalPlugin(plugin AsyncSearchPlugin) {
	if plugin == nil {
		return
	}

	globalRegistryLock.Lock()
	defer globalRegistryLock.Unlock()

	name := plugin.Name()
	if name == "" {
		return
	}

	globalRegistry[name] = plugin
}

// GetRegisteredPlugins 获取所有已注册的异步插件
func GetRegisteredPlugins() []AsyncSearchPlugin {
	globalRegistryLock.RLock()
	defer globalRegistryLock.RUnlock()

	plugins := make([]AsyncSearchPlugin, 0, len(globalRegistry))
	for _, plugin := range globalRegistry {
		plugins = append(plugins, plugin)
	}

	return plugins
}

// GetPluginByName 根据名称获取已注册的插件
func GetPluginByName(name string) (AsyncSearchPlugin, bool) {
	globalRegistryLock.RLock()
	defer globalRegistryLock.RUnlock()

	plugin, exists := globalRegistry[name]
	return plugin, exists
}

// PluginManager 异步插件管理器
type PluginManager struct {
	plugins []AsyncSearchPlugin
}

// NewPluginManager 创建新的异步插件管理器
func NewPluginManager() *PluginManager {
	return &PluginManager{
		plugins: make([]AsyncSearchPlugin, 0),
	}
}

// RegisterPlugin 注册异步插件
func (pm *PluginManager) RegisterPlugin(plugin AsyncSearchPlugin) {
	// 如果插件支持延迟初始化，先执行初始化
	if initPlugin, ok := plugin.(InitializablePlugin); ok {
		if err := initPlugin.Initialize(); err != nil {
			fmt.Printf("[PluginManager] 插件 %s 初始化失败: %v，跳过注册\n", plugin.Name(), err)
			return
		}
	}

	pm.plugins = append(pm.plugins, plugin)
}

// RegisterAllGlobalPlugins 注册所有全局异步插件
func (pm *PluginManager) RegisterAllGlobalPlugins() {
	allPlugins := GetRegisteredPlugins()
	for _, plugin := range allPlugins {
		pm.RegisterPlugin(plugin)
	}
}

// RegisterGlobalPluginsWithFilter 根据过滤器注册全局异步插件
// enabledPlugins: nil表示未设置（不启用任何插件），空切片表示设置为空（不启用任何插件），具体列表表示启用指定插件
func (pm *PluginManager) RegisterGlobalPluginsWithFilter(enabledPlugins []string) {
	allPlugins := GetRegisteredPlugins()

	// nil 表示未设置环境变量，不启用任何插件
	if enabledPlugins == nil {
		return
	}

	// 空切片表示设置为空字符串，也不启用任何插件
	if len(enabledPlugins) == 0 {
		return
	}

	// 创建启用插件名称的映射表，用于快速查找
	enabledMap := make(map[string]bool)
	for _, name := range enabledPlugins {
		enabledMap[name] = true
	}

	// 只注册在启用列表中的插件
	for _, plugin := range allPlugins {
		if enabledMap[plugin.Name()] {
			pm.RegisterPlugin(plugin)
		}
	}
}

// GetPlugins 获取所有注册的异步插件
func (pm *PluginManager) GetPlugins() []AsyncSearchPlugin {
	return pm.plugins
}

// ============================================================
// 第四部分：工具函数
// ============================================================

// FilterResultsByKeyword 根据关键词过滤搜索结果的全局辅助函数
func FilterResultsByKeyword(results []model.SearchResult, keyword string) []model.SearchResult {
	if keyword == "" {
		return results
	}

	// 预估过滤后会保留80%的结果
	filteredResults := make([]model.SearchResult, 0, len(results)*8/10)

	matcher := util.NewTitleKeywordMatcher(keyword)

	for _, result := range results {
		if matcher.MatchesFields(result.Title, result.Content) {
			filteredResults = append(filteredResults, result)
		}
	}

	return filteredResults
}

// ============================================================
// 第五部分：异步插件基础设施（初始化、工作池、缓存）
// ============================================================

// cleanupExpiredApiCache 清理过期API缓存的函数
func cleanupExpiredApiCache(now time.Time) {
	cleanupMutex.Lock()
	defer cleanupMutex.Unlock()
	if now.Sub(lastCleanupTime) < time.Minute {
		return
	}
	lastCleanupTime = now
	apiResponseCache.Range(func(key, value interface{}) bool {
		if !value.(*cachedResponse).expiresAt.After(now) {
			apiResponseCache.CompareAndDelete(key, value)
		}
		return true
	})
}

// initAsyncPlugin 初始化异步插件配置
func initAsyncPlugin() {
	initLock.Lock()
	defer initLock.Unlock()

	if initialized {
		return
	}

	// 如果配置已加载，则从配置读取工作池大小
	maxWorkers := defaultMaxBackgroundWorkers
	if config.AppConfig != nil && config.AppConfig.AsyncMaxBackgroundWorkers > 0 {
		maxWorkers = config.AppConfig.AsyncMaxBackgroundWorkers
	}

	backgroundWorkerPool = make(chan struct{}, maxWorkers)

	initialized = true
}

// InitAsyncPluginSystem 导出的初始化函数，用于确保异步插件系统初始化
func InitAsyncPluginSystem() {
	initAsyncPlugin()
}

// admitBackgroundSearch bounds the combined number of running and queued jobs.
func admitBackgroundSearch() bool {
	// 获取最大任务数
	maxTasks := int32(defaultMaxBackgroundTasks)
	if config.AppConfig != nil && config.AppConfig.AsyncMaxBackgroundTasks > 0 {
		maxTasks = int32(config.AppConfig.AsyncMaxBackgroundTasks)
	}

	for {
		count := backgroundTasksCount.Load()
		if count >= maxTasks {
			return false
		}
		if backgroundTasksCount.CompareAndSwap(count, count+1) {
			return true
		}
	}
}

// recordCacheHit 记录缓存命中 (内部使用)
func recordCacheHit() {
	atomic.AddInt64(&cacheHits, 1)
}

// recordCacheMiss 记录缓存未命中 (内部使用)
func recordCacheMiss() {
	atomic.AddInt64(&cacheMisses, 1)
}

// recordAsyncCompletion 记录异步完成 (内部使用)
func recordAsyncCompletion() {
	atomic.AddInt64(&asyncCompletions, 1)
}

// ============================================================
// 第六部分：BaseAsyncPlugin 结构和构造函数
// ============================================================

// BaseAsyncPlugin 基础异步插件结构
type BaseAsyncPlugin struct {
	name              string
	priority          int
	skipServiceFilter bool
}

func NewBaseAsyncPlugin(name string, priority int) *BaseAsyncPlugin {
	return NewBaseAsyncPluginWithFilter(name, priority, false)
}

func NewBaseAsyncPluginWithFilter(name string, priority int, skipServiceFilter bool) *BaseAsyncPlugin {
	return &BaseAsyncPlugin{name: name, priority: priority, skipServiceFilter: skipServiceFilter}
}

// Name 返回插件名称
func (p *BaseAsyncPlugin) Name() string {
	return p.name
}

// Priority 返回插件优先级
func (p *BaseAsyncPlugin) Priority() int {
	return p.priority
}

// SkipServiceFilter 返回是否跳过Service层的关键词过滤
func (p *BaseAsyncPlugin) SkipServiceFilter() bool {
	return p.skipServiceFilter
}

// GetClient 返回短超时客户端
func (p *BaseAsyncPlugin) GetClient() *http.Client {
	if cfg := config.AppConfig; cfg != nil && cfg.PluginTimeout > 0 {
		return util.NewSearchHTTPClient(cfg.PluginTimeout)
	}
	return util.NewSearchHTTPClient(defaultPluginTimeout)
}

type SearchFunc func(*http.Client, string, map[string]interface{}) ([]model.SearchResult, error)

// SearchScheduled runs the plugin's public entry point once, preserving any
// plugin-specific validation. An inner AsyncSearchWithResult call runs its raw
// search inline within the already scheduled worker.
func (p *BaseAsyncPlugin) SearchScheduled(keyword string, search func(string, map[string]interface{}) ([]model.SearchResult, error), ext map[string]interface{}, onComplete func(model.PluginSearchResult, error)) (model.PluginSearchResult, error) {
	return p.runSearch(keyword, func(client *http.Client, keyword string, options map[string]interface{}) ([]model.SearchResult, error) {
		options[executionOption] = pluginExecution{client: client}
		return search(keyword, options)
	}, ext, onComplete)
}

func (p *BaseAsyncPlugin) AsyncSearch(keyword string, searchFunc func(*http.Client, string, map[string]interface{}) ([]model.SearchResult, error), _ string, ext map[string]interface{}) ([]model.SearchResult, error) {
	result, err := p.AsyncSearchWithResult(keyword, searchFunc, "", ext)
	return result.Results, err
}

func (p *BaseAsyncPlugin) AsyncSearchWithResult(keyword string, searchFunc SearchFunc, _ string, ext map[string]interface{}) (model.PluginSearchResult, error) {
	if execution, ok := ext[executionOption].(pluginExecution); ok {
		options := maps.Clone(ext)
		delete(options, executionOption)
		results, err := searchFunc(execution.client, keyword, options)
		return p.complete(results), err
	}
	return p.runSearch(keyword, searchFunc, ext, nil)
}

func (p *BaseAsyncPlugin) complete(results []model.SearchResult) model.PluginSearchResult {
	return model.PluginSearchResult{Results: results, IsFinal: true, Timestamp: time.Now(), Source: p.name}
}

func (p *BaseAsyncPlugin) runSearch(keyword string, searchFunc SearchFunc, ext map[string]interface{}, onComplete func(model.PluginSearchResult, error)) (model.PluginSearchResult, error) {
	InitAsyncPluginSystem()
	key := SearchCacheKey(p.name, keyword, ext)
	now := time.Now()
	refresh, _ := ext["refresh"].(bool)
	timeout, ttl, requestTimeout := defaultAsyncResponseTimeout, defaultCacheTTL, defaultPluginTimeout
	cacheEnabled := true
	if cfg := config.AppConfig; cfg != nil {
		if cfg.AsyncResponseTimeoutDur > 0 {
			timeout = cfg.AsyncResponseTimeoutDur
		}
		if cfg.AsyncCacheTTLHours > 0 {
			ttl = time.Duration(cfg.AsyncCacheTTLHours) * time.Hour
		}
		if cfg.PluginTimeout > 0 {
			requestTimeout = cfg.PluginTimeout
		}
		cacheEnabled = cfg.CacheEnabled
	}
	tryCache := func() *cachedResponse {
		if !cacheEnabled || refresh || key == "" {
			return nil
		}
		if value, ok := apiResponseCache.Load(key); ok {
			entry := value.(*cachedResponse)
			if entry.expiresAt.After(now) {
				recordCacheHit()
				return entry
			}
			apiResponseCache.CompareAndDelete(key, entry)
		}
		return nil
	}
	if entry := tryCache(); entry != nil {
		return entry.result, entry.err
	}
	recordCacheMiss()
	pending := model.PluginSearchResult{Timestamp: now, Source: p.name, Message: "pending"}
	flight := &searchFlight{done: make(chan struct{})}
	existing, running := interface{}(flight), false
	if key != "" {
		existing, running = asyncSearchInFlight.LoadOrStore(key, flight)
	}
	if running {
		flight = existing.(*searchFlight)
	} else {
		// Close the gap between the initial cache read and admission to the flight.
		if entry := tryCache(); entry != nil {
			flight.result, flight.err = entry.result, entry.err
			close(flight.done)
			asyncSearchInFlight.CompareAndDelete(key, flight)
			return entry.result, entry.err
		}
		if !admitBackgroundSearch() {
			flight.result = p.complete(nil)
			flight.result.Message = "busy"
			close(flight.done)
			if key != "" {
				asyncSearchInFlight.CompareAndDelete(key, flight)
			}
			return flight.result, nil
		}
		options := maps.Clone(ext)
		if options == nil {
			options = make(map[string]interface{})
		}
		go func() {
			defer backgroundTasksCount.Add(-1)
			queueDeadline := time.NewTimer(requestTimeout)
			defer queueDeadline.Stop()
			select {
			case backgroundWorkerPool <- struct{}{}:
				defer func() { <-backgroundWorkerPool }()
			case <-queueDeadline.C:
				flight.result = p.complete(nil)
				flight.err = fmt.Errorf("plugin worker queue timed out")
				if key != "" {
					asyncSearchInFlight.CompareAndDelete(key, flight)
				}
				close(flight.done)
				if onComplete != nil {
					onComplete(flight.result, flight.err)
				}
				return
			}
			if key != "" {
				defer asyncSearchInFlight.CompareAndDelete(key, flight)
			}
			results, err := searchFunc(util.NewSearchHTTPClient(requestTimeout), keyword, options)
			flight.result, flight.err = p.complete(results), err
			if cacheEnabled && key != "" {
				resultTTL := ttl
				if err != nil {
					resultTTL = min(ttl, 30*time.Second)
				} else if len(results) == 0 {
					resultTTL = min(ttl, time.Minute)
				}
				apiResponseCache.Store(key, &cachedResponse{result: flight.result, err: err, expiresAt: flight.result.Timestamp.Add(resultTTL)})
			}
			recordAsyncCompletion()
			close(flight.done)
			if onComplete != nil {
				onComplete(flight.result, err)
			}
			cleanupExpiredApiCache(time.Now())
		}()
	}
	timer := time.NewTimer(timeout)
	defer timer.Stop()
	select {
	case <-flight.done:
		return flight.result, flight.err
	case <-timer.C:
		return pending, nil
	}
}
