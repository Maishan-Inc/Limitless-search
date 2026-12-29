"use client";
import { CloudflareChallengeError, fetchSiteApi } from "@/lib/site-api";
import { LanguageSelect } from "@/components/language-select";
import { SiteLogo } from "@/components/site-logo";
import "./install-wizard.css";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Globe2, Loader2, Lock, ShieldCheck } from "lucide-react";
import { type Language, languages, useLanguage } from "@/lib/i18n";
import { adminAuthCopy, classifyAdminError, getAdminPathError, isValidAdminEmail, type AdminErrorKey } from "@/lib/admin-auth-i18n";

type InstallWizardProps = {
  initialLanguage: Language;
};

type InstallCopy = {
  badge: string;
  title: string;
  subtitle: string;
  language: string;
  steps: string[];
  licenseTitle: string;
  licenseHint: string;
  agree: string;
  environmentTitle: string;
  environmentItems: Array<{ label: string; detail: string }>;
  adminTitle: string;
  adminPath: string;
  email: string;
  password: string;
  repeatPassword: string;
  submit: string;
  submitting: string;
  errors: {
    scroll: string;
    agree: string;
    email: string;
    password: string;
    mismatch: string;
    failed: string;
  };
  locked: string;
  licenseText: string[];
};

const copies: Record<Language, InstallCopy> = {
  zh: {
    badge: "安装向导",
    title: "初始化 Limitless Search",
    subtitle: "完成开源协议确认、环境检查和管理员账号创建后，安装页将自动锁定。",
    language: "语言",
    steps: ["同意协议", "检查环境", "创建管理员"],
    licenseTitle: "开源协议",
    licenseHint: "请滑动到底部后勾选同意。",
    agree: "我已阅读并同意协议",
    environmentTitle: "环境检查",
    environmentItems: [
      { label: "Next.js 前端", detail: "当前页面已成功渲染。" },
      { label: "管理数据库", detail: "管理员存储可用，安装状态可写入。" },
      { label: "前后端服务", detail: "前端与 Go 后端保持双服务结构。" },
    ],
    adminTitle: "管理员账号",
    adminPath: "管理员后台地址，例如 /manage",
    email: "管理员邮箱",
    password: "密码",
    repeatPassword: "重复密码",
    submit: "完成安装",
    submitting: "正在安装",
    errors: {
      scroll: "请先滑动阅读协议到底部。",
      agree: "请先同意协议。",
      email: "请输入管理员邮箱。",
      password: "密码至少需要 8 位。",
      mismatch: "两次输入的密码不一致。",
      failed: "安装失败，请稍后重试。",
    },
    locked: "安装完成后此页面将被锁定，不能再次打开。",
    licenseText: [
      "Limitless Search 2.0 版本后采用 BYCC4，版权归 Maishan Inc. 所有。",
      "你可以在许可证允许的范围内分享和改编本项目，但必须保留署名并遵守许可证要求。",
      "安装程序会为当前部署创建第一个管理员账号。请妥善保存管理员密码。",
      "安装完成后，安装页面会因为安装状态已写入而锁定，不能再次打开。",
    ],
  },
  "zh-TW": {
    badge: "安裝精靈",
    title: "初始化 Limitless Search",
    subtitle: "完成授權確認、環境檢查與管理員帳號建立後，安裝頁會自動鎖定。",
    language: "語言",
    steps: ["同意協議", "檢查環境", "建立管理員"],
    licenseTitle: "開源協議",
    licenseHint: "請滑動到底部後勾選同意。",
    agree: "我已閱讀並同意協議",
    environmentTitle: "環境檢查",
    environmentItems: [
      { label: "Next.js 前端", detail: "目前頁面已成功渲染。" },
      { label: "管理資料庫", detail: "管理員儲存可用，安裝狀態可寫入。" },
      { label: "前後端服務", detail: "前端與 Go 後端保留雙服務結構。" },
    ],
    adminTitle: "管理員帳號",
    adminPath: "管理員後台地址，例如 /manage",
    email: "管理員信箱",
    password: "密碼",
    repeatPassword: "重複密碼",
    submit: "完成安裝",
    submitting: "正在安裝",
    errors: {
      scroll: "請先滑動閱讀協議到底部。",
      agree: "請先同意協議。",
      email: "請輸入管理員信箱。",
      password: "密碼至少需要 8 位。",
      mismatch: "兩次輸入的密碼不一致。",
      failed: "安裝失敗，請稍後重試。",
    },
    locked: "安裝完成後此頁面會被鎖定，不能再次開啟。",
    licenseText: [
      "Limitless Search 2.0 版本後採用 BYCC4，版權歸 Maishan Inc. 所有。",
      "你可以在授權允許的範圍內分享和改作本專案，但必須保留署名並遵守授權要求。",
      "安裝程式會為目前部署建立第一個管理員帳號。請妥善保存管理員密碼。",
      "安裝完成後，安裝頁會因安裝狀態已寫入而鎖定，不能再次開啟。",
    ],
  },
  en: {
    badge: "Install Wizard",
    title: "Initialize Limitless Search",
    subtitle: "Confirm the license, check the environment, and create the first admin account. The install page locks after setup.",
    language: "Language",
    steps: ["Accept License", "Check Environment", "Create Admin"],
    licenseTitle: "Open Source License",
    licenseHint: "Scroll to the bottom before accepting.",
    agree: "I have read and accept the license",
    environmentTitle: "Environment Check",
    environmentItems: [
      { label: "Next.js frontend", detail: "This page rendered successfully." },
      { label: "Admin database", detail: "Admin storage is available for installation state." },
      { label: "Application services", detail: "The frontend and Go backend remain separate services." },
    ],
    adminTitle: "Admin Account",
    adminPath: "Admin backend path, for example /manage",
    email: "Admin email",
    password: "Password",
    repeatPassword: "Repeat password",
    submit: "Finish Installation",
    submitting: "Installing",
    errors: {
      scroll: "Scroll to the bottom of the license first.",
      agree: "Accept the license first.",
      email: "Enter the admin email.",
      password: "Password must be at least 8 characters.",
      mismatch: "Passwords do not match.",
      failed: "Installation failed. Try again later.",
    },
    locked: "After installation this page is locked and cannot be opened again.",
    licenseText: [
      "Limitless Search 2.0 is distributed under BYCC4. Copyright belongs to Maishan Inc.",
      "You may share and adapt the project under the license terms. Keep attribution and follow the license requirements.",
      "This installer creates the first administrator account for this deployment. Keep the administrator password private.",
      "After installation, this page is locked because installation state has been written and cannot be opened again.",
    ],
  },
  ja: {
    badge: "インストール",
    title: "Limitless Search を初期化",
    subtitle: "ライセンス確認、環境チェック、管理者作成を完了すると、このページはロックされます。",
    language: "言語",
    steps: ["同意", "環境確認", "管理者作成"],
    licenseTitle: "オープンソースライセンス",
    licenseHint: "最後までスクロールしてから同意してください。",
    agree: "ライセンスを読み、同意します",
    environmentTitle: "環境チェック",
    environmentItems: [
      { label: "Next.js フロントエンド", detail: "このページは正常に表示されています。" },
      { label: "管理データベース", detail: "管理者情報を保存できます。" },
      { label: "アプリケーションサービス", detail: "フロントエンドと Go バックエンドは分離されています。" },
    ],
    adminTitle: "管理者アカウント",
    adminPath: "管理画面パス、例 /manage",
    email: "管理者メール",
    password: "パスワード",
    repeatPassword: "パスワード再入力",
    submit: "インストール完了",
    submitting: "インストール中",
    errors: {
      scroll: "先にライセンス末尾までスクロールしてください。",
      agree: "ライセンスに同意してください。",
      email: "管理者メールを入力してください。",
      password: "パスワードは 8 文字以上です。",
      mismatch: "パスワードが一致しません。",
      failed: "インストールに失敗しました。",
    },
    locked: "インストール後、このページは開けなくなります。",
    licenseText: [
      "Limitless Search 2.0 は BYCC4 の下で提供され、著作権は Maishan Inc. に帰属します。",
      "ライセンス条件の範囲内で共有・改変できます。表示とライセンス要件を守ってください。",
      "このインストーラーは現在のデプロイ用に最初の管理者アカウントを作成します。管理者パスワードは安全に保管してください。",
      "インストール後は状態が書き込まれるため、このページはロックされ再度開けません。",
    ],
  },
  ru: {
    badge: "Установка",
    title: "Инициализация Limitless Search",
    subtitle: "Подтвердите лицензию, проверьте окружение и создайте администратора. Затем страница установки будет заблокирована.",
    language: "Язык",
    steps: ["Лицензия", "Проверка", "Администратор"],
    licenseTitle: "Открытая лицензия",
    licenseHint: "Прокрутите до конца перед согласием.",
    agree: "Я прочитал и принимаю лицензию",
    environmentTitle: "Проверка окружения",
    environmentItems: [
      { label: "Клиентская часть Next.js", detail: "Страница успешно отрисована." },
      { label: "База администратора", detail: "Хранилище администратора доступно." },
      { label: "Application services", detail: "Клиентская часть и сервер Go работают как отдельные сервисы." },
    ],
    adminTitle: "Учетная запись администратора",
    adminPath: "Путь панели администратора, например /manage",
    email: "Email администратора",
    password: "Пароль",
    repeatPassword: "Повторите пароль",
    submit: "Завершить установку",
    submitting: "Установка",
    errors: {
      scroll: "Сначала прокрутите лицензию до конца.",
      agree: "Сначала примите лицензию.",
      email: "Введите email администратора.",
      password: "Пароль должен быть не короче 8 символов.",
      mismatch: "Пароли не совпадают.",
      failed: "Установка не удалась.",
    },
    locked: "После установки эта страница будет заблокирована.",
    licenseText: [
      "Limitless Search 2.0 распространяется под BYCC4. Авторские права принадлежат Maishan Inc.",
      "Вы можете делиться проектом и изменять его в рамках лицензии. Сохраняйте указание авторства и соблюдайте требования лицензии.",
      "Установщик создает первую учетную запись администратора для этого развертывания. Храните пароль администратора в безопасности.",
      "После установки состояние будет записано, и эта страница будет заблокирована.",
    ],
  },
  fr: {
    badge: "Installation",
    title: "Initialiser Limitless Search",
    subtitle: "Confirmez la licence, vérifiez l’environnement et créez le premier compte administrateur. La page sera ensuite verrouillée.",
    language: "Langue",
    steps: ["Licence", "Vérification", "Administrateur"],
    licenseTitle: "Licence open source",
    licenseHint: "Faites défiler jusqu’en bas avant d’accepter.",
    agree: "J’ai lu et j’accepte la licence",
    environmentTitle: "Vérification de l’environnement",
    environmentItems: [
      { label: "Interface Next.js", detail: "Cette page s’est rendue correctement." },
      { label: "Base administrateur", detail: "Le stockage administrateur est disponible." },
      { label: "Services de l’application", detail: "L’interface et le serveur Go restent des services distincts." },
    ],
    adminTitle: "Compte administrateur",
    adminPath: "Chemin d’administration, par exemple /manage",
    email: "Email administrateur",
    password: "Mot de passe",
    repeatPassword: "Répéter le mot de passe",
    submit: "Terminer l’installation",
    submitting: "Installation",
    errors: {
      scroll: "Faites d’abord défiler la licence jusqu’en bas.",
      agree: "Acceptez d’abord la licence.",
      email: "Saisissez l’email administrateur.",
      password: "Le mot de passe doit contenir au moins 8 caractères.",
      mismatch: "Les mots de passe ne correspondent pas.",
      failed: "L’installation a échoué.",
    },
    locked: "Après installation, cette page sera verrouillée.",
    licenseText: [
      "Limitless Search 2.0 est distribué sous BYCC4. Les droits d’auteur appartiennent à Maishan Inc.",
      "Vous pouvez partager et adapter le projet selon les termes de la licence. Conservez l’attribution et respectez les exigences de la licence.",
      "Cet installateur crée le premier compte administrateur pour ce déploiement. Gardez le mot de passe administrateur confidentiel.",
      "Après l’installation, l’état est enregistré et cette page est verrouillée.",
    ],
  },
};

