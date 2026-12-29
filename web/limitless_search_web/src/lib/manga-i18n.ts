import type { Language } from "./locale";
import { siteChallengeText, siteOriginText } from "./site-api";
import { mangaUnifiedCopy } from "./manga-unified-i18n";
import { mangaReaderCopy } from "./manga-reader-i18n";
import { mangaSourceCopy } from "./manga-source-i18n";
import { mangaLanguageCopy } from "./manga-language-i18n";
import { mangaNumber } from "./manga/format";
import type { MangaError, RequestState } from "./manga/types";

const keys = ["manga", "cloud", "intro", "keyword", "placeholder", "sources", "search", "cancel", "retry", "previous", "next", "loading", "empty", "idle", "partial", "failed", "cancelled", "page", "results", "coverMissing", "back", "detail", "authors", "summary", "latest", "ongoing", "completed", "hiatus", "unknown", "catalog", "chapterSearch", "more", "complete", "incomplete", "emptyCatalog", "source", "chooseSource", "reader", "shelf", "zip", "required", "noSources", "length", "invalidIdentity", "sourceOrder", "reverseOrder", "cached", "paginationUnknown", "restoreLimit", "chapters", "retryIn", "showing", "oldPage"] as const;
type Key = typeof keys[number];
type Copy = Record<Key, string>;
const rows: Record<Language, readonly string[]> = {
  zh: ["漫画", "网盘搜索", "从所选来源搜索漫画 打开作品查看详情与章节目录", "关键词", "输入作品名称", "搜索来源", "搜索", "取消", "重试", "上一页", "下一页", "加载中", "没有匹配作品", "输入关键词开始搜索", "部分来源成功", "请求失败", "已取消", "第 {n} 页", "{n} 部作品", "暂无封面", "返回搜索", "作品详情", "作者", "简介", "最新章节", "连载中", "已完结", "暂停连载", "未知", "章节目录", "搜索章节名称", "显示更多", "完整目录", "目录尚未完整", "暂无章节", "在源站查看", "搜索其他来源", "在线阅读", "书架", "ZIP 下载", "请输入关键词", "请至少选择一个来源", "读漫屋要求 2–12 字符 不会自动截断", "来源或作品地址无效 请返回搜索", "源站顺序", "倒序浏览", "缓存结果", "源站未提供下一页信息", "最多恢复 100 页 请调整搜索关键词", "{n} 章", "{n} 秒后可重试", "已显示 {shown} / {total} 章", "以下保留上一页结果 本次请求失败"],
  "zh-TW": ["漫畫", "雲端搜尋", "從所選來源搜尋漫畫 開啟作品查看詳情與章節目錄", "關鍵字", "輸入作品名稱", "搜尋來源", "搜尋", "取消", "重試", "上一頁", "下一頁", "載入中", "沒有符合的作品", "輸入關鍵字開始搜尋", "部分來源成功", "請求失敗", "已取消", "第 {n} 頁", "{n} 部作品", "暫無封面", "返回搜尋", "作品詳情", "作者", "簡介", "最新章節", "連載中", "已完結", "暫停連載", "未知", "章節目錄", "搜尋章節名稱", "顯示更多", "完整目錄", "目錄尚未完整", "暫無章節", "在來源網站查看", "搜尋其他來源", "線上閱讀", "書架", "ZIP 下載", "請輸入關鍵字", "請至少選擇一個來源", "讀漫屋要求 2–12 字元 不會自動截斷", "來源或作品網址無效 請返回搜尋", "來源網站順序", "倒序瀏覽", "快取結果", "來源網站未提供下一頁資訊", "最多恢復 100 頁 請調整關鍵字", "{n} 章", "{n} 秒後可重試", "已顯示 {shown} / {total} 章", "以下保留上一頁結果 本次請求失敗"],
  en: ["Manga", "Cloud search", "Search selected sources and open a title for details and its chapter catalog", "Keyword", "Enter a manga title", "Search sources", "Search", "Cancel", "Retry", "Previous", "Next", "Loading", "No matching titles", "Enter a keyword to search", "Some sources succeeded", "Request failed", "Cancelled", "Page {n}", "{n} titles", "No cover", "Back to search", "Title details", "Authors", "Synopsis", "Latest chapter", "Ongoing", "Completed", "On hiatus", "Unknown", "Chapter catalog", "Search chapter titles", "Show more", "Complete catalog", "Catalog is incomplete", "No chapters", "View on source site", "Search other sources", "Read online", "Bookshelf", "ZIP download", "Enter a keyword", "Select at least one source", "Dumanwu requires 2–12 characters your keyword will not be truncated", "Invalid source or title address Return to search", "Source order", "Reverse order", "Cached result", "The source provides no next-page information", "Restore up to 100 pages refine the keyword", "{n} chapters", "Retry in {n} seconds", "Showing {shown} / {total} chapters", "Previous page results are retained below this request failed"],
  ja: ["漫画", "クラウド検索", "選択した配信元で漫画を検索し 作品の詳細と章一覧を表示します", "キーワード", "作品名を入力", "検索元", "検索", "キャンセル", "再試行", "前へ", "次へ", "読み込み中", "一致する作品なし", "キーワードを入力して検索", "一部の検索元で成功", "リクエスト失敗", "キャンセル済み", "{n} ページ", "{n} 作品", "表紙なし", "検索に戻る", "作品詳細", "作者", "あらすじ", "最新の章", "連載中", "完結", "休載", "不明", "章一覧", "章名で検索", "さらに表示", "完全な一覧", "一覧は未完了", "章なし", "配信元で開く", "他の配信元を検索", "オンラインで読む", "本棚", "ZIP ダウンロード", "キーワードを入力してください", "検索元を1つ以上選択してください", "Dumanwu は 2–12 文字です 自動で短縮しません", "配信元または作品のアドレスが無効です 検索に戻ってください", "配信元の順序", "逆順", "キャッシュ結果", "配信元に次のページ情報がありません", "復元は100ページまでです キーワードを絞ってください", "{n} 章", "{n} 秒後に再試行", "{total} 章中 {shown} 章を表示", "前のページの結果を保持しています 今回のリクエストは失敗しました"],
  ru: ["Манга", "Облачный поиск", "Ищите мангу в выбранных источниках и открывайте описание и список глав", "Запрос", "Введите название манги", "Источники поиска", "Поиск", "Отмена", "Повторить", "Назад", "Далее", "Загрузка", "Нет подходящих произведений", "Введите запрос для поиска", "Часть источников ответила", "Ошибка запроса", "Отменено", "Страница {n}", "{n} произведений", "Нет обложки", "Вернуться к поиску", "Описание произведения", "Авторы", "Описание", "Последняя глава", "Выходит", "Завершено", "Приостановлено", "Неизвестно", "Список глав", "Поиск по названиям глав", "Показать ещё", "Полный список", "Список неполный", "Нет глав", "Открыть на сайте источника", "Искать в других источниках", "Читать онлайн", "Книжная полка", "Скачать ZIP", "Введите запрос", "Выберите хотя бы один источник", "Dumanwu требует 2–12 символов Запрос не будет сокращён", "Неверный источник или адрес произведения Вернитесь к поиску", "Порядок источника", "Обратный порядок", "Из кеша", "Источник не указал следующую страницу", "Можно восстановить до 100 страниц Уточните запрос", "{n} глав", "Повтор через {n} сек", "Показано {shown} / {total} глав", "Ниже сохранены результаты предыдущей страницы текущий запрос не выполнен"],
  fr: ["Manga", "Recherche cloud", "Recherchez dans les sources choisies et ouvrez les détails et le catalogue d’un titre", "Mot-clé", "Saisissez un titre de manga", "Sources de recherche", "Rechercher", "Annuler", "Réessayer", "Précédent", "Suivant", "Chargement", "Aucun titre correspondant", "Saisissez un mot-clé", "Certaines sources ont répondu", "Échec de la requête", "Annulé", "Page {n}", "{n} titres", "Sans couverture", "Retour à la recherche", "Détails du titre", "Auteurs", "Résumé", "Dernier chapitre", "En cours", "Terminé", "En pause", "Inconnu", "Catalogue des chapitres", "Rechercher un chapitre", "Afficher plus", "Catalogue complet", "Catalogue incomplet", "Aucun chapitre", "Voir sur le site source", "Rechercher ailleurs", "Lire en ligne", "Bibliothèque", "Télécharger ZIP", "Saisissez un mot-clé", "Choisissez au moins une source", "Dumanwu exige 2–12 caractères Aucune troncature automatique", "Source ou adresse du titre invalide Revenez à la recherche", "Ordre de la source", "Ordre inverse", "Résultat en cache", "La source ne fournit pas de page suivante", "Restauration limitée à 100 pages Affinez le mot-clé", "{n} chapitres", "Réessayer dans {n} s", "{shown} / {total} chapitres affichés", "Les résultats précédents sont conservés ci-dessous cette requête a échoué"],
};
export const mangaCopy = Object.fromEntries(Object.entries(rows).map(([language, values]) => {
  if (values.length !== keys.length) throw new Error(`Incomplete manga translation: ${language}`);
  return [language, Object.fromEntries(keys.map((key, i) => [key, values[i]]))];
})) as Record<Language, Copy>;

