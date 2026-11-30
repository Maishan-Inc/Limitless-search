import type { Language } from "./locale";

const messages = {
  title: ["番茄请求日志", "番茄請求日誌", "Fanqie request logs", "番茄リクエストログ", "Журнал запросов Fanqie", "Journaux des requêtes Fanqie"],
  hint: ["记录番茄小说搜索、目录、章节、配置和字体请求；不会保存正文、令牌或完整 URL。", "記錄番茄小說搜尋、目錄、章節、設定與字型請求；不會保存正文、令牌或完整 URL。", "Records Fanqie search, catalog, chapter, config and font requests. Text, tokens and full URLs are never stored.", "番茄の検索、目次、本文、設定、フォントのリクエストを記録します。本文、トークン、完全な URL は保存しません。", "Сохраняет запросы поиска, каталога, глав, настроек и шрифтов Fanqie. Тексты, токены и полные URL не сохраняются.", "Enregistre les requêtes Fanqie de recherche, catalogue, chapitres, configuration et polices. Les textes, jetons et URL complets ne sont jamais conservés."],
  operation: ["操作", "操作", "Operation", "操作", "Операция", "Opération"],
  allOperations: ["全部操作", "全部操作", "All operations", "すべての操作", "Все операции", "Toutes les opérations"],
  search: ["搜索", "搜尋", "Search", "検索", "Поиск", "Recherche"],
  book: ["目录", "目錄", "Catalog", "目次", "Каталог", "Catalogue"],
  chapter: ["章节", "章節", "Chapter", "章", "Глава", "Chapitre"],
  config: ["配置", "設定", "Config", "設定", "Конфигурация", "Configuration"],
  font: ["字体", "字型", "Font", "フォント", "Шрифт", "Police"],
  request: ["请求内容", "請求內容", "Request", "リクエスト", "Запрос", "Requête"],
  bookId: ["作品 ID", "作品 ID", "Book ID", "作品 ID", "ID книги", "ID du livre"],
  chapterId: ["章节 ID", "章節 ID", "Chapter ID", "章 ID", "ID главы", "ID du chapitre"],
  status: ["状态码", "狀態碼", "Status", "ステータス", "Статус", "Statut"],
  results: ["结果数", "結果數", "Results", "結果数", "Результаты", "Résultats"],
  duration: ["耗时", "耗時", "Duration", "所要时间", "Длительность", "Durée"],
  time: ["请求时间", "請求時間", "Request time", "リクエスト日時", "Время запроса", "Date de requête"],
  expires: ["到期时间", "到期時間", "Expires", "有効期限", "Истекает", "Expiration"],
  failedOnly: ["仅失败请求", "僅失敗請求", "Failed only", "失敗のみ", "Только ошибки", "Échecs uniquement"],
  filter: ["筛选", "篩選", "Filter", "絞り込む", "Фильтр", "Filtrer"],
  refresh: ["刷新", "重新整理", "Refresh", "更新", "Обновить", "Actualiser"],
  more: ["加载更早记录", "載入更早記錄", "Load older records", "以前の記録を読み込む", "Загрузить старые записи", "Charger les anciennes entrées"],
  noLogs: ["暂无番茄请求记录。", "暫無番茄請求記錄。", "No Fanqie request logs yet.", "番茄のリクエスト記録はまだありません。", "Записей запросов Fanqie пока нет.", "Aucune requête Fanqie pour le moment."],
  loadFailed: ["日志读取失败，请重试。", "日誌讀取失敗，請重試。", "Could not load request logs. Please retry.", "ログを取得できません。再試行してください。", "Не удалось загрузить журнал. Повторите попытку.", "Impossible de charger les journaux. Réessayez."],
  retention: ["日志保留 {days} 天", "日誌保留 {days} 天", "Logs retained for {days} days", "ログ保存期間 {days} 日", "Хранение: {days} дней", "Conservation : {days} jours"],
  ok: ["成功", "成功", "Success", "成功", "Успешно", "Succès"],
  error: ["失败", "失敗", "Failed", "失敗", "Ошибка", "Échec"],
} satisfies Record<string, readonly [string, string, string, string, string, string]>;

const languages = ["zh", "zh-TW", "en", "ja", "ru", "fr"] as const;
export const novelRequestLogCopy = Object.fromEntries(languages.map((language, index) => [language,
  Object.fromEntries(Object.entries(messages).map(([key, values]) => [key, values[index]])),
])) as Record<Language, Record<keyof typeof messages, string>>;