const navigationCopy: Record<Language, {
  languageTitle: string;
  languageHint: string;
  environmentHint: string;
  adminHint: string;
  adminPathLabel: string;
  next: string;
  back: string;
}> = {
  zh: { languageTitle: "选择语言", languageHint: "选择安装向导和管理后台使用的语言。", environmentHint: "确认部署环境已就绪，然后继续创建管理员账号。", adminHint: "设置管理员账号和专属后台地址。", adminPathLabel: "后台地址", next: "下一步", back: "上一步" },
  "zh-TW": { languageTitle: "選擇語言", languageHint: "選擇安裝精靈與管理後台使用的語言。", environmentHint: "確認部署環境已就緒，然後繼續建立管理員帳號。", adminHint: "設定管理員帳號與專屬後台地址。", adminPathLabel: "後台地址", next: "下一步", back: "上一步" },
  en: { languageTitle: "Choose language", languageHint: "Choose the language for setup and the admin panel.", environmentHint: "Review the deployment environment before creating your admin account.", adminHint: "Set up your admin account and a dedicated admin address.", adminPathLabel: "Admin path", next: "Next", back: "Back" },
  ja: { languageTitle: "言語の選択", languageHint: "セットアップと管理画面で使用する言語を選択してください。", environmentHint: "環境を確認してから管理者アカウントを作成します。", adminHint: "管理者アカウントと専用の管理画面パスを設定します。", adminPathLabel: "管理画面パス", next: "次へ", back: "戻る" },
  ru: { languageTitle: "Выбор языка", languageHint: "Выберите язык установки и панели администратора.", environmentHint: "Проверьте окружение перед созданием учетной записи администратора.", adminHint: "Настройте учетную запись и адрес панели администратора.", adminPathLabel: "Адрес панели", next: "Далее", back: "Назад" },
  fr: { languageTitle: "Choisir la langue", languageHint: "Choisissez la langue de l’installation et de l’administration.", environmentHint: "Vérifiez l’environnement avant de créer le compte administrateur.", adminHint: "Configurez le compte et l’adresse de l’administration.", adminPathLabel: "Chemin d’administration", next: "Suivant", back: "Précédent" },
};

