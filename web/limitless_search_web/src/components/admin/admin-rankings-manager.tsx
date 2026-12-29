"use client";
import { CloudflareChallengeError, fetchSiteApi, siteChallengeText } from "@/lib/site-api";
import { Select } from "@/components/ui/select";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileStack,
  History,
  Loader2,
  PencilLine,
  Plus,
  Rocket,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  AdminRankingEntry,
  AdminRankingSection,
  AdminRankingWorkspace,
} from "@/lib/admin-preview";
import { formatAdminDate } from "@/lib/admin-i18n";
import {
  adminRankingCopies,
  formatRankingVersionName,
  type AdminRankingCopy,
} from "@/lib/admin-rankings-i18n";
import { languageToLocale, useLanguage } from "@/lib/i18n";

type TabKey = "published" | "draft" | "versions" | "create";
type Feedback = { tone: "success" | "error"; key: keyof AdminRankingCopy | "challenge" };
type EditableItem = {
  id: string;
  versionId?: string;
  listKey?: AdminRankingSection["key"];
  title: string;
  query: string;
  score: string;
  displayTime: string;
  sourceUrl: string;
  hidden: boolean;
};
type ApiResult = {
  message?: string;
  itemId?: number;
  versionId?: number;
  moved?: boolean;
};

const tabs: TabKey[] = ["draft", "published", "versions", "create"];
const card =
  "rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950";
const muted = "text-sm leading-6 text-neutral-500 dark:text-neutral-400";
const button =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-neutral-200 px-3.5 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:text-neutral-200 dark:hover:bg-neutral-900";
const primaryButton =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 disabled:cursor-not-allowed disabled:opacity-40";
const input =
  "w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100";
const isPersisted = (id: string) => /^\d+$/.test(id);

class RankingRequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function requestJson(
  url: `/api/admin/rankings/${string}`,
  method: string,
  payload: object,
): Promise<ApiResult> {
  const response = await fetchSiteApi(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const result = (await response.json().catch(() => ({}))) as ApiResult;
  if (!response.ok)
    throw new RankingRequestError(response.status, result.message || "");
  return result;
}

function errorKey(error: unknown): keyof AdminRankingCopy {
  if (!(error instanceof RankingRequestError)) return "requestFailed";
  if (error.status === 401) return "unauthorized";
  if (error.message.includes("not found")) return "notFound";
  if (error.message.includes("Only draft")) return "draftOnly";
  if (error.message.startsWith("Year")) return "yearInvalid";
  if (error.message.startsWith("Month")) return "monthInvalid";
  if (error.message.startsWith("Title and query")) return "itemRequired";
  if (error.message.startsWith("Score")) return "scoreInvalid";
  if (error.message.startsWith("Source URL")) return "urlInvalid";
  return "requestFailed";
}

export function AdminRankingsManager({
  workspace,
}: {
  workspace: AdminRankingWorkspace;
}) {
  const router = useRouter();
  const { language } = useLanguage();
  const t = adminRankingCopies[language];
  const locale = languageToLocale(language);
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<TabKey>("draft");
  const [activeSection, setActiveSection] =
    useState<AdminRankingSection["key"]>("monthly");
  const [selectedVersionId, setSelectedVersionId] = useState(
    workspace.draft.id,
  );
  const [editingItem, setEditingItem] = useState<EditableItem | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [createName, setCreateName] = useState("");
  const [createYear, setCreateYear] = useState(
    String(new Date().getFullYear()),
  );
  const [createMonth, setCreateMonth] = useState(
    String(new Date().getMonth() + 1),
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const editingId = editingItem?.id;
  const versions = workspace.versions.filter((version) =>
    isPersisted(version.id),
  );
  const liveVersion = versions.find(
    (version) => version.statusCode === "published",
  );
  const draftVersion = versions.find(
    (version) =>
      version.id === workspace.draft.id && version.statusCode === "draft",
  );
  const draft = draftVersion ? workspace.draft : null;
  const sections = draft?.sections || [];
  const section =
    sections.find((group) => group.key === activeSection) || sections[0];
  const selectedVersion =
    versions.find((version) => version.id === selectedVersionId) || versions[0];
  const latestAiVersion = versions.find(
    (version) => version.sourceType === "ai",
  );
  const busy = Boolean(busyAction) || isPending;
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const date = (value?: string | null) =>
    value ? formatAdminDate(value, language) : t.unavailable;
  const groupTitle = (key: AdminRankingSection["key"]) => t[`group_${key}`];
  const itemTitle = (title: string) =>
    title === "New Ranking Item" ? t.newItem : title;
  const versionName = (name: string, sourceType?: "ai" | "manual" | "clone") =>
    formatRankingVersionName(name, language, sourceType);
  const statusLabel = (status: string) =>
    status === "published"
      ? t.published
      : status === "draft"
        ? t.draft
        : t.pending;
  const sourceLabel = (source: string) =>
    source === "manual" ? t.manual : source === "clone" ? t.cloned : t.ai;
  const itemCount = (value: number) =>
    t.itemCount.replace("{count}", count(value));

  useEffect(() => {
    if (!editingId) return;
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (dialog && !dialog.open) dialog.showModal();
    firstFieldRef.current?.focus();
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, [editingId]);

  const mutate = async (
    action: string,
    callback: () => Promise<keyof AdminRankingCopy>,
  ) => {
    setBusyAction(action);
    setFeedback(null);
    try {
      const key = await callback();
      setFeedback({ tone: "success", key });
      startTransition(() => router.refresh());
    } catch (error) {
      setFeedback({ tone: "error", key: error instanceof CloudflareChallengeError ? "challenge" : errorKey(error) });
    } finally {
      setBusyAction(null);
    }
  };

  const clone = (id: string) =>
    mutate(`clone-${id}`, async () => {
      const result = await requestJson("/api/admin/rankings/clone", "POST", {
        versionId: Number(id),
      });
      if (result.versionId) setSelectedVersionId(String(result.versionId));
      setActiveTab("draft");
      return "cloneSuccess";
    });
  const publish = (id: string) =>
    mutate(`publish-${id}`, async () => {
      await requestJson("/api/admin/rankings/publish", "POST", {
        versionId: Number(id),
      });
      setActiveTab("published");
      return "publishSuccess";
    });
  const addItem = () => {
    if (!draft || !section) return;
    setFeedback(null);
    setEditingItem({
      id: "new",
      versionId: draft.id,
      listKey: section.key,
      title: "",
      query: "",
      score: "50",
      displayTime: "",
      sourceUrl: "",
      hidden: false,
    });
  };
  const createDraft = () => {
    const year = Number(createYear),
      month = Number(createMonth);
    if (!createName.trim()) {
      setFeedback({ tone: "error", key: "nameRequired" });
      return;
    }
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      setFeedback({ tone: "error", key: "yearInvalid" });
      return;
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      setFeedback({ tone: "error", key: "monthInvalid" });
      return;
    }
    void mutate("create", async () => {
      const result = await requestJson("/api/admin/rankings/create", "POST", {
        name: createName.trim(),
        year,
        month,
      });
      if (result.versionId) setSelectedVersionId(String(result.versionId));
      setCreateName("");
      setActiveTab("draft");
      return "createSuccess";
    });
  };
  const editItem = (item: AdminRankingEntry) => {
    setFeedback(null);
    const isPlaceholder =
      item.title === "New Ranking Item" && item.query === "New Ranking Item";
    setEditingItem({
      id: item.id,
      title: isPlaceholder ? "" : item.title,
      query: isPlaceholder ? "" : item.query,
      score: String(item.score),
      displayTime: item.displayTime || "",
      sourceUrl: item.sourceUrl || "",
      hidden: Boolean(item.hidden),
    });
  };
  const saveItem = () => {
    if (!editingItem) return;
    const score = Number(editingItem.score);
    if (!editingItem.title.trim() || !editingItem.query.trim()) {
      setFeedback({ tone: "error", key: "itemRequired" });
      return;
    }
    if (
      !editingItem.score.trim() ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > 100
    ) {
      setFeedback({ tone: "error", key: "scoreInvalid" });
      return;
    }
    const sourceUrl = editingItem.sourceUrl.trim();
    if (sourceUrl) {
      try {
        const url = new URL(sourceUrl);
        if (url.protocol !== "http:" && url.protocol !== "https:")
          throw new Error("Invalid protocol");
      } catch {
        setFeedback({ tone: "error", key: "urlInvalid" });
        return;
      }
    }
    void mutate(`save-${editingItem.id}`, async () => {
      const patch = {
        title: editingItem.title.trim(),
        query: editingItem.query.trim(),
        score,
        displayTime: editingItem.displayTime.trim(),
        sourceUrl,
        hidden: editingItem.hidden,
      };
      if (editingItem.id === "new") {
        await requestJson("/api/admin/rankings/item", "POST", {
          versionId: Number(editingItem.versionId),
          listKey: editingItem.listKey,
          patch,
        });
      } else {
        await requestJson("/api/admin/rankings/item", "PATCH", {
          itemId: Number(editingItem.id),
          ...patch,
        });
      }
      setEditingItem(null);
      return editingItem.id === "new" ? "itemAdded" : "saveSuccess";
    });
  };
  const move = (id: string, direction: "up" | "down") =>
    mutate(`move-${id}`, async () => {
      const result = await requestJson("/api/admin/rankings/item", "PUT", {
        itemId: Number(id),
        direction,
      });
      return result.moved
        ? direction === "up"
          ? "movedUp"
          : "movedDown"
        : direction === "up"
          ? "alreadyTop"
          : "alreadyBottom";
    });
  const remove = (id: string) =>
    mutate(`delete-${id}`, async () => {
      await requestJson("/api/admin/rankings/item", "DELETE", {
        itemId: Number(id),
      });
      if (editingItem?.id === id) setEditingItem(null);
      return "itemDeleted";
    });
  const badge = (status: string) => (
    <span
      className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ${status === "published" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : status === "draft" ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300" : "bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"}`}
    >
      {statusLabel(status)}
    </span>
  );
  const spinner = (action: string) =>
    busyAction === action ? (
      <Loader2 className="h-4 w-4 animate-spin" aria-label={t.loading} />
    ) : null;
  const feedbackMessage = feedback && (
    <div
      role={feedback.tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm ${feedback.tone === "error" ? "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300" : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300"}`}
    >
      {feedback.key === "challenge" ? siteChallengeText[language] : t[feedback.key]}
    </div>
  );

  return (
    <div className="min-w-0 space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          {
            label: t.liveVersion,
            value: liveVersion
              ? versionName(liveVersion.name, liveVersion.sourceType)
              : t.unavailable,
            icon: Rocket,
          },
          {
            label: t.draftVersion,
            value: draft
              ? versionName(draft.name, draftVersion?.sourceType)
              : t.unavailable,
            icon: PencilLine,
          },
          {
            label: t.totalVersions,
            value: count(versions.length),
            icon: FileStack,
          },
        ].map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className={`${card} flex min-w-0 items-start gap-3 p-4`}
          >
            <span className="rounded-xl bg-neutral-100 p-2.5 text-neutral-500 dark:bg-neutral-900">
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {label}
              </p>
              <p className="mt-1 truncate text-sm font-semibold" title={value}>
                {value}
              </p>
            </div>
          </div>
        ))}
      </div>

      <section className={`${card} min-w-0 overflow-hidden`}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 px-5 py-4 dark:border-neutral-800 sm:px-6">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {t.workspace}
            </h2>
          </div>
          <Link href={`/rankings?lang=${language}`} className={button}>
            <ExternalLink className="h-4 w-4" />
            {t.preview}
          </Link>
        </div>
        <div
          role="tablist"
          aria-label={t.workspace}
          className="flex gap-1 overflow-x-auto border-b border-neutral-200 px-4 dark:border-neutral-800"
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            const index = tabs.indexOf(activeTab);
            const next =
              tabs[
                (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
                  tabs.length
              ];
            setActiveTab(next);
            document.getElementById(`ranking-tab-${next}`)?.focus();
          }}
        >
          {tabs.map((tab) => (
            <button
              type="button"
              id={`ranking-tab-${tab}`}
              key={tab}
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls="ranking-panel"
              tabIndex={activeTab === tab ? 0 : -1}
              onClick={() => {
                setActiveTab(tab);
                setFeedback(null);
              }}
              className={`whitespace-nowrap border-b-2 px-4 py-4 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-emerald-600 ${activeTab === tab ? "border-emerald-600 text-emerald-700 dark:text-emerald-400" : "border-transparent text-neutral-500 hover:text-neutral-900 dark:hover:text-white"}`}
            >
              {t[tab]}
            </button>
          ))}
        </div>
        <div
          id="ranking-panel"
          role="tabpanel"
          aria-labelledby={`ranking-tab-${activeTab}`}
          className="min-w-0 p-4 sm:p-6"
        >
          {feedback && !editingItem ? (
            <div className="mb-5">{feedbackMessage}</div>
          ) : null}

          {activeTab === "draft" && !draft ? (
            <div className="py-14 text-center">
              <PencilLine className="mx-auto h-8 w-8 text-neutral-300" />
              <h3 className="mt-4 text-base font-semibold">{t.noDraft}</h3>
              <p className={`mx-auto mt-2 max-w-md ${muted}`}>
                {t.noDraftDescription}
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("create")}
                className={`${primaryButton} mt-6`}
              >
                <Plus className="h-4 w-4" />
                {t.createButton}
              </button>
            </div>
          ) : null}

          {activeTab === "draft" && draft && section ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold">
                    {versionName(draft.name, draftVersion?.sourceType)}
                  </h3>
                  <p className={`mt-1 ${muted}`}>
                    {t.updated}: {date(draft.updatedAt)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void publish(draft.id)}
                  className={primaryButton}
                >
                  {spinner(`publish-${draft.id}`) || (
                    <Rocket className="h-4 w-4" />
                  )}
                  {t.publish}
                </button>
              </div>
              <div className="flex flex-wrap gap-2" aria-label={t.groups}>
                {sections.map((group) => (
                  <button
                    type="button"
                    key={group.key}
                    aria-pressed={section.key === group.key}
                    onClick={() => setActiveSection(group.key)}
                    className={`rounded-xl border px-3.5 py-2 text-sm transition ${section.key === group.key ? "border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900" : "border-neutral-200 text-neutral-600 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-900"}`}
                  >
                    {groupTitle(group.key)}
                    <span className="ml-2 opacity-60">
                      {count(group.items.length)}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="text-base font-semibold">
                    {groupTitle(section.key)}
                  </h4>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void addItem()}
                  className={button}
                >
                  {spinner("add") || <Plus className="h-4 w-4" />}
                  {t.addItem}
                </button>
              </div>
              {!section.items.length ? (
                <div className="rounded-xl border border-dashed border-neutral-200 py-12 text-center dark:border-neutral-700">
                  <h4 className="font-medium">{t.emptyGroup}</h4>
                  <p className={`mx-auto mt-2 max-w-sm px-4 ${muted}`}>
                    {t.emptyGroupDescription}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
                  <table className="w-full min-w-[780px] text-left text-sm">
                    <thead className="bg-neutral-50 text-xs text-neutral-500 dark:bg-neutral-900">
                      <tr>
                        <th scope="col" className="w-12 px-4 py-3">
                          #
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          {t.title}
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          {t.query}
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          {t.score}
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          {t.status}
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-3 text-right font-medium"
                        >
                          {t.actions}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                      {section.items.map((item, index) => (
                        <tr
                          key={item.id}
                          className="transition hover:bg-neutral-50/70 dark:hover:bg-neutral-900/40"
                        >
                          <td className="px-4 py-4 tabular-nums text-neutral-400">
                            {count(index + 1)}
                          </td>
                          <td className="max-w-64 px-4 py-4">
                            <div
                              className="truncate font-medium"
                              title={itemTitle(item.title)}
                            >
                              {itemTitle(item.title)}
                            </div>
                            {item.displayTime ? (
                              <div className="mt-1 text-xs text-neutral-500">
                                {item.displayTime}
                              </div>
                            ) : null}
                          </td>
                          <td
                            className="max-w-52 truncate px-4 py-4 text-neutral-500"
                            title={
                              item.query === "New Ranking Item"
                                ? t.newItem
                                : item.query
                            }
                          >
                            {item.query === "New Ranking Item"
                              ? t.newItem
                              : item.query}
                          </td>
                          <td className="px-4 py-4 font-semibold tabular-nums">
                            {new Intl.NumberFormat(locale, {
                              maximumFractionDigits: 1,
                            }).format(item.score)}
                          </td>
                          <td className="px-4 py-4">
                            <span
                              className={`whitespace-nowrap rounded-md px-2 py-1 text-xs ${item.hidden ? "bg-neutral-100 text-neutral-500 dark:bg-neutral-800" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400"}`}
                            >
                              {item.hidden ? t.hidden : t.visible}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                disabled={busy || index === 0}
                                onClick={() => void move(item.id, "up")}
                                className={`${button} min-h-8 p-2`}
                                title={t.moveUp}
                                aria-label={`${t.moveUp}: ${itemTitle(item.title)}`}
                              >
                                <ArrowUp className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={
                                  busy || index === section.items.length - 1
                                }
                                onClick={() => void move(item.id, "down")}
                                className={`${button} min-h-8 p-2`}
                                title={t.moveDown}
                                aria-label={`${t.moveDown}: ${itemTitle(item.title)}`}
                              >
                                <ArrowDown className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => editItem(item)}
                                className={`${button} min-h-8 p-2`}
                                title={t.edit}
                                aria-label={`${t.edit}: ${itemTitle(item.title)}`}
                              >
                                <PencilLine className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void remove(item.id)}
                                className={`${button} min-h-8 p-2 text-red-600 hover:border-red-200 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30`}
                                title={t.delete}
                                aria-label={`${t.delete}: ${itemTitle(item.title)}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-neutral-400">
                {itemCount(section.items.length)}
              </p>
            </div>
          ) : null}

          {activeTab === "published" ? (
            liveVersion ? (
              <div className="min-w-0">
                <div className="space-y-5">
                  <div className="inline-flex items-center gap-2 text-sm font-medium text-emerald-600">
                    <CheckCircle2 className="h-4 w-4" />
                    {t.published}
                  </div>
                  <h3 className="text-xl font-semibold tracking-tight">
                    {versionName(liveVersion.name, liveVersion.sourceType)}
                  </h3>
                  <dl className="space-y-4">
                    {[
                      [t.generated, date(liveVersion.generatedAt)],
                      [t.publishedAt, date(liveVersion.publishedAt)],
                      [t.operator, liveVersion.operator || t.system],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-neutral-500">{label}</dt>
                        <dd className="mt-1 break-words text-sm">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/rankings?lang=${language}`}
                      className={button}
                    >
                      <ExternalLink className="h-4 w-4" />
                      {t.preview}
                    </Link>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void clone(liveVersion.id)}
                      className={primaryButton}
                    >
                      {spinner(`clone-${liveVersion.id}`) || (
                        <Copy className="h-4 w-4" />
                      )}
                      {t.clone}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-14 text-center">
                <Rocket className="mx-auto h-8 w-8 text-neutral-300" />
                <h3 className="mt-4 font-semibold">{t.noLive}</h3>
                <p className={`mx-auto mt-2 max-w-md ${muted}`}>
                  {t.noLiveDescription}
                </p>
                <button
                  type="button"
                  className={`${primaryButton} mt-6`}
                  onClick={() => setActiveTab("create")}
                >
                  <Plus className="h-4 w-4" />
                  {t.createButton}
                </button>
              </div>
            )
          ) : null}

          {activeTab === "versions" ? (
            <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]">
              <div>
                <div className="mb-5 flex items-center gap-3">
                  <History className="h-5 w-5 shrink-0 text-neutral-400" />
                  <div>
                    <h3 className="font-semibold">{t.versions}</h3>
                  </div>
                </div>
                <div className="space-y-3">
                  {versions.length ? (
                    versions.map((version) => (
                      <button
                        type="button"
                        key={version.id}
                        onClick={() => setSelectedVersionId(version.id)}
                        aria-pressed={selectedVersion?.id === version.id}
                        className={`block w-full rounded-xl border p-4 text-left transition ${selectedVersion?.id === version.id ? "border-emerald-400 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20" : "border-neutral-200 hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className="min-w-0 break-words text-sm font-semibold">
                            {versionName(version.name, version.sourceType)}
                          </span>
                          {badge(version.statusCode)}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-500">
                          <span>{sourceLabel(version.sourceType)}</span>
                          <span>{date(version.updatedAt)}</span>
                        </div>
                      </button>
                    ))
                  ) : (
                    <div
                      className={`rounded-xl border border-dashed border-neutral-200 p-8 text-center dark:border-neutral-700 ${muted}`}
                    >
                      {t.noVersions}
                    </div>
                  )}
                </div>
              </div>
              {selectedVersion ? (
                <aside className="rounded-xl bg-neutral-50 p-5 dark:bg-neutral-900">
                  <p className="text-xs font-medium text-neutral-500">
                    {t.details}
                  </p>
                  <h4 className="mt-3 break-words text-lg font-semibold">
                    {versionName(
                      selectedVersion.name,
                      selectedVersion.sourceType,
                    )}
                  </h4>
                  <dl className="mt-5 space-y-4">
                    {[
                      [t.source, sourceLabel(selectedVersion.sourceType)],
                      [t.status, statusLabel(selectedVersion.statusCode)],
                      [
                        t.period,
                        new Intl.DateTimeFormat(locale, {
                          year: "numeric",
                          month: "long",
                        }).format(
                          new Date(
                            selectedVersion.year,
                            selectedVersion.month - 1,
                            1,
                          ),
                        ),
                      ],
                      [t.generated, date(selectedVersion.generatedAt)],
                      [t.publishedAt, date(selectedVersion.publishedAt)],
                      [t.operator, selectedVersion.operator || t.system],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-neutral-500">{label}</dt>
                        <dd className="mt-1 break-words text-sm">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <div className="mt-6 flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void clone(selectedVersion.id)}
                      className={button}
                    >
                      {spinner(`clone-${selectedVersion.id}`) || (
                        <Copy className="h-4 w-4" />
                      )}
                      {t.clone}
                    </button>
                    <button
                      type="button"
                      disabled={
                        busy || selectedVersion.statusCode === "published"
                      }
                      onClick={() => void publish(selectedVersion.id)}
                      className={primaryButton}
                    >
                      {spinner(`publish-${selectedVersion.id}`) || (
                        <Rocket className="h-4 w-4" />
                      )}
                      {t.publish}
                    </button>
                  </div>
                </aside>
              ) : null}
            </div>
          ) : null}

          {activeTab === "create" ? (
            <div className="grid gap-8 lg:grid-cols-2">
              <form
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  createDraft();
                }}
              >
                <div className="mb-6 flex items-center gap-3">
                  <div className="rounded-xl bg-emerald-50 p-2.5 text-emerald-600 dark:bg-emerald-950/40">
                    <Plus className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold">{t.createManual}</h3>
                  </div>
                </div>
                <div className="space-y-4">
                  <label
                    className="block text-sm font-medium"
                    htmlFor="ranking-version-name"
                  >
                    {t.versionName}
                    <input
                      id="ranking-version-name"
                      value={createName}
                      onChange={(event) => setCreateName(event.target.value)}
                      placeholder={t.versionPlaceholder}
                      className={`mt-2 ${input}`}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-4">
                    <label
                      className="block text-sm font-medium"
                      htmlFor="ranking-year"
                    >
                      {t.year}
                      <input
                        id="ranking-year"
                        type="number"
                        min="2000"
                        max="2100"
                        step="1"
                        value={createYear}
                        onChange={(event) => setCreateYear(event.target.value)}
                        className={`mt-2 ${input}`}
                      />
                    </label>
                    <label
                      className="block text-sm font-medium"
                      htmlFor="ranking-month"
                    >
                      {t.month}
                      <Select
                        id="ranking-month"
                        value={createMonth}
                        onValueChange={value => setCreateMonth(value)}
                        className={`mt-2 ${input}`}
                      >
                        {Array.from({ length: 12 }, (_, month) => (
                          <option key={month} value={month + 1}>
                            {new Intl.DateTimeFormat(locale, {
                              month: "long",
                            }).format(new Date(2026, month, 1))}
                          </option>
                        ))}
                      </Select>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className={`${primaryButton} mt-2`}
                  >
                    {spinner("create") || <Plus className="h-4 w-4" />}
                    {t.createButton}
                  </button>
                </div>
              </form>
              <article className="rounded-xl border border-neutral-200 bg-neutral-50 p-5 dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center gap-3">
                  <Sparkles className="h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <h3 className="font-semibold">{t.createAi}</h3>
                  </div>
                </div>
                {latestAiVersion ? (
                  <div className="mt-6 border-t border-neutral-200 pt-5 dark:border-neutral-700">
                    <h4 className="font-medium">
                      {versionName(
                        latestAiVersion.name,
                        latestAiVersion.sourceType,
                      )}
                    </h4>
                    <p className={`mt-2 ${muted}`}>
                      {t.generated}: {date(latestAiVersion.generatedAt)}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void clone(latestAiVersion.id)}
                      className={`${button} mt-5`}
                    >
                      {spinner(`clone-${latestAiVersion.id}`) || (
                        <Copy className="h-4 w-4" />
                      )}
                      {t.clone}
                    </button>
                  </div>
                ) : (
                  <p
                    className={`mt-6 rounded-xl border border-dashed border-neutral-300 p-4 dark:border-neutral-700 ${muted}`}
                  >
                    {t.noAi}
                  </p>
                )}
              </article>
            </div>
          ) : null}
        </div>
      </section>

      {editingItem ? (
        <dialog
          ref={dialogRef}
          aria-labelledby="ranking-edit-title"
          onCancel={() => setEditingItem(null)}
          className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-0 text-neutral-900 shadow-2xl backdrop:bg-black/50 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
        >
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              saveItem();
            }}
          >
            <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-5 dark:border-neutral-800">
              <h3 id="ranking-edit-title" className="text-lg font-semibold">
                {editingItem.id === "new" ? t.addItem : t.editItem}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                disabled={busy}
                className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                aria-label={t.close}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4 p-6">
              {feedback?.tone === "error" ? feedbackMessage : null}
              <label
                className="block text-sm font-medium"
                htmlFor="ranking-item-title"
              >
                {t.title}
                <input
                  ref={firstFieldRef}
                  id="ranking-item-title"
                  value={editingItem.title}
                  onChange={(event) =>
                    setEditingItem({
                      ...editingItem,
                      title: event.target.value,
                    })
                  }
                  className={`mt-2 ${input}`}
                />
              </label>
              <label
                className="block text-sm font-medium"
                htmlFor="ranking-item-query"
              >
                {t.query}
                <input
                  id="ranking-item-query"
                  value={editingItem.query}
                  onChange={(event) =>
                    setEditingItem({
                      ...editingItem,
                      query: event.target.value,
                    })
                  }
                  className={`mt-2 ${input}`}
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label
                  className="block text-sm font-medium"
                  htmlFor="ranking-item-score"
                >
                  {t.score}
                  <input
                    id="ranking-item-score"
                    type="number"
                    min="0"
                    max="100"
                    step="0.1"
                    value={editingItem.score}
                    onChange={(event) =>
                      setEditingItem({
                        ...editingItem,
                        score: event.target.value,
                      })
                    }
                    className={`mt-2 ${input}`}
                  />
                </label>
                <label
                  className="block text-sm font-medium"
                  htmlFor="ranking-item-time"
                >
                  {t.displayTime}
                  <input
                    id="ranking-item-time"
                    placeholder={t.optional}
                    value={editingItem.displayTime}
                    onChange={(event) =>
                      setEditingItem({
                        ...editingItem,
                        displayTime: event.target.value,
                      })
                    }
                    className={`mt-2 ${input}`}
                  />
                </label>
              </div>
              <label
                className="block text-sm font-medium"
                htmlFor="ranking-item-url"
              >
                {t.sourceUrl}
                <input
                  id="ranking-item-url"
                  type="url"
                  placeholder="https://…"
                  value={editingItem.sourceUrl}
                  onChange={(event) =>
                    setEditingItem({
                      ...editingItem,
                      sourceUrl: event.target.value,
                    })
                  }
                  className={`mt-2 ${input}`}
                />
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-neutral-50 p-4 text-sm leading-6 dark:bg-neutral-900">
                <input
                  type="checkbox"
                  checked={editingItem.hidden}
                  onChange={(event) =>
                    setEditingItem({
                      ...editingItem,
                      hidden: event.target.checked,
                    })
                  }
                  className="mt-1 accent-emerald-600"
                />
                {t.hideItem}
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 px-6 py-4 dark:border-neutral-800">
              {editingItem.id !== "new" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void remove(editingItem.id)}
                  className="inline-flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-red-600 disabled:opacity-40 dark:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                  {t.delete}
                </button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditingItem(null)}
                  className={button}
                >
                  {t.cancel}
                </button>
                <button type="submit" disabled={busy} className={primaryButton}>
                  {spinner(`save-${editingItem.id}`) || (
                    <Save className="h-4 w-4" />
                  )}
                  {t.save}
                </button>
              </div>
            </div>
          </form>
        </dialog>
      ) : null}
    </div>
  );
}
