import { siteChallengeText, siteOriginText } from "./site-api";
import type { Language } from "@/lib/i18n";

const english = {
  console: "Administration",
  welcome: "Welcome back.",
  setupTitle: "Create your administrator account.",
  description: "Manage your search experience, rankings, and site settings in one place.",
  setupDescription: "Create the first account to start managing your site.",
  signIn: "Sign in",
  create: "Create account",
  signingIn: "Signing in…",
  creating: "Creating account…",
  email: "Administrator email",
  password: "Password",
  confirm: "Confirm password",
  passwordPlaceholder: "Enter your password",
  confirmPlaceholder: "Enter your password again",
  backHome: "Back to website",
  language: "Language",
  secure: "Secure administrator access",
  secureDescription: "Use your administrator account to continue.",
  captcha: "Security verification",
  captchaNone: "No verification required",
  captchaEnabled: "Complete the verification below to continue.",
  captchaMissing: "Verification is unavailable. Ask the site administrator to check the verification settings.",
  captchaLoading: "Waiting for verification…",
  private: "Your workspace, under control.",
  featureSettings: "Site configuration",
  featureSettingsDetail: "Fine-tune search, AI, and verification.",
  featureRankings: "Ranking management",
  featureRankingsDetail: "Review drafts and publish with confidence.",
  featureLanguages: "Six languages, one workspace",
  featureLanguagesDetail: "Your language preference follows you across the site.",
  errors: {
    challenge: siteChallengeText.en,
    origin: siteOriginText.en,
    required: "Enter your email and password.",
    invalidEmail: "Enter a valid email address.",
    repeat: "Confirm your password.",
    mismatch: "The passwords do not match.",
    password: "Use a password with at least 8 characters.",
    invalid: "The email or password is incorrect.",
    captcha: "Complete security verification first.",
    captchaFailed: "Verification failed or expired. Please try again.",
    captchaLoad: "Unable to load verification. Refresh the page and try again.",
    captchaConfig: "Verification is not configured correctly. Contact the site administrator.",
    initialized: "The site is already initialized. Please sign in.",
    setupRequired: "Complete the installation before signing in.",
    license: "Read and accept the license to continue.",
    path: "Use letters, numbers, /, - or _ for the administrator path.",
    reservedPath: "This path is reserved. Choose another administrator path.",
    unauthorized: "Your session has expired. Sign in again.",
    network: "Unable to connect. Check your connection and try again.",
    failed: "The request could not be completed. Please try again.",
  },
};

type AuthCopy = { [K in keyof typeof english]: K extends "errors" ? Record<keyof typeof english.errors, string> : string };

