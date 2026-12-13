import type { Language } from "./locale";
export { languageToLocale, type Language } from "./locale";

export const defaultLanguage: Language = "zh";
export const LANGUAGE_STORAGE_KEY = "limitless-search-language";

export const languages: { code: Language; name: string }[] = [
  { code: "zh", name: "简体中文" },
  { code: "zh-TW", name: "繁體中文" },
  { code: "en", name: "English" },
  { code: "ja", name: "日本語" },
  { code: "ru", name: "Русский" },
  { code: "fr", name: "Français" },
];

export const normalizeLanguage = (value?: string | null): Language => {
  if (!value) return defaultLanguage;

  const normalized = value.trim().toLowerCase().replace(/_/g, "-");

  if (normalized === "zh" || normalized.startsWith("zh-cn") || normalized.startsWith("zh-sg") || normalized.startsWith("zh-hans")) {
    return "zh";
  }

  if (normalized.startsWith("zh-tw") || normalized.startsWith("zh-hk") || normalized.startsWith("zh-mo") || normalized.startsWith("zh-hant")) {
    return "zh-TW";
  }

  if (normalized.startsWith("en")) return "en";
  if (normalized.startsWith("ja") || normalized.startsWith("jp")) return "ja";
  if (normalized.startsWith("ru")) return "ru";
  if (normalized.startsWith("fr")) return "fr";

  return defaultLanguage;
};

export const detectPreferredLanguage = (value?: string | string[] | null): Language => {
  if (!value) return defaultLanguage;

  const candidates = (Array.isArray(value) ? value : value.split(","))
    .map((entry) => {
      const [code, quality] = entry.trim().split(";");
      return { code, quality: quality?.startsWith("q=") ? Number(quality.slice(2)) : 1 };
    })
    .filter((entry) => entry.quality > 0)
    .sort((a, b) => b.quality - a.quality);

  for (const candidate of candidates) {
    if (/^(zh|en|ja|jp|ru|fr)(-|$)/i.test(candidate.code)) {
      return normalizeLanguage(candidate.code);
    }
  }

  return defaultLanguage;
};


export const resolveLanguagePreference = (
  explicitLanguage?: string | null,
  savedLanguage?: string | null,
  acceptLanguage?: string | string[] | null,
): Language => {
  if (explicitLanguage) return normalizeLanguage(explicitLanguage);
  if (savedLanguage) return normalizeLanguage(savedLanguage);
  return detectPreferredLanguage(acceptLanguage);
};

type Translations = {
 nav: {
   community: string;
   download: string;
   about: string;
   improveCommunity: string;
 };
 hero: {
   title: string;
 };
 search: {
   placeholder: string;
   cta: string;
   loading: string;
   emptyQuery: string;
   errorGeneric: string;
   resultsCount: string;
   lastUpdated: string;
   noResults: string;
   filterSource: string;
   allSources: string;
   selectSource: string;
   selectDrive: string;
   apply: string;
   cancel: string;
   prevPage: string;
   nextPage: string;
   starCallout: string;
   starCta: string;
   statsPlatformsLabel: string;
   statsIpLabel: string;
   statsCountryLabel: string;
   statsLatencyLabel: string;
   statsNotProvided: string;
   statsMeasuring: string;
   errors: {
     title: string;
     headline: string;
     verificationMissing: string;
     backendUnavailable: string;
     generic: string;
     detailsLabel: string;
     close: string;
   };
   captcha: {
     title: string;
     description: string;
   };
   suggest: {
     modalTitle: string;
     modalDesc: string;
     recommend: string;
     apply: string;
     search: string;
     floatingTitle: string;
     floatingDesc: string;
     loading: string;
     failed: string;
     close: string;
     captchaRequired: string;
   };
 };
 donate: {
   title: string;
   description: string;
   noAds: string;
   poweredBy: string;
   supportedMethods: string;
   networkOnly: string;
   ercTokens: string;
   addressNote: string;
   advantagesTitle: string;
   advantages: string[];
 };
 countdown: {
   launching: string;
   days: string;
   hours: string;
   minutes: string;
   seconds: string;
 };
 drives: {
   title: string;
   baidu: string;
   aliyun: string;
   quark: string;
   tianyi: string;
   pikpak: string;
   pan115: string;
   xunlei: string;
   uc: string;
   yidong: string;
   pan123: string;
   magnet: string;
   ed2k: string;
   google: string;
 };
 about: {
   title: string;
   content: string;
   contact: string;
   license: string;
 };
 footer: {
   terms: string;
   privacy: string;
   security: string;
   regions: string;
   cookies: string;
   doNotShare: string;
   rights: string;
 };
};