export function InstallWizard({ initialLanguage }: InstallWizardProps) {
  const { language: selectedLanguage, setLanguage } = useLanguage();
  const language = selectedLanguage || initialLanguage;
  const [step, setStep] = useState(0);
  const [licenseScrolled, setLicenseScrolled] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [adminPath, setAdminPath] = useState("/manage");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ local: keyof InstallCopy["errors"] } | { server: AdminErrorKey } | null>(null);
  const licenseRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const previousStep = useRef(0);

  const copy = copies[language], navigation = navigationCopy[language];
  const steps = [navigation.languageTitle, ...copy.steps];
  const hints = [navigation.languageHint, copy.licenseHint, navigation.environmentHint, navigation.adminHint];

  useEffect(() => {
    if (previousStep.current !== step) {
      headingRef.current?.focus();
      previousStep.current = step;
    }
  }, [step]);

  useEffect(() => {
    const element = licenseRef.current;
    if (!element || step !== 1) return;
    const update = () => {
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - 8) {
        setLicenseScrolled(true);
      }
    };
    update();
    const resize = new ResizeObserver(update);
    resize.observe(element);
    element.addEventListener("scroll", update);
    return () => {
      resize.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, [language, step]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (step === 0) { setStep(1); return; }
    if (!licenseScrolled) {
      setError({ local: "scroll" });
      setStep(1);
      return;
    }
    if (!accepted) {
      setError({ local: "agree" });
      setStep(1);
      return;
    }
    if (step < 3) { setStep(step + 1); return; }
    if (!email.trim()) {
      setError({ local: "email" });
      return;
    }
    if (!isValidAdminEmail(email)) {
      setError({ server: "invalidEmail" });
      return;
    }
    const pathError = getAdminPathError(adminPath);
    if (pathError) {
      setError({ server: pathError });
      return;
    }
    if (password.length < 8) {
      setError({ local: "password" });
      return;
    }
    if (password !== confirmPassword) {
      setError({ local: "mismatch" });
      return;
    }

    setLoading(true);
    try {
      const response = await fetchSiteApi("/api/admin/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, confirmPassword, adminPath, licenseAccepted: accepted }),
      });
      const json = (await response.json().catch(() => ({}))) as { message?: string; adminPath?: string };
      if (!response.ok) {
        setError({ server: classifyAdminError(json.message, response.status) });
        return;
      }
      window.location.href = (json.adminPath || adminPath) + "/dashboard";
    } catch (error) {
      setError({ server: error instanceof CloudflareChallengeError ? "challenge" : "network" });
    } finally {
      setLoading(false);
    }
  };

  return <div className="install-page">
    <main className="install-main">
      <header className="install-intro">
        <div className="install-brand"><SiteLogo /></div>
        <h1>{copy.title}</h1>
        <p>{copy.subtitle}</p>
      </header>
      <ol className="install-steps" aria-label={copy.badge}>
        {steps.map((name, index) => <li key={index} className={index === step ? "current" : index < step ? "done" : ""} aria-current={index === step ? "step" : undefined}>
          <span className="install-step-number" aria-hidden="true">{index < step ? <Check size={13} /> : index + 1}</span>
          <span>{name}</span>
        </li>)}
      </ol>
      <form className="install-card" noValidate onSubmit={submit} aria-labelledby="install-step-title" aria-busy={loading}>
        <div className="install-card-heading">
          <span>{step + 1} / {steps.length}</span>
          <h2 id="install-step-title" ref={headingRef} tabIndex={-1}>{steps[step]}</h2>
          <p>{hints[step]}</p>
        </div>
        {step === 0 && <div className="install-languages" role="group" aria-label={copy.language}>
          {languages.map(entry => <button type="button" key={entry.code} className={entry.code === language ? "selected" : ""} aria-pressed={entry.code === language} onClick={() => setLanguage(entry.code)}>
            <span lang={entry.code === "zh" ? "zh-CN" : entry.code}>{entry.name}</span>
            {entry.code === language ? <Check size={17} aria-hidden="true" /> : <Globe2 size={17} aria-hidden="true" />}
          </button>)}
        </div>}
        {step === 1 && <div>
          <div className="install-license" ref={licenseRef} tabIndex={0} role="region" aria-label={copy.licenseTitle}>
            {copy.licenseText.map(line => <p key={line}>{line}</p>)}
          </div>
          <label className="install-agreement">
            <input type="checkbox" checked={accepted} disabled={!licenseScrolled} onChange={event => { setAccepted(event.target.checked); setError(null); }} />
            <span>{copy.agree}</span>
          </label>
        </div>}
        {step === 2 && <section className="install-environment" aria-label={copy.environmentTitle}>
          {copy.environmentItems.map(item => <div key={item.label}>
            <ShieldCheck size={21} aria-hidden="true" />
            <div><h3>{item.label}</h3><p>{item.detail}</p></div>
          </div>)}
        </section>}
        {step === 3 && <>
          <div className="install-fields">
            <label className="install-field install-field-wide" htmlFor="install-email"><span>{copy.email}</span>
              <input id="install-email" name="email" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} placeholder="admin@example.com" disabled={loading} />
            </label>
            <label className="install-field" htmlFor="install-password"><span>{copy.password}</span>
              <input id="install-password" name="password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} disabled={loading} />
            </label>
            <label className="install-field" htmlFor="install-confirm"><span>{copy.repeatPassword}</span>
              <input id="install-confirm" name="confirmPassword" type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} disabled={loading} />
            </label>
            <label className="install-field install-field-wide" htmlFor="install-path"><span>{navigation.adminPathLabel}</span>
              <input id="install-path" name="adminPath" autoComplete="off" required value={adminPath} onChange={event => setAdminPath(event.target.value)} placeholder="/manage" aria-label={navigation.adminPathLabel} aria-describedby="install-path-hint" disabled={loading} />
              <small id="install-path-hint">{copy.adminPath}</small>
            </label>
          </div>
          <p className="install-lock-note"><Lock size={14} aria-hidden="true" /><span>{copy.locked}</span></p>
        </>}
        {error && <div role="alert" className="install-error">{"local" in error ? copy.errors[error.local] : adminAuthCopy[language].errors[error.server]}</div>}
        <div className="install-actions">
          {step > 0 && <button className="install-button" type="button" disabled={loading} onClick={() => { setError(null); setStep(step - 1); }}><ArrowLeft size={14} aria-hidden="true" />{navigation.back}</button>}
          <button className="install-button install-button-primary" type="submit" disabled={loading || (step === 1 && !accepted)}>
            {loading && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            {loading ? copy.submitting : step === 3 ? copy.submit : navigation.next}
            {!loading && <ArrowRight size={15} aria-hidden="true" />}
          </button>
        </div>
      </form>
    </main>
    <footer className="install-footer"><LanguageSelect label={copy.language} compact /><p>© 2026 Maishan Inc.</p></footer>
  </div>;
}
