import { languageToLocale, type Language } from "@/lib/i18n";

type PublicCopy = {
  rankings: string;
  language: string;
  lightMode: string;
  darkMode: string;
  openMenu: string;
  closeMenu: string;
  copyAddress: string;
  copiedAddress: string;
  githubRepository: string;
  untitled: string;
  link: string;
  expandAi: string;
  missingCaptcha: string;
  captchaFailed: string;
  captchaRequired: string;
  page: string;
  rankingBadge: string;
  searchDescription: string;
};

export const publicCopy: Record<Language, PublicCopy> = {
  zh: {
    rankings: "排行榜", language: "选择语言", lightMode: "浅色模式", darkMode: "深色模式",
    openMenu: "打开菜单", closeMenu: "关闭菜单", copyAddress: "复制捐助地址", copiedAddress: "地址已复制",
    githubRepository: "查看 GitHub 仓库", untitled: "未命名资源", link: "链接", expandAi: "展开 AI 推荐",
    missingCaptcha: "未配置 {provider} 站点密钥 请联系管理员", captchaFailed: "人机验证失败 请重新验证后再试", captchaRequired: "请先完成人机验证", page: "第 {page} 页", rankingBadge: "AI 排行榜",
    searchDescription: "搜索与 {query} 相关的动漫及网盘资源 无需登录",
  },
  "zh-TW": {
    rankings: "排行榜", language: "選擇語言", lightMode: "淺色模式", darkMode: "深色模式",
    openMenu: "開啟選單", closeMenu: "關閉選單", copyAddress: "複製捐助地址", copiedAddress: "地址已複製",
    githubRepository: "查看 GitHub 儲存庫", untitled: "未命名資源", link: "連結", expandAi: "展開 AI 推薦",
    missingCaptcha: "未設定 {provider} 網站金鑰 請聯絡管理員", captchaFailed: "人機驗證失敗 請重新驗證後再試", captchaRequired: "請先完成人機驗證", page: "第 {page} 頁", rankingBadge: "AI 排行榜",
    searchDescription: "搜尋與 {query} 相關的動漫及雲端資源 無需登入",
  },
  en: {
    rankings: "Rankings", language: "Choose language", lightMode: "Light mode", darkMode: "Dark mode",
    openMenu: "Open menu", closeMenu: "Close menu", copyAddress: "Copy donation address", copiedAddress: "Address copied",
    githubRepository: "View GitHub repository", untitled: "Untitled resource", link: "Link", expandAi: "Expand AI suggestions",
    missingCaptcha: "The {provider} site key is missing Please contact the administrator", captchaFailed: "Verification failed Complete the captcha again and retry", captchaRequired: "Please complete the captcha first", page: "Page {page}", rankingBadge: "AI rankings",
    searchDescription: "Search anime and cloud resources related to {query} without signing in",
  },
  ja: {
    rankings: "ランキング", language: "言語を選択", lightMode: "ライトモード", darkMode: "ダークモード",
    openMenu: "メニューを開く", closeMenu: "メニューを閉じる", copyAddress: "寄付先アドレスをコピー", copiedAddress: "アドレスをコピーしました",
    githubRepository: "GitHub リポジトリを見る", untitled: "無題のリソース", link: "リンク", expandAi: "AI の候補を開く",
    missingCaptcha: "{provider} のサイトキーが設定されていません 管理者にお問い合わせください", captchaFailed: "認証に失敗しました もう一度認証してお試しください", captchaRequired: "先に人間認証を完了してください", page: "{page} ページ", rankingBadge: "AI ランキング",
    searchDescription: "{query} に関連するアニメやクラウドリソースをログイン不要で検索",
  },
  ru: {
    rankings: "Рейтинги", language: "Выбрать язык", lightMode: "Светлая тема", darkMode: "Тёмная тема",
    openMenu: "Открыть меню", closeMenu: "Закрыть меню", copyAddress: "Скопировать адрес для пожертвований", copiedAddress: "Адрес скопирован",
    githubRepository: "Открыть репозиторий GitHub", untitled: "Ресурс без названия", link: "Ссылка", expandAi: "Развернуть рекомендации ИИ",
    missingCaptcha: "Ключ сайта {provider} не настроен Обратитесь к администратору", captchaFailed: "Проверка не пройдена Пройдите капчу ещё раз и повторите попытку", captchaRequired: "Сначала пройдите капчу", page: "Страница {page}", rankingBadge: "Рейтинги ИИ",
    searchDescription: "Поиск аниме и облачных ресурсов по запросу {query} без входа в аккаунт",
  },
  fr: {
    rankings: "Classements", language: "Choisir la langue", lightMode: "Thème clair", darkMode: "Thème sombre",
    openMenu: "Ouvrir le menu", closeMenu: "Fermer le menu", copyAddress: "Copier l’adresse de don", copiedAddress: "Adresse copiée",
    githubRepository: "Voir le dépôt GitHub", untitled: "Ressource sans titre", link: "Lien", expandAi: "Afficher les suggestions de l’IA",
    missingCaptcha: "La clé de site {provider} n’est pas configurée Contactez l’administrateur", captchaFailed: "La vérification a échoué Validez à nouveau le captcha et réessayez", captchaRequired: "Veuillez d’abord valider le captcha", page: "Page {page}", rankingBadge: "Classements IA",
    searchDescription: "Recherchez des animés et des ressources cloud liés à {query} sans connexion",
  },
};

export const getPublicCopy = (language: Language) => publicCopy[language];

export const formatRegion = (value: string | undefined, language: Language, fallback: string) => {
  if (!value || /^(unknown|xx|t1)$/i.test(value)) return fallback;
  if (!/^[a-z]{2}$/i.test(value)) return value;
  return new Intl.DisplayNames([languageToLocale(language)], { type: "region" }).of(value.toUpperCase()) || fallback;
};
