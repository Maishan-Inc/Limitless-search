import type { Language } from "../locale";

const zh = {
  detail: "书籍详情", fontSize: "正文字号", progress: "本章进度",
  name: "番茄小说", placeholder: "输入书名、番茄作品链接或作品 ID", results: "小说搜索结果", back: "返回搜索",
  empty: "公开索引中没有找到作品。也可以粘贴番茄作品链接或作品 ID。", loading: "正在加载…",
  error: "暂时无法读取，请重试。", retry: "重试", catalog: "章节目录", preview: "阅读正文", excerpt: "官网试读片段",
  disabled: "管理员已关闭番茄小说渠道。", officialSource: "当前使用官网公开正文，部分章节仅提供试读。", fullTextSource: "已配置全文服务，正文与下载均使用此服务。", 
  unavailable: "未开放", previous: "上一章", next: "下一章", download: "下载 EPUB", range: "下载范围",
  current: "当前章节", custom: "自选章节范围", all: "全书可读章节", from: "起始章序", to: "结束章序", cancel: "取消",
  note: "导出所选范围的可读正文；试读片段会标记，未开放章节会跳过。",  done: "已生成 EPUB", locked: "所选范围内暂未开放的章节",
};
type Copy = Record<keyof typeof zh, string>;
export const novelCopy: Record<Language, Copy> = {
  zh, "zh-TW": {
    detail: "書籍詳情", fontSize: "正文字級", progress: "本章進度",
    name: "番茄小說", placeholder: "輸入書名、番茄作品連結或作品 ID", results: "小說搜尋結果", back: "返回搜尋",
    empty: "公開索引中找不到作品。也可以貼上番茄作品連結或作品 ID。", loading: "載入中…", error: "暫時無法讀取，請重試。", retry: "重試",
    disabled: "管理員已關閉番茄小說渠道。", officialSource: "目前使用官網公開正文，部分章節僅提供試讀。", fullTextSource: "已設定全文服務，正文與下載均使用此服務。",
    catalog: "章節目錄", preview: "閱讀正文", excerpt: "官網試讀片段", unavailable: "未開放", previous: "上一章", next: "下一章",
    download: "下載 EPUB", range: "下載範圍", current: "目前章節", custom: "自選章節範圍", all: "全書可讀章節", from: "起始章序", to: "結束章序",
    cancel: "取消", note: "匯出所選範圍的公開正文，試讀片段會在檔案內標記。", done: "已產生 EPUB", locked: "所選範圍內暫未開放的章節",
  },
  en: {
    detail: "Book details", fontSize: "Text size", progress: "Chapter progress",
    name: "Fanqie novels", placeholder: "Book title, Fanqie link or book ID", results: "Novel results", back: "Back to search",
    empty: "No indexed books found. Try a Fanqie book link or ID.", loading: "Loading…", error: "Couldn’t load this content. Try again.", retry: "Retry",
    disabled: "The administrator has disabled Fanqie novels.", officialSource: "Using official public text; some chapters contain excerpts only.", fullTextSource: "A full-text service is configured for reading and downloads.",
    catalog: "Chapters", preview: "Read chapter", excerpt: "Official excerpt", unavailable: "Unavailable", previous: "Previous chapter", next: "Next chapter",
    download: "Download EPUB", range: "Download selection", current: "Current chapter", custom: "Chapter range", all: "All available chapters",
    from: "First chapter number", to: "Last chapter number", cancel: "Cancel", note: "Exports public text. Excerpts are marked in the file.", done: "EPUB created", locked: "Unavailable chapters in selection",
  },
  ja: {
    detail: "作品詳細", fontSize: "文字サイズ", progress: "章の進捗",
    name: "番茄小説", placeholder: "書名、番茄の作品リンクまたは作品 ID", results: "小説の検索結果", back: "検索に戻る",
    empty: "公開索引に作品がありません。番茄の作品リンクまたは ID も使えます。", loading: "読み込み中…", error: "読み込めません。もう一度お試しください。", retry: "再試行",
    disabled: "管理者が番茄小説を無効にしています。", officialSource: "公式公開本文を使用しています。一部の章は試し読みのみです。", fullTextSource: "本文の閲覧とダウンロードに全文サービスを使用します。",
    catalog: "目次", preview: "本文を読む", excerpt: "公式試し読み", unavailable: "非公開", previous: "前の章", next: "次の章",
    download: "EPUB をダウンロード", range: "ダウンロード範囲", current: "現在の章", custom: "章の範囲を指定", all: "公開中のすべての章",
    from: "開始章番号", to: "終了章番号", cancel: "キャンセル", note: "公開本文を保存します。試し読みの章にはファイル内に表示が付きます。", done: "EPUB を作成しました", locked: "選択範囲内の非公開の章",
  },
  fr: {
    detail: "Fiche du livre", fontSize: "Taille du texte", progress: "Progression du chapitre",
    name: "Romans Fanqie", placeholder: "Titre, lien Fanqie ou identifiant du livre", results: "Romans trouvés", back: "Retour à la recherche",
    empty: "Aucun livre indexé. Essayez un lien Fanqie ou un identifiant.", loading: "Chargement…", error: "Lecture impossible. Réessayez.", retry: "Réessayer",
    disabled: "L’administrateur a désactivé les romans Fanqie.", officialSource: "Texte public officiel ; certains chapitres sont des extraits.", fullTextSource: "Un service de texte intégral est configuré pour la lecture et le téléchargement.",
    catalog: "Chapitres", preview: "Lire le chapitre", excerpt: "Extrait officiel", unavailable: "Indisponible", previous: "Chapitre précédent", next: "Chapitre suivant",
    download: "Télécharger en EPUB", range: "Chapitres à télécharger", current: "Chapitre actuel", custom: "Plage de chapitres", all: "Tous les chapitres disponibles",
    from: "Premier numéro", to: "Dernier numéro", cancel: "Annuler", note: "Le fichier contient le texte public et signale les extraits.", done: "EPUB créé", locked: "Chapitres indisponibles dans la sélection",
  },
  ru: {
    detail: "О книге", fontSize: "Размер шрифта", progress: "Прогресс главы",
    name: "Романы Fanqie", placeholder: "Название, ссылка Fanqie или ID книги", results: "Найденные романы", back: "К поиску",
    empty: "В индексе нет книг. Введите ссылку Fanqie или ID книги.", loading: "Загрузка…", error: "Не удалось загрузить. Повторите попытку.", retry: "Повторить",
    disabled: "Администратор отключил романы Fanqie.", officialSource: "Используется официальный общедоступный текст; часть глав содержит только отрывки.", fullTextSource: "Для чтения и загрузки настроен сервис полного текста.",
    catalog: "Оглавление", preview: "Читать главу", excerpt: "Официальный отрывок", unavailable: "Недоступно", previous: "Предыдущая глава", next: "Следующая глава",
    download: "Скачать EPUB", range: "Выбор глав", current: "Текущая глава", custom: "Диапазон глав", all: "Все доступные главы",
    from: "Номер первой главы", to: "Номер последней главы", cancel: "Отмена", note: "Экспортируется общедоступный текст. Отрывки отмечены в файле.", done: "EPUB создан", locked: "Недоступные главы в выбранном диапазоне",
  },
};