const translations: Record<Language, Translations> = {
  zh: {
    nav: {
      community: "社区",
      download: "下载",
      about: "关于我们",
      improveCommunity: "与我们一起完善社区",
    },
    hero: {
      title: "无需登录即可搜索全部动漫资源",
    },
    search: {
      placeholder: "搜索动漫",
      cta: "搜索",
      loading: "正在查找更多资源",
      emptyQuery: "请输入搜索关键词",
      errorGeneric: "搜索失败 请稍后重试",
      resultsCount: "找到 {count} 条结果",
      lastUpdated: "最后更新",
      noResults: "暂无相关结果",
      filterSource: "筛选来源",
      allSources: "全部来源",
      selectSource: "选择来源",
      selectDrive: "全部类型",
      apply: "确认",
      cancel: "取消",
      prevPage: "上一页",
      nextPage: "下一页",
      starCallout: "如果 Limitless Search 对你有帮助 请在 GitHub 上为我们点赞",
      starCta: "在 GitHub 上点赞",
      statsPlatformsLabel: "平台来源",
      statsIpLabel: "请求IP",
      statsCountryLabel: "国家/地区",
      statsLatencyLabel: "搜索延迟",
      statsNotProvided: "未提供",
      statsMeasuring: "测量中",
      errors: {
        title: "搜索异常",
        headline: "暂时无法完成搜索请求",
        verificationMissing: "未检测到人机验证配置 请在后台启用或关闭验证后重试",
        backendUnavailable: "搜索服务暂不可用 请确认后端容器是否已经启动",
        generic: "发生未知错误 请稍后再试",
        detailsLabel: "详细信息",
        close: "我知道了",
      },
      captcha: {
        title: "安全验证",
        description: "请完成人机验证以继续搜索",
      },
      suggest: {
        modalTitle: "没有你想要的资源尝试原版名称",
        modalDesc: "AI 正在为你匹配日文或英文原版名称 点击一键替换后再次搜索",
        recommend: "推荐名称",
        apply: "一键替换",
        search: "重新搜索",
        floatingTitle: "没有想要的结果",
        floatingDesc: "试试原版名称 AI 推荐",
        loading: "AI 正在分析",
        failed: "AI 推荐失败 请稍后重试",
        close: "关闭",
        captchaRequired: "请完成人机验证后再试 AI 推荐",
      },
    },
    donate: {
      title: "赞助 Freeanime.org",
      description: "你的赞助将用于维护搜索服务，让社区继续无广告运行。",
      noAds: "我们不需要商业的广告",
      poweredBy: "Freeanime.org 由 Maishan Inc. 提供技术与资金支持",
      supportedMethods: "赞助方式",
      networkOnly: "仅在 {network} 网络将代币发送到此地址。",
      ercTokens: "存入基于 ERC 的代币。",
      addressNote: "我们会在捐助页面不间断更新捐助名单",
      advantagesTitle: "Freeanime.org 有什么优势",
      advantages: [
        "无广告",
        "多语言支持",
        "GOlang",
        "Next.js",
        "React",
      ],
    },
    countdown: {
      launching: "即将上线",
      days: "天",
      hours: "时",
      minutes: "分",
      seconds: "秒",
    },
    drives: {
      title: "Limitless Search 支持",
      baidu: "百度网盘",
      aliyun: "阿里云盘",
      quark: "夸克网盘",
      tianyi: "天翼云盘",
      pikpak: "PikPak",
      pan115: "115 网盘",
      xunlei: "迅雷网盘",
      uc: "UC 网盘",
      yidong: "移动云盘",
      pan123: "123 网盘",
      magnet: "磁力链接",
      ed2k: "电驴链接",
      google: "谷歌云盘",
    },
    about: {
      title: "关于 Limitless Search",
      content:
        "Maishan Inc. 与 SMV 共同维护 Limitless Search。不用登录，也能在这里找网盘资源、挑一本漫画，或接着读小说。",
      contact: "Limitless Search 由 Maishan Inc. 提供支持",
      license: "Limitless Search 采用 CC BY-NC 4.0 署名-非商业性使用 4.0 国际 许可证",
    },
    footer: {
      terms: "用户协议",
      privacy: "隐私政策",
      security: "安全政策",
      regions: "支持的地区",
      cookies: "管理 Cookies",
      doNotShare: "不分享我的个人信息",
      rights:
        "版权所有 © {year} Maishan Inc. 保留所有权利 Limitless Search",
    },
  },
  "zh-TW": {
    nav: {
      community: "社群",
      download: "下載",
      about: "關於我們",
      improveCommunity: "一起完善社群",
    },
    hero: {
      title: "免登入即可搜尋全部動漫資源",
    },
    search: {
      placeholder: "搜尋動漫",
      cta: "搜尋",
      loading: "正在尋找更多資源",
      emptyQuery: "請輸入搜尋關鍵字",
      errorGeneric: "搜尋失敗 請稍後重試",
      resultsCount: "找到 {count} 筆結果",
      lastUpdated: "最後更新",
      noResults: "暫無相關結果",
      filterSource: "篩選來源",
      allSources: "全部來源",
      selectSource: "選擇來源",
      selectDrive: "全部類型",
      apply: "確認",
      cancel: "取消",
      prevPage: "上一頁",
      nextPage: "下一頁",
      starCallout: "如果 Limitless Search 對你有幫助 請在 GitHub 上給我們一顆星",
      starCta: "在 GitHub 上給星",
      statsPlatformsLabel: "平台來源",
      statsIpLabel: "請求IP",
      statsCountryLabel: "國家/地區",
      statsLatencyLabel: "搜尋延遲",
      statsNotProvided: "未提供",
      statsMeasuring: "測量中",
      errors: {
        title: "搜尋異常",
        headline: "暫時無法完成搜尋請求",
        verificationMissing: "未偵測到人機驗證設定 請在後端啟用或停用驗證後再試",
        backendUnavailable: "搜尋服務暫不可用 請確認後端容器是否已啟動",
        generic: "發生未知錯誤 請稍後重試",
        detailsLabel: "詳細資訊",
        close: "知道了",
      },
      captcha: {
        title: "安全驗證",
        description: "請完成人機驗證以繼續搜尋",
      },
      suggest: {
        modalTitle: "結果不足 試試原版名稱",
        modalDesc: "AI 會推測日文/英文官方名稱 套用後再次搜尋",
        recommend: "推薦名稱",
        apply: "一鍵替換",
        search: "重新搜尋",
        floatingTitle: "找不到想要的",
        floatingDesc: "試試原版名稱 AI",
        loading: "AI 分析中",
        failed: "AI 推薦失敗 稍後再試",
        close: "關閉",
        captchaRequired: "完成人機驗證後再試 AI 推薦",
      },
    },
    donate: {
      title: "贊助 Freeanime.org",
      description: "你的贊助將用於維護搜尋服務，讓社群繼續無廣告營運。",
      noAds: "我們不需要商業的廣告",
      poweredBy: "Freeanime.org 由 Maishan Inc. 提供技術與資金支持",
      supportedMethods: "支援的贊助方式",
      networkOnly: "僅在 {network} 網路將代幣傳送到此地址。",
      ercTokens: "存入基於 ERC 的代幣。",
      addressNote: "我們會在贊助頁面不間斷更新贊助名單",
      advantagesTitle: "Freeanime.org 的優勢",
      advantages: [
        "無廣告",
        "多語言支援",
        "GOlang",
        "Next.js",
        "React",
      ],
    },
    countdown: {
      launching: "即將上線",
      days: "天",
      hours: "時",
      minutes: "分",
      seconds: "秒",
    },
    drives: {
      title: "Limitless Search 支援",
      baidu: "百度網盤",
      aliyun: "阿里雲盤",
      quark: "夸克網盤",
      tianyi: "天翼雲盤",
      pikpak: "PikPak",
      pan115: "115 網盤",
      xunlei: "迅雷網盤",
      uc: "UC 網盤",
      yidong: "移動雲盤",
      pan123: "123 網盤",
      magnet: "磁力連結",
      ed2k: "電驢連結",
      google: "Google 雲端硬碟",
    },
    about: {
      title: "關於 Limitless Search",
      content:
        "Maishan Inc. 與 SMV 共同維護 Limitless Search。不用登入，也能在這裡找網盤資源、挑一本漫畫，或接著閱讀小說。",
      contact: "Limitless Search 由 Maishan Inc. 提供支援",
      license: "Limitless Search 採用 CC BY-NC 4.0 署名-非商業性使用 4.0 國際 許可證",
    },
    footer: {
      terms: "使用者條款",
      privacy: "隱私政策",
      security: "安全政策",
      regions: "支援的地區",
      cookies: "管理 Cookies",
      doNotShare: "不要分享我的個人資訊",
      rights:
        "版權所有 © {year} Maishan Inc. 保留所有權利 Limitless Search",
    },
  },
  en: {
    nav: {
      community: "Community",
      download: "Download",
      about: "About Us",
      improveCommunity: "Help Improve the Community",
    },
    hero: {
      title: "Search all anime resources without login",
    },
    search: {
      placeholder: "Search anime",
      cta: "Search",
      loading: "Searching for more resources",
      emptyQuery: "Please enter a search term",
      errorGeneric: "Search failed please try again later",
      resultsCount: "Found {count} results",
      lastUpdated: "Last updated",
      noResults: "No results found",
      filterSource: "Filter source",
      allSources: "All sources",
      selectSource: "Select source",
      selectDrive: "All Types",
      apply: "Apply",
      cancel: "Cancel",
      prevPage: "Previous",
      nextPage: "Next",
      starCallout: "If Limitless-search helps you please give us a star",
      starCta: "Star on GitHub",
      statsPlatformsLabel: "Platforms",
      statsIpLabel: "Client IP",
      statsCountryLabel: "Country/Region",
      statsLatencyLabel: "Search Latency",
      statsNotProvided: "Not provided",
      statsMeasuring: "Measuring",
      errors: {
        title: "Search issue",
        headline: "Unable to complete the search request",
        verificationMissing:
          "Verification service is not configured Enable or disable it on the backend and try again",
        backendUnavailable:
          "Search service is unreachable Please make sure the backend container is running",
        generic: "An unknown error occurred Please try again later",
        detailsLabel: "Technical details",
        close: "Dismiss",
      },
      captcha: {
        title: "Security Verification",
        description: "Please complete the captcha to continue searching",
      },
      suggest: {
        modalTitle: "Not enough results Try original title",
        modalDesc: "AI can infer Japanese/English official names Apply and search again",
        recommend: "Recommended",
        apply: "Apply",
        search: "Search again",
        floatingTitle: "Missing the title",
        floatingDesc: "Try original name AI",
        loading: "AI thinking",
        failed: "AI suggestion failed retry later",
        close: "Close",
        captchaRequired: "Complete captcha before AI suggestion",
      },
    },
    donate: {
      title: "Donate to Freeanime.org",
      description: "Your support helps maintain the search service and keeps the community free of advertising.",
      noAds: "We don't need commercial advertising",
      poweredBy: "Freeanime.org is powered by Maishan Inc. with technical and financial support",
      supportedMethods: "Supported Donation Methods",
      networkOnly: "Send tokens to this address only on {network}.",
      ercTokens: "Deposit ERC-based tokens.",
      addressNote: "We will continuously update the donation list on the donation page",
      advantagesTitle: "Why Freeanime.org",
      advantages: [
        "No Ads",
        "Multi-language",
        "GOlang",
        "Next.js",
        "React",
      ],
    },
    countdown: {
      launching: "Launching soon",
      days: "Days",
      hours: "Hours",
      minutes: "Minutes",
      seconds: "Seconds",
    },
    drives: {
      title: "Limitless Search supports",
      baidu: "Baidu Netdisk",
      aliyun: "Aliyun Drive",
      quark: "Quark Drive",
      tianyi: "Tianyi Cloud",
      pikpak: "PikPak",
      pan115: "115 Drive",
      xunlei: "Xunlei Drive",
      uc: "UC Drive",
      yidong: "Mobile Cloud",
      pan123: "123 Drive",
      magnet: "Magnet Link",
      ed2k: "eDonkey Link",
      google: "Google Drive",
    },
    about: {
      title: "About Limitless Search",
      content:
        "Maishan Inc. and SMV maintain Limitless Search. Find shared files, pick up a manga series or settle into a novel without signing in.",
      contact: "Limitless Search is powered by Maishan Inc.",
      license: "Limitless Search is licensed under CC BY-NC 4.0 Attribution-NonCommercial 4.0 International",
    },
    footer: {
      terms: "Terms of Use",
      privacy: "Privacy Policy",
      security: "Security Policy",
      regions: "Supported Regions",
      cookies: "Manage Cookies",
      doNotShare: "Do Not Share My Personal Info",
      rights:
        "Copyright © {year} Maishan Inc. All rights reserved Limitless Search",
    },
  },
  ja: {
    nav: {
      community: "コミュニティ",
      download: "ダウンロード",
      about: "私たちについて",
      improveCommunity: "コミュニティ改善に参加",
    },
    hero: {
      title: "ログインなしで全アニメを検索",
    },
    search: {
      placeholder: "アニメを検索",
      cta: "検索",
      loading: "さらにリソースを検索中",
      emptyQuery: "検索キーワードを入力してください",
      errorGeneric: "検索に失敗しました 後でもう一度お試しください",
      resultsCount: "{count} 件見つかりました",
      lastUpdated: "最終更新",
      noResults: "結果がありません",
      filterSource: "ソースを絞り込み",
      allSources: "すべてのソース",
      selectSource: "ソースを選択",
      selectDrive: "すべてのタイプ",
      apply: "決定",
      cancel: "キャンセル",
      prevPage: "前へ",
      nextPage: "次へ",
      starCallout: "Limitless-search が役立ったら スターをお願いします",
      starCta: "GitHub でスターを付ける",
      statsPlatformsLabel: "プラットフォーム数",
      statsIpLabel: "リクエストIP",
      statsCountryLabel: "国/地域",
      statsLatencyLabel: "検索レイテンシ",
      statsNotProvided: "未提供",
      statsMeasuring: "計測中",
      errors: {
        title: "検索エラー",
        headline: "検索リクエストを完了できません",
        verificationMissing:
          "人間認証の設定がありません バックエンドで有効化するか無効化してから再試行してください",
        backendUnavailable:
          "検索サービスに接続できません バックエンドコンテナが起動しているか確認してください",
        generic: "不明なエラーが発生しました 時間を置いて再度お試しください",
        detailsLabel: "詳細",
        close: "閉じる",
      },
      captcha: {
        title: "セキュリティ認証",
        description: "検索を続けるには認証を完了してください",
      },
      suggest: {
        modalTitle: "結果が少ない 原題で検索",
        modalDesc: "AI が日本語/英語の公式名を推測します 適用して再検索",
        recommend: "おすすめ",
        apply: "適用",
        search: "再検索",
        floatingTitle: "欲しい結果がない",
        floatingDesc: "原題を試す AI",
        loading: "AI が分析中",
        failed: "AI 推薦に失敗しました",
        close: "閉じる",
        captchaRequired: "認証後に AI 推薦を再試行してください",
      },
    },
    donate: {
      title: "Freeanime.org に寄付",
      description: "寄付は検索サービスの保守と、広告のないコミュニティの運営に活用します。",
      noAds: "私たちは商業広告を必要としません",
      poweredBy: "Freeanime.org は Maishan Inc. の技術的 資金的支援により運営されています",
      supportedMethods: "対応している寄付方法",
      networkOnly: "このアドレスへのトークン送金には {network} のみを使用してください。",
      ercTokens: "ERC 規格のトークンを入金できます。",
      addressNote: "寄付者リストは寄付ページにて随時更新されます",
      advantagesTitle: "Freeanime.org の強み",
      advantages: [
        "広告なし",
        "多言語対応",
        "GOlang",
        "Next.js",
        "React",
      ],
    },
    countdown: {
      launching: "まもなく公開",
      days: "日",
      hours: "時間",
      minutes: "分",
      seconds: "秒",
    },
    drives: {
      title: "Limitless Search が対応",
      baidu: "Baidu クラウド",
      aliyun: "Aliyun ドライブ",
      quark: "Quark ドライブ",
      tianyi: "Tianyi クラウド",
      pikpak: "PikPak",
      pan115: "115 ドライブ",
      xunlei: "Xunlei ドライブ",
      uc: "UC ドライブ",
      yidong: "China Mobile クラウド",
      pan123: "123 ドライブ",
      magnet: "マグネットリンク",
      ed2k: "eDonkey リンク",
      google: "Google ドライブ",
    },
    about: {
      title: "Limitless Search とは",
      content:
        "Limitless Search は Maishan Inc. と SMV が運営しています。ログインせずに共有ファイルを探したり、漫画や小説を読んだりできます。",
      contact: "Limitless Search は Maishan Inc. の支援により運営されています",
      license: "Limitless Search は CC BY-NC 4.0 表示-非営利 4.0 国際 ライセンスの下で提供されています",
    },
    footer: {
      terms: "利用規約",
      privacy: "プライバシーポリシー",
      security: "セキュリティポリシー",
      regions: "対応地域",
      cookies: "Cookie の管理",
      doNotShare: "個人情報を共有しない",
      rights:
        "© {year} Maishan Inc. 無断転載を禁じます Limitless Search",
    },
  },
  ru: {
    nav: {
      community: "Сообщество",
      download: "Скачать",
      about: "О нас",
      improveCommunity: "Помочь развивать сообщество",
    },
    hero: {
      title: "Ищите все аниме без входа в систему",
    },
    search: {
      placeholder: "Поиск аниме",
      cta: "Искать",
      loading: "Поиск дополнительных ресурсов",
      emptyQuery: "Введите поисковый запрос",
      errorGeneric: "Поиск не удался попробуйте позже",
      resultsCount: "Найдено {count} результатов",
      lastUpdated: "Последнее обновление",
      noResults: "Результатов нет",
      filterSource: "Фильтр по источнику",
      allSources: "Все источники",
      selectSource: "Выбрать источник",
      selectDrive: "Все типы",
      apply: "Применить",
      cancel: "Отмена",
      prevPage: "Назад",
      nextPage: "Вперед",
      starCallout: "Если Limitless-search помогает вам пожалуйста поставьте звезду",
      starCta: "Поставить звезду на GitHub",
      statsPlatformsLabel: "Платформы",
      statsIpLabel: "IP клиента",
      statsCountryLabel: "Страна/регион",
      statsLatencyLabel: "Задержка поиска",
      statsNotProvided: "Не указано",
      statsMeasuring: "Измеряется",
      errors: {
        title: "Проблема с поиском",
        headline: "Не удалось выполнить запрос",
        verificationMissing:
          "Сервис проверки не настроен Включите или отключите его на сервере и повторите попытку",
        backendUnavailable:
          "Поисковый сервис недоступен Убедитесь что контейнер backend запущен",
        generic: "Произошла неизвестная ошибка Повторите попытку позже",
        detailsLabel: "Подробности",
        close: "Закрыть",
      },
      captcha: {
        title: "Проверка безопасности",
        description: "Пожалуйста пройдите проверку чтобы продолжить поиск",
      },
      suggest: {
        modalTitle: "Мало результатов Попробуйте оригинал",
        modalDesc: "ИИ подскажет официальное название на японском/английском Примените и ищите снова",
        recommend: "Рекомендация",
        apply: "Применить",
        search: "Искать снова",
        floatingTitle: "Нет нужного",
        floatingDesc: "Попробуйте оригинальное имя AI",
        loading: "ИИ думает",
        failed: "Сбой ИИ-рекомендации",
        close: "Закрыть",
        captchaRequired: "Пройдите капчу перед ИИ-рекомендацией",
      },
    },
    donate: {
      title: "Пожертвовать Freeanime.org",
      description: "Ваша поддержка помогает обслуживать поиск и сохранять сообщество свободным от рекламы.",
      noAds: "Нам не нужна коммерческая реклама",
      poweredBy: "Freeanime.org работает при технической и финансовой поддержке Maishan Inc.",
      supportedMethods: "Поддерживаемые способы пожертвования",
      networkOnly: "Отправляйте токены на этот адрес только в сети {network}.",
      ercTokens: "Для пополнения используйте токены стандарта ERC.",
      addressNote: "Мы будем постоянно обновлять список пожертвований на странице пожертвований",
      advantagesTitle: "Преимущества Freeanime.org",
      advantages: [
        "Без рекламы",
        "Мультиязычность",
        "GOlang",
        "Next.js",
        "React",
      ],
    },
    countdown: {
      launching: "Скоро запуск",
      days: "Дней",
      hours: "Часов",
      minutes: "Минут",
      seconds: "Секунд",
    },
    drives: {
      title: "Limitless Search поддерживает",
      baidu: "Облако Baidu",
      aliyun: "Диск Aliyun",
      quark: "Диск Quark",
      tianyi: "Облако Tianyi",
      pikpak: "PikPak",
      pan115: "Диск 115",
      xunlei: "Диск Xunlei",
      uc: "Диск UC",
      yidong: "Облако China Mobile",
      pan123: "Диск 123",
      magnet: "Магнет-ссылка",
      ed2k: "Ссылка eDonkey",
      google: "Google Диск",
    },
    about: {
      title: "О Limitless Search",
      content:
        "Limitless Search поддерживают Maishan Inc. и SMV. Здесь можно без регистрации найти файлы в облаке, выбрать мангу или вернуться к чтению романа.",
      contact: "Limitless Search работает при поддержке Maishan Inc.",
      license: "Limitless Search распространяется по лицензии CC BY-NC 4.0 С указанием авторства Некоммерческая 4.0 Международная",
    },
    footer: {
      terms: "Условия использования",
      privacy: "Политика конфиденциальности",
      security: "Политика безопасности",
      regions: "Поддерживаемые регионы",
      cookies: "Управление Cookies",
      doNotShare: "Не передавать мои персональные данные",
      rights:
        "© {year} Maishan Inc. Все права защищены Limitless Search",
    },
  },
  fr: {
    nav: {
      community: "Communauté",
      download: "Télécharger",
      about: "À propos",
      improveCommunity: "Améliorer la communauté avec nous",
    },
    hero: {
      title: "Recherchez tous les animés sans connexion",
    },
    search: {
      placeholder: "Rechercher un animé",
      cta: "Rechercher",
      loading: "Recherche de nouvelles ressources",
      emptyQuery: "Veuillez saisir un terme de recherche",
      errorGeneric: "Échec de la recherche réessayez plus tard",
      resultsCount: "{count} résultats trouvés",
      lastUpdated: "Dernière mise à jour",
      noResults: "Aucun résultat",
      filterSource: "Filtrer par source",
      allSources: "Toutes les sources",
      selectSource: "Choisir une source",
      selectDrive: "Tous les types",
      apply: "Valider",
      cancel: "Annuler",
      prevPage: "Précédent",
      nextPage: "Suivant",
      starCallout: "Si Limitless-search vous aide merci de nous donner une étoile",
      starCta: "Ajouter une étoile sur GitHub",
      statsPlatformsLabel: "Plateformes",
      statsIpLabel: "IP de la requête",
      statsCountryLabel: "Pays/Région",
      statsLatencyLabel: "Latence de recherche",
      statsNotProvided: "Non fourni",
      statsMeasuring: "Mesure en cours",
      errors: {
        title: "Problème de recherche",
        headline: "Impossible de terminer la recherche",
        verificationMissing:
          "Le service de vérification n'est pas configuré Activez-le ou désactivez-le côté backend puis réessayez",
        backendUnavailable:
          "Le service de recherche est indisponible Vérifiez que le conteneur backend est en cours d'exécution",
        generic: "Une erreur inconnue s’est produite Veuillez réessayer plus tard",
        detailsLabel: "Détails techniques",
        close: "Fermer",
      },
      captcha: {
        title: "Vérification de sécurité",
        description: "Veuillez compléter le captcha pour continuer la recherche",
      },
      suggest: {
        modalTitle: "Pas assez de résultats Essaye le titre original",
        modalDesc: "L’IA peut deviner le nom officiel japonais/anglais Appliquez puis relancez la recherche",
        recommend: "Recommandation",
        apply: "Appliquer",
        search: "Relancer",
        floatingTitle: "Rien de trouvé",
        floatingDesc: "Essayer le nom original IA",
        loading: "IA en réflexion",
        failed: "Suggestion IA échouée",
        close: "Fermer",
        captchaRequired: "Validez le captcha avant l’IA",
      },
    },
    donate: {
      title: "Faire un don à Freeanime.org",
      description: "Vos dons financent la maintenance du service de recherche et permettent à la communauté de vivre sans publicité.",
      noAds: "Nous n'avons pas besoin de publicité commerciale",
      poweredBy: "Freeanime.org est soutenu par Maishan Inc. avec un support technique et financier",
      supportedMethods: "Méthodes de don prises en charge",
      networkOnly: "Envoyez des jetons à cette adresse uniquement sur le réseau {network}.",
      ercTokens: "Déposez des jetons conformes à la norme ERC.",
      addressNote: "Nous mettrons continuellement à jour la liste des dons sur la page de dons",
      advantagesTitle: "Les atouts de Freeanime.org",
      advantages: [
        "Sans publicité",
        "Multilingue",
        "GOlang",
        "Next.js",
        "React",
      ],
    },
    countdown: {
      launching: "Bientôt disponible",
      days: "Jours",
      hours: "Heures",
      minutes: "Minutes",
      seconds: "Secondes",
    },
    drives: {
      title: "Limitless Search prend en charge",
      baidu: "Stockage Baidu",
      aliyun: "Stockage Aliyun",
      quark: "Stockage Quark",
      tianyi: "Stockage Tianyi",
      pikpak: "PikPak",
      pan115: "Stockage 115",
      xunlei: "Stockage Xunlei",
      uc: "Stockage UC",
      yidong: "Stockage China Mobile",
      pan123: "Stockage 123",
      magnet: "Lien Magnet",
      ed2k: "Lien eDonkey",
      google: "Google Drive",
    },
    about: {
      title: "À propos de Limitless Search",
      content:
        "Maishan Inc. et SMV maintiennent Limitless Search. Sans vous connecter, retrouvez un fichier partagé, choisissez un manga ou reprenez la lecture d’un roman.",
      contact: "Limitless Search est soutenu par Maishan Inc.",
      license: "Limitless Search est sous licence CC BY-NC 4.0 Attribution-Pas d'Utilisation Commerciale 4.0 International",
    },
    footer: {
      terms: "Conditions d'utilisation",
      privacy: "Politique de confidentialité",
      security: "Politique de sécurité",
      regions: "Régions prises en charge",
      cookies: "Gérer les cookies",
      doNotShare: "Ne pas partager mes informations personnelles",
      rights:
        "© {year} Maishan Inc. Tous droits réservés Limitless Search",
    },
  },
};

export const getTranslations = (language: Language) => translations[language];

export { useLanguage } from "@/components/language-provider";
