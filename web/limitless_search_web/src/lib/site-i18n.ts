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
  features: {
    title: string;
    cloudTitle: string;
    cloudText: string;
    mangaTitle: string;
    mangaText: string;
    novelTitle: string;
    novelText: string;
    driveTypes: string;
    stackTitle: string;
    communityTitle: string;
    communityText: string;
    suggest: string;
    browseIssues: string;
    repository: string;
  };
  novelDemo: {
    title: string;
    book: string;
    chapters: readonly [string, string, string];
    source: string;
  };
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
    status: string;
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
    features: {
      title: "探索资源", cloudTitle: "网盘聚合搜索", mangaTitle: "多语漫画", novelTitle: "番茄小说",
      cloudText: "输入资源名，按网盘类型查看各个来源的分享链接。",
      mangaText: "按作品名找漫画，选一条线路读下去，把喜欢的作品放进书架。",
      novelText: "用书名、作品链接或 ID 找书，在线读章节，也能导出 EPUB 离线读。",
      driveTypes: "支持的网盘与链接", stackTitle: "搜索背后的技术",
      communityTitle: "下一条搜索建议，来自你", communityText: "想添加一个网盘来源，或让翻页更顺手？到 GitHub 开个 Issue，说说你遇到的场景。",
      suggest: "去 GitHub 提建议", browseIssues: "查看已有建议", repository: "查看源码",
    },
    novelDemo: {
      title: "自选章节预览", book: "关于我转生变成史莱姆这档事",
      chapters: ["序章 · 死亡与转生", "第 1 话 · 测试能力", "第 2 话 · 初次接触"], source: "阅读日文原文",
    },
    footer: {
      status: "网站状态",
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
    features: {
      title: "探索資源", cloudTitle: "網盤聚合搜尋", mangaTitle: "多語漫畫", novelTitle: "番茄小說",
      cloudText: "輸入資源名稱，依網盤類型查看各個來源的分享連結。",
      mangaText: "依作品名稱找漫畫，選一條路線繼續閱讀，把喜歡的作品放進書架。",
      novelText: "用書名、作品連結或 ID 找書，線上閱讀章節，也能匯出 EPUB 離線讀。",
      driveTypes: "支援的網盤與連結", stackTitle: "搜尋背後的技術",
      communityTitle: "下一個搜尋點子，來自你", communityText: "想新增一個網盤來源，或讓翻頁更順手？到 GitHub 開一個 Issue，說說你的使用情境。",
      suggest: "到 GitHub 提建議", browseIssues: "查看已有建議", repository: "查看原始碼",
    },
    novelDemo: {
      title: "自選章節預覽", book: "關於我轉生變成史萊姆這檔事",
      chapters: ["序章 · 死亡與轉生", "第 1 話 · 測試能力", "第 2 話 · 初次接觸"], source: "閱讀日文原文",
    },
    footer: {
      status: "網站狀態",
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
    features: {
      title: "Explore the collection", cloudTitle: "Cloud resources", mangaTitle: "Multilingual manga", novelTitle: "Fanqie novels",
      cloudText: "Look up a file and browse sharing links from different sources, grouped by drive.",
      mangaText: "Find a series, choose a source and save it to your bookshelf for the next chapter.",
      novelText: "Find a book by title, link or ID. Read a chapter online or export an EPUB for later.",
      driveTypes: "Supported drives and links", stackTitle: "How search works",
      communityTitle: "What would make search better?", communityText: "Missing a cloud source, or wishing it were easier to turn the page? Open a GitHub issue and tell us how you use the site.",
      suggest: "Suggest on GitHub", browseIssues: "Browse issues", repository: "View source",
    },
    novelDemo: {
      title: "Chapter range preview", book: "That Time I Got Reincarnated as a Slime",
      chapters: ["Prologue · Death and Reincarnation", "Chapter 1 · Testing My Abilities", "Chapter 2 · First Contact"], source: "Read in Japanese",
    },
    footer: {
      status: "Site status",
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
    features: {
      title: "コンテンツを探す", cloudTitle: "クラウド横断検索", mangaTitle: "多言語の漫画", novelTitle: "番茄小説",
      cloudText: "ファイル名で検索し、複数のサイトの共有リンクをストレージ別に確認できます。",
      mangaText: "作品名で探して配信元を選び、気に入った漫画は本棚に保存できます。",
      novelText: "書名、リンク、作品 ID で探し、オンラインで読むほか、章を EPUB に書き出せます。",
      driveTypes: "対応ストレージとリンク", stackTitle: "検索を支える技術",
      communityTitle: "検索のアイデアをお寄せください", communityText: "検索先を増やしたい、ページをめくりやすくしたい。使っていて気づいたことを GitHub の Issue でお知らせください。",
      suggest: "GitHub で提案する", browseIssues: "既存の提案を見る", repository: "ソースコード",
    },
    novelDemo: {
      title: "選択した章のプレビュー", book: "転生したらスライムだった件",
      chapters: ["序章 · 死亡～そして転生～", "01話 · 何が出来るか検証しよう", "02話 · ファーストコンタクト"], source: "原文を読む",
    },
    footer: {
      status: "稼働状況",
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
    features: {
      title: "Что будем искать?", cloudTitle: "Облачные ресурсы", mangaTitle: "Манга на разных языках", novelTitle: "Романы Fanqie",
      cloudText: "Введите название файла и найдите ссылки из разных источников, сгруппированные по хранилищам.",
      mangaText: "Найдите мангу по названию, выберите источник и сохраните серию на своей полке.",
      novelText: "Ищите книги по названию, ссылке или ID. Читайте главы онлайн или скачивайте их в EPUB.",
      driveTypes: "Хранилища и типы ссылок", stackTitle: "Как устроен поиск",
      communityTitle: "Как улучшить поиск?", communityText: "Не хватает источника или неудобно листать главы? Опишите свой опыт в задаче на GitHub.",
      suggest: "Предложить на GitHub", browseIssues: "Посмотреть предложения", repository: "Исходный код",
    },
    novelDemo: {
      title: "Предпросмотр выбранных глав", book: "О моём перерождении в слизь",
      chapters: ["Пролог · Смерть и перерождение", "Глава 1 · Проверка способностей", "Глава 2 · Первый контакт"], source: "Читать по-японски",
    },
    footer: {
      status: "Статус сайта",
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
    features: {
      title: "Explorer les ressources", cloudTitle: "Fichiers cloud", mangaTitle: "Mangas multilingues", novelTitle: "Romans Fanqie",
      cloudText: "Cherchez un fichier et retrouvez les liens de plusieurs sources, classés par hébergeur.",
      mangaText: "Trouvez une série, choisissez une source et gardez vos mangas dans votre bibliothèque.",
      novelText: "Cherchez par titre, lien ou identifiant. Lisez en ligne ou exportez des chapitres au format EPUB.",
      driveTypes: "Hébergeurs et types de liens", stackTitle: "Les technologies du site",
      communityTitle: "Comment améliorer la recherche ?", communityText: "Il manque une source ou la lecture pourrait être plus pratique ? Ouvrez un ticket sur GitHub pour nous en parler.",
      suggest: "Proposer sur GitHub", browseIssues: "Voir les suggestions", repository: "Voir le code",
    },
    novelDemo: {
      title: "Aperçu des chapitres sélectionnés", book: "Moi, quand je me réincarne en Slime",
      chapters: ["Prologue · Mort et réincarnation", "Chapitre 1 · Tester mes capacités", "Chapitre 2 · Premier contact"], source: "Lire en japonais",
    },
    footer: {
      status: "État du site",
      intro: "Sans publicité à but non lucratif partagé et ouvert La communauté anime Web3 nouvelle génération", categories: "Catégories", explore: "Explorer", about: "À propos", anime: ["Anime chinois", "Anime japonais et coréen", "Anime occidental"],
      invitation: "Obtenir une invitation", terms: "Conditions d’utilisation", privacy: "Politique de confidentialité", aboutUs: "À propos de nous", social: "Réseaux sociaux", star: "Offrez une Star à notre projet", cookies: "Préférences Cookie",
    },
  },
};