const errorRows: Record<Language, readonly string[]> = {
  zh: ["请求超时 请重试", "网络或 TLS 连接失败", "来源拒绝访问", "来源返回 HTTP {status}", "请求过于频繁 请稍后重试", "来源内容无法解析", "漫画节点未配置 请联系管理员", "漫画节点认证失败 请联系管理员", "请求参数无效", "此操作暂不可用", "来源搜索结果的关键词匹配尚未验证", "节点协议不兼容 请联系管理员"],
  "zh-TW": ["請求逾時 請重試", "網路或 TLS 連線失敗", "來源拒絕存取", "來源回傳 HTTP {status}", "請求過於頻繁 請稍後重試", "來源內容無法解析", "漫畫節點未設定 請聯絡管理員", "漫畫節點驗證失敗 請聯絡管理員", "請求參數無效", "此操作暫不可用", "來源搜尋結果的關鍵字匹配尚未驗證", "節點協定不相容 請聯絡管理員"],
  en: ["Request timed out Retry", "Network or TLS connection failed", "The source denied access", "The source returned HTTP {status}", "Too many requests Retry later", "Could not parse the source response", "Manga node is not configured Contact the administrator", "Manga node authentication failed Contact the administrator", "Invalid request parameters", "This operation is unavailable", "Keyword matching for these source results is unverified", "Incompatible node protocol Contact the administrator"],
  ja: ["タイムアウトしました 再試行してください", "ネットワークまたは TLS 接続に失敗しました", "配信元がアクセスを拒否しました", "配信元が HTTP {status} を返しました", "リクエストが多すぎます 後で再試行してください", "配信元の応答を解析できません", "漫画ノードが未設定です 管理者にお問い合わせください", "漫画ノードの認証に失敗しました 管理者にお問い合わせください", "リクエストの指定が無効です", "この操作は利用できません", "検索結果のキーワード一致は未検証です", "ノードのプロトコルが非互換です 管理者にお問い合わせください"],
  ru: ["Время ожидания истекло Повторите запрос", "Ошибка сети или TLS", "Источник отказал в доступе", "Источник вернул HTTP {status}", "Слишком много запросов Повторите позже", "Не удалось разобрать ответ источника", "Узел манги не настроен Обратитесь к администратору", "Ошибка авторизации узла Обратитесь к администратору", "Неверные параметры запроса", "Операция недоступна", "Соответствие результатов ключевому слову не проверено", "Несовместимый протокол узла Обратитесь к администратору"],
  fr: ["Délai dépassé Réessayez", "Échec de connexion réseau ou TLS", "La source a refusé l’accès", "La source a renvoyé HTTP {status}", "Trop de requêtes Réessayez plus tard", "Impossible d’analyser la réponse de la source", "Nœud manga non configuré Contactez l’administrateur", "Échec d’authentification du nœud Contactez l’administrateur", "Paramètres de requête invalides", "Cette opération est indisponible", "La correspondance au mot-clé de ces résultats n’est pas vérifiée", "Protocole du nœud incompatible Contactez l’administrateur"],
};
export function mangaErrorText(error: MangaError, language: Language): string {
  const ui = mangaCopy[language];
  const source = mangaSourceCopy[language];
  const content = mangaLanguageCopy[language];
  if (error.code === "CLOUDFLARE_CHALLENGE") return siteChallengeText[language];
  if (error.code === "SITE_ORIGIN_REJECTED") return siteOriginText[language];
  if (error.code === "SEARCH_CAPTCHA_FAILED") return mangaUnifiedCopy[language].captchaFailed;
  if (error.code === "SEARCH_CAPTCHA_UNAVAILABLE") return mangaUnifiedCopy[language].captchaUnavailable;
  if (error.code === "GEOIP_BLOCKING") return content.regionUnavailable;
  if (error.code === "MAINTENANCE") return content.maintenance;
  if (error.code === "UPSTREAM_ERROR") return content.upstreamError;
  if (error.code === "UPSTREAM_UNAUTHORIZED") return content.unauthorized;
  if (error.code === "CONTENT_LANGUAGE_UNSUPPORTED") return content.unsupportedLanguage;
  if (error.code === "SOURCE_DISABLED") return source.disabledReason;
  if (error.code === "SOURCE_CONFIG_UNAVAILABLE") return source.configUnavailable;
  if (error.code === "UNCONFIGURED") return source.parserUnconfigured;
  if (error.code === "INVALID_IMAGE") return source.invalidImage;
  if (error.code === "INVALID_KEYWORD_LENGTH") return ui.length;
  if (error.code === "CANCELLED") return ui.cancelled;
  if (error.code === "EXPIRED_IMAGE") return mangaReaderCopy[language].expired;
  if (error.code === "IMAGE_TOO_LARGE") return source.imageLimit;
  const index = error.code === "TIMEOUT" ? 0 : error.code === "RATE_LIMITED" ? 4 : error.code === "HTTP_ERROR" ? ([401, 403].includes(error.httpStatus ?? 0) ? 2 : 3) : ["PARSE_FAILED", "INVALID_IMAGE"].includes(error.code) ? 5 : ["NODE_UNCONFIGURED", "UNCONFIGURED"].includes(error.code) ? 6 : error.code === "NODE_UNAUTHORIZED" ? 7 : error.code === "INVALID_REQUEST" ? 8 : error.code === "UNAVAILABLE" ? 9 : error.code === "SEARCH_MATCH_UNVERIFIED" ? 10 : error.code === "PROTOCOL_MISMATCH" ? 11 : 1;
  return errorRows[language][index].replace("{status}", String(error.httpStatus ?? "?"));
}
export function mangaStateText(state: RequestState, language: Language): string {
  const ui = mangaCopy[language];
  const source = mangaSourceCopy[language];
  const states: Record<RequestState, string> = { loading: ui.loading, empty: ui.empty, cancelled: ui.cancelled, unverified: source.unverified, partial: ui.partial, success: source.success, timeout: errorRows[language][0], rate_limited: errorRows[language][4], access_failed: errorRows[language][1], parse_failed: errorRows[language][5], unavailable: errorRows[language][9], unconfigured: source.parserUnconfigured, region_unavailable: mangaLanguageCopy[language].regionUnavailable, maintenance: mangaLanguageCopy[language].maintenance };
  return states[state];
}
export const mangaText = (text: string, values: Record<string, number | string>, language?: Language) => Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, typeof v === "number" && language ? mangaNumber(v, language) : String(v)), text);