export const adminAuthCopy: Record<Language, AuthCopy> = {
  en: english,
  zh: {
    console: "管理控制台", welcome: "欢迎回来。", setupTitle: "创建管理员账号。", description: "在这里管理搜索体验、排行榜与站点设置。", setupDescription: "创建首个账号，开始管理你的站点。", signIn: "登录", create: "创建账号", signingIn: "正在登录…", creating: "正在创建账号…", email: "管理员邮箱", password: "密码", confirm: "确认密码", passwordPlaceholder: "输入密码", confirmPlaceholder: "再次输入密码", backHome: "返回网站", language: "语言", secure: "管理员安全访问", secureDescription: "使用管理员账号登录以继续。", captcha: "安全验证", captchaNone: "无需人机验证", captchaEnabled: "请完成下方验证后继续。", captchaMissing: "验证暂不可用，请联系站点管理员检查验证设置。", captchaLoading: "等待完成验证…", private: "掌握站点的每一处。", featureSettings: "站点配置", featureSettingsDetail: "灵活调整搜索、AI 与人机验证。", featureRankings: "排行榜管理", featureRankingsDetail: "审核草稿，确认后发布。", featureLanguages: "六种语言，同一个工作空间", featureLanguagesDetail: "全站沿用你的语言偏好。",
    errors: { challenge: siteChallengeText["zh"], origin: siteOriginText["zh"], required: "请输入邮箱和密码。", invalidEmail: "请输入有效的邮箱地址。", repeat: "请确认密码。", mismatch: "两次输入的密码不一致。", password: "密码至少需要 8 个字符。", invalid: "邮箱或密码不正确。", captcha: "请先完成安全验证。", captchaFailed: "验证失败或已过期，请重试。", captchaLoad: "无法加载验证，请刷新页面后重试。", captchaConfig: "验证配置不完整，请联系站点管理员。", initialized: "站点已经初始化，请直接登录。", setupRequired: "请先完成安装，再登录后台。", license: "请阅读并同意协议后继续。", path: "后台路径只能包含字母、数字、/、- 或 _。", reservedPath: "此路径为系统保留路径，请使用其他后台路径。", unauthorized: "登录状态已过期，请重新登录。", network: "无法连接，请检查网络后重试。", failed: "无法完成请求，请稍后重试。" },
  },
  "zh-TW": {
    console: "管理控制台", welcome: "歡迎回來。", setupTitle: "建立管理員帳號。", description: "在這裡管理搜尋體驗、排行榜與網站設定。", setupDescription: "建立第一個帳號，開始管理你的網站。", signIn: "登入", create: "建立帳號", signingIn: "正在登入…", creating: "正在建立帳號…", email: "管理員電子郵件", password: "密碼", confirm: "確認密碼", passwordPlaceholder: "輸入密碼", confirmPlaceholder: "再次輸入密碼", backHome: "返回網站", language: "語言", secure: "管理員安全存取", secureDescription: "使用管理員帳號登入以繼續。", captcha: "安全驗證", captchaNone: "無需人機驗證", captchaEnabled: "請完成下方驗證後繼續。", captchaMissing: "驗證暫時無法使用，請聯絡網站管理員檢查驗證設定。", captchaLoading: "等待完成驗證…", private: "掌握網站的每一處。", featureSettings: "網站設定", featureSettingsDetail: "靈活調整搜尋、AI 與人機驗證。", featureRankings: "排行榜管理", featureRankingsDetail: "審核草稿，確認後發布。", featureLanguages: "六種語言，同一個工作空間", featureLanguagesDetail: "全站沿用你的語言偏好。",
    errors: { challenge: siteChallengeText["zh-TW"], origin: siteOriginText["zh-TW"], required: "請輸入電子郵件和密碼。", invalidEmail: "請輸入有效的電子郵件地址。", repeat: "請確認密碼。", mismatch: "兩次輸入的密碼不一致。", password: "密碼至少需要 8 個字元。", invalid: "電子郵件或密碼不正確。", captcha: "請先完成安全驗證。", captchaFailed: "驗證失敗或已過期，請重試。", captchaLoad: "無法載入驗證，請重新整理頁面後重試。", captchaConfig: "驗證設定不完整，請聯絡網站管理員。", initialized: "網站已經初始化，請直接登入。", setupRequired: "請先完成安裝，再登入後台。", license: "請閱讀並同意協議後繼續。", path: "後台路徑只能包含字母、數字、/、- 或 _。", reservedPath: "此路徑為系統保留路徑，請使用其他後台路徑。", unauthorized: "登入狀態已過期，請重新登入。", network: "無法連線，請檢查網路後重試。", failed: "無法完成請求，請稍後重試。" },
  },
  ja: {
    console: "管理コンソール", welcome: "おかえりなさい。", setupTitle: "管理者アカウントを作成。", description: "検索体験、ランキング、サイト設定を一か所で管理できます。", setupDescription: "最初のアカウントを作成して、サイトの管理を始めましょう。", signIn: "ログイン", create: "アカウントを作成", signingIn: "ログイン中…", creating: "作成中…", email: "管理者メールアドレス", password: "パスワード", confirm: "パスワードを確認", passwordPlaceholder: "パスワードを入力", confirmPlaceholder: "パスワードを再入力", backHome: "サイトに戻る", language: "言語", secure: "管理者用の安全なアクセス", secureDescription: "管理者アカウントでログインしてください。", captcha: "セキュリティ認証", captchaNone: "認証は不要です", captchaEnabled: "以下の認証を完了してください。", captchaMissing: "認証を利用できません。サイト管理者に設定の確認を依頼してください。", captchaLoading: "認証をお待ちしています…", private: "サイト全体を、思いどおりに。", featureSettings: "サイト設定", featureSettingsDetail: "検索、AI、認証を細かく調整。", featureRankings: "ランキング管理", featureRankingsDetail: "下書きを確認してから公開。", featureLanguages: "6 言語、ひとつのワークスペース", featureLanguagesDetail: "サイト全体で言語設定を共有します。",
    errors: { challenge: siteChallengeText["ja"], origin: siteOriginText["ja"], required: "メールアドレスとパスワードを入力してください。", invalidEmail: "有効なメールアドレスを入力してください。", repeat: "確認用パスワードを入力してください。", mismatch: "パスワードが一致しません。", password: "パスワードは 8 文字以上にしてください。", invalid: "メールアドレスまたはパスワードが正しくありません。", captcha: "先にセキュリティ認証を完了してください。", captchaFailed: "認証に失敗したか期限が切れました。再試行してください。", captchaLoad: "認証を読み込めません。ページを更新して再試行してください。", captchaConfig: "認証の設定が不完全です。サイト管理者に連絡してください。", initialized: "サイトは初期化済みです。ログインしてください。", setupRequired: "ログイン前にインストールを完了してください。", license: "ライセンスを読み、同意してから続行してください。", path: "管理画面のパスには英数字、/、-、_ のみ使用できます。", reservedPath: "このパスは予約されています。別の管理画面パスを選んでください。", unauthorized: "セッションの有効期限が切れました。再度ログインしてください。", network: "接続できません。ネットワークを確認して再試行してください。", failed: "リクエストを完了できませんでした。再試行してください。" },
  },
  ru: {
    console: "Панель управления", welcome: "С возвращением.", setupTitle: "Создайте учетную запись администратора.", description: "Управляйте поиском, рейтингами и настройками сайта в одном месте.", setupDescription: "Создайте первую учетную запись для управления сайтом.", signIn: "Войти", create: "Создать аккаунт", signingIn: "Вход…", creating: "Создание…", email: "Почта администратора", password: "Пароль", confirm: "Подтвердите пароль", passwordPlaceholder: "Введите пароль", confirmPlaceholder: "Введите пароль еще раз", backHome: "Вернуться на сайт", language: "Язык", secure: "Безопасный доступ администратора", secureDescription: "Для продолжения войдите в учетную запись администратора.", captcha: "Проверка безопасности", captchaNone: "Проверка не требуется", captchaEnabled: "Пройдите проверку ниже, чтобы продолжить.", captchaMissing: "Проверка недоступна. Попросите администратора проверить ее настройки.", captchaLoading: "Ожидание проверки…", private: "Ваш сайт — под контролем.", featureSettings: "Настройка сайта", featureSettingsDetail: "Управляйте поиском, ИИ и проверкой безопасности.", featureRankings: "Управление рейтингами", featureRankingsDetail: "Проверяйте черновики перед публикацией.", featureLanguages: "Шесть языков в одном пространстве", featureLanguagesDetail: "Выбранный язык сохраняется на всем сайте.",
    errors: { challenge: siteChallengeText["ru"], origin: siteOriginText["ru"], required: "Введите почту и пароль.", invalidEmail: "Введите корректный адрес электронной почты.", repeat: "Подтвердите пароль.", mismatch: "Пароли не совпадают.", password: "Пароль должен содержать не менее 8 символов.", invalid: "Неверная почта или пароль.", captcha: "Сначала пройдите проверку безопасности.", captchaFailed: "Проверка не пройдена или истекла. Попробуйте снова.", captchaLoad: "Не удалось загрузить проверку. Обновите страницу и повторите попытку.", captchaConfig: "Проверка настроена некорректно. Обратитесь к администратору.", initialized: "Сайт уже настроен. Войдите в систему.", setupRequired: "Сначала завершите установку.", license: "Прочитайте и примите лицензию, чтобы продолжить.", path: "Путь администратора может содержать только латинские буквы, цифры, /, - и _.", reservedPath: "Этот путь зарезервирован. Выберите другой путь панели управления.", unauthorized: "Сеанс истек. Войдите снова.", network: "Не удалось подключиться. Проверьте соединение и повторите попытку.", failed: "Не удалось выполнить запрос. Попробуйте снова.", },
  },
  fr: {
    console: "Administration", welcome: "Heureux de vous revoir.", setupTitle: "Créez votre compte administrateur.", description: "Gérez la recherche, les classements et les réglages du site au même endroit.", setupDescription: "Créez le premier compte pour commencer à gérer votre site.", signIn: "Se connecter", create: "Créer un compte", signingIn: "Connexion…", creating: "Création…", email: "Adresse e-mail administrateur", password: "Mot de passe", confirm: "Confirmer le mot de passe", passwordPlaceholder: "Saisissez votre mot de passe", confirmPlaceholder: "Saisissez à nouveau le mot de passe", backHome: "Retour au site", language: "Langue", secure: "Accès administrateur sécurisé", secureDescription: "Connectez-vous avec votre compte administrateur pour continuer.", captcha: "Vérification de sécurité", captchaNone: "Aucune vérification requise", captchaEnabled: "Effectuez la vérification ci-dessous pour continuer.", captchaMissing: "La vérification est indisponible. Demandez à l’administrateur de vérifier sa configuration.", captchaLoading: "En attente de vérification…", private: "Votre site, sous contrôle.", featureSettings: "Configuration du site", featureSettingsDetail: "Réglez la recherche, l’IA et la vérification.", featureRankings: "Gestion des classements", featureRankingsDetail: "Vérifiez les brouillons avant publication.", featureLanguages: "Six langues, un seul espace", featureLanguagesDetail: "Votre préférence linguistique s’applique à tout le site.",
    errors: { challenge: siteChallengeText["fr"], origin: siteOriginText["fr"], required: "Saisissez votre e-mail et votre mot de passe.", invalidEmail: "Saisissez une adresse e-mail valide.", repeat: "Confirmez votre mot de passe.", mismatch: "Les mots de passe ne correspondent pas.", password: "Le mot de passe doit contenir au moins 8 caractères.", invalid: "L’adresse e-mail ou le mot de passe est incorrect.", captcha: "Effectuez d’abord la vérification de sécurité.", captchaFailed: "La vérification a échoué ou a expiré. Réessayez.", captchaLoad: "Impossible de charger la vérification. Actualisez la page et réessayez.", captchaConfig: "La vérification est mal configurée. Contactez l’administrateur.", initialized: "Le site est déjà initialisé. Connectez-vous.", setupRequired: "Terminez l’installation avant de vous connecter.", license: "Lisez et acceptez la licence pour continuer.", path: "Le chemin administrateur accepte uniquement les lettres latines, les chiffres, /, - et _.", reservedPath: "Ce chemin est réservé. Choisissez un autre chemin d’administration.", unauthorized: "Votre session a expiré. Reconnectez-vous.", network: "Connexion impossible. Vérifiez votre connexion et réessayez.", failed: "La demande n’a pas pu aboutir. Réessayez.", },
  },
};

