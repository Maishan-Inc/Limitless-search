import type { Language } from "./locale";

interface SiteCopy {
  home: string;
  title: string;
  intro: string;
  type: string;
  cloud: string;
  manga: string;
  filters: string;
  results: string;
  chapter: string;
  updatedTo: string;
  supportedLanguages: string;
  bookshelf: string;
  novelIntro: string;
  footer: {
    intro: string;
    categories: string;
    explore: string;
    about: string;
    anime: readonly [string, string, string];
    invitation: string;
    terms: string;
    privacy: string;
    aboutUs: string;
    social: string;
    star: string;
    cookies: string;
  };
}

export const siteCopy: Record<Language, SiteCopy> = {
  zh: {
    home: "首页", title: "无限搜索 随心阅读", intro: "一站搜索网盘资源、多语漫画与番茄小说 找到想看的 接着读",
    type: "搜索类型", cloud: "网盘搜索", manga: "漫画", filters: "显示与排序", results: "漫画搜索结果",
    chapter: "更新至第{n}话", updatedTo: "更新至{chapter}",
    supportedLanguages: "支持的语言",
    bookshelf: "打开我的书架",
    novelIntro: "按书名、作品链接或 ID 查找小说，选取章节导出 EPUB。",
    footer: {
      intro: "无广告 非盈利 共享开放 Web3新一代动漫社区", categories: "分类", explore: "探索", about: "关于", anime: ["中国动漫", "日韩动漫", "欧美动漫"],
      invitation: "获取邀请码", terms: "使用条款", privacy: "隐私政策", aboutUs: "关于我们", social: "社交媒体", star: "给我们的项目一个 Star 吧", cookies: "Cookie 首选项",
    },
  },
  "zh-TW": {
    home: "首頁", title: "無限搜尋 隨心閱讀", intro: "一站搜尋網盤資源、多語漫畫與番茄小說 找到想看的 接著讀",
    type: "搜尋類型", cloud: "網盤搜尋", manga: "漫畫", filters: "顯示與排序", results: "漫畫搜尋結果",
    chapter: "更新至第{n}話", updatedTo: "更新至{chapter}",
    supportedLanguages: "支援的語言",
    bookshelf: "打開我的書架",
    novelIntro: "依書名、作品連結或 ID 尋找小說，選取章節匯出 EPUB。",
    footer: {
      intro: "無廣告 非營利 共享開放 Web3新一代動漫社群", categories: "分類", explore: "探索", about: "關於", anime: ["中國動漫", "日韓動漫", "歐美動漫"],
      invitation: "取得邀請碼", terms: "使用條款", privacy: "隱私政策", aboutUs: "關於我們", social: "社群媒體", star: "給我們的專案一個 Star 吧", cookies: "Cookie 偏好設定",
    },
  },
  en: {
    home: "Home", title: "Search freely Keep reading", intro: "Find cloud resources, multilingual manga and Fanqie novels then pick up a story",
    type: "Search type", cloud: "Cloud", manga: "Manga", filters: "View and sort", results: "Manga search results",
    chapter: "Updated to chapter {n}", updatedTo: "Updated to {chapter}",
    supportedLanguages: "Supported languages",
    bookshelf: "Open my bookshelf",
    novelIntro: "Find novels by title, link or book ID and export selected chapters as an EPUB.",
    footer: {
      intro: "Ad-free nonprofit shared and open The next generation of Web3 anime community", categories: "Categories", explore: "Explore", about: "About", anime: ["Chinese anime", "Japanese & Korean anime", "Western anime"],
      invitation: "Get an invitation code", terms: "Terms of Use", privacy: "Privacy Policy", aboutUs: "About Us", social: "Social media", star: "Give our project a Star", cookies: "Cookie preferences",
    },
  },
  ja: {
    home: "ホーム", title: "自由に検索 読書の続きを", intro: "クラウドの資料、多言語の漫画、番茄小説を検索して 気になる物語を読み始めましょう",
    type: "検索の種類", cloud: "クラウド", manga: "漫画", filters: "表示と並べ替え", results: "漫画の検索結果",
    chapter: "第{n}話まで更新", updatedTo: "{chapter}まで更新",
    supportedLanguages: "対応言語",
    bookshelf: "自分の本棚を開く",
    novelIntro: "書名・リンク・作品 ID で探し、選んだ章を EPUB に書き出せます。",
    footer: {
      intro: "広告なし 非営利 共有と開放 Web3新世代のアニメコミュニティ", categories: "カテゴリ", explore: "探索", about: "私たちについて", anime: ["中国アニメ", "日本 韓国アニメ", "欧米アニメ"],
      invitation: "招待コードを取得", terms: "利用規約", privacy: "プライバシーポリシー", aboutUs: "私たちについて", social: "ソーシャルメディア", star: "プロジェクトに Star をお願いします", cookies: "Cookie 設定",
    },
  },
  ru: {
    home: "Главная", title: "Свободный поиск Чтение без пауз", intro: "Находите облачные ресурсы, мангу на разных языках и романы Fanqie и открывайте новую историю",
    type: "Тип поиска", cloud: "Облако", manga: "Манга", filters: "Вид и сортировка", results: "Результаты поиска манги",
    chapter: "Обновлено до главы {n}", updatedTo: "Обновлено до {chapter}",
    supportedLanguages: "Поддерживаемые языки",
    bookshelf: "Открыть мою полку",
    novelIntro: "Найдите книгу по названию, ссылке или ID и сохраните выбранные главы в EPUB.",
    footer: {
      intro: "Без рекламы некоммерческое общее и открытое сообщество аниме нового поколения Web3", categories: "Категории", explore: "Откройте новое", about: "О нас", anime: ["Китайское аниме", "Японское и корейское аниме", "Западное аниме"],
      invitation: "Получить приглашение", terms: "Условия использования", privacy: "Политика конфиденциальности", aboutUs: "О нас", social: "Социальные сети", star: "Поставьте проекту Star", cookies: "Настройки Cookie",
    },
  },
  fr: {
    home: "Accueil", title: "Cherchez librement Lisez la suite", intro: "Trouvez des ressources cloud, des mangas multilingues et des romans Fanqie puis ouvrez une nouvelle histoire",
    type: "Type de recherche", cloud: "Cloud", manga: "Manga", filters: "Affichage et tri", results: "Résultats manga",
    chapter: "Mis à jour jusqu’au chapitre {n}", updatedTo: "Mis à jour jusqu’à {chapter}",
    supportedLanguages: "Langues prises en charge",
    bookshelf: "Ouvrir ma bibliothèque",
    novelIntro: "Recherchez un roman par titre, lien ou identifiant et exportez les chapitres de votre choix en EPUB.",
    footer: {
      intro: "Sans publicité à but non lucratif partagé et ouvert La communauté anime Web3 nouvelle génération", categories: "Catégories", explore: "Explorer", about: "À propos", anime: ["Anime chinois", "Anime japonais et coréen", "Anime occidental"],
      invitation: "Obtenir une invitation", terms: "Conditions d’utilisation", privacy: "Politique de confidentialité", aboutUs: "À propos de nous", social: "Réseaux sociaux", star: "Offrez une Star à notre projet", cookies: "Préférences Cookie",
    },
  },
};