export type AdminErrorKey = keyof AuthCopy["errors"];

export function classifyAdminError(message?: string, status?: number): AdminErrorKey {
  if (status === 403 && message === "origin_rejected") return "origin";
  if (status === 401 && message !== "Invalid email or password") return "unauthorized";
  if (message?.includes("reserved route")) return "reservedPath";
  if (message?.includes("Admin path")) return "path";
  if (message?.includes("already initialized") || message?.includes("already installed")) return "initialized";
  if (message?.includes("setup required")) return "setupRequired";
  if (message?.includes("License agreement")) return "license";
  if (message?.includes("Invalid email or password")) return "invalid";
  if (message?.includes("Email and password")) return "required";
  if (message?.includes("at least 8")) return "password";
  if (message?.includes("do not match")) return "mismatch";
  if (message?.includes("token missing")) return "captcha";
  if (message?.includes("secret not configured")) return "captchaConfig";
  if (message?.includes("Captcha")) return "captchaFailed";
  return "failed";
}

export function getAdminErrorMessage(language: Language, message?: string, status?: number) {
  return adminAuthCopy[language].errors[classifyAdminError(message, status)];
}

export const isValidAdminEmail = (value: string) => /^[^\s@]+@[^\s@]+$/.test(value.trim());

export function getAdminPathError(input: string): AdminErrorKey | null {
  const trimmed = input.trim();
  if (!trimmed) return "path";
  const path = (trimmed.startsWith("/") ? trimmed : `/${trimmed}`).replace(/\/+$/, "");
  if (!/^\/[a-zA-Z0-9][a-zA-Z0-9/_-]*$/.test(path)) return "path";
  const reserved = ["/install", "/api", "/rankings", "/login", "/account", "/_next", "/favicon.ico", "/robots.txt", "/sitemap.xml"];
  return reserved.some((entry) => path === entry || path.startsWith(`${entry}/`)) ? "reservedPath" : null;
}
