import type { Language } from "./locale";

interface NavigationCopy {
  main: string; volume: string; extra: string; unknown: string; ranges: string;
  lock: string; unlock: string; locked: string; unlocked: string; toggle: string;
}
export const mangaNavigationCopy: Record<Language, NavigationCopy> = {
  zh: { main: "正篇", volume: "单行本", extra: "番外与附录", unknown: "其他章节", ranges: "章节分组", lock: "锁定操作面板", unlock: "解锁操作面板", locked: "已锁定操作面板", unlocked: "已解锁操作面板", toggle: "点按显示或隐藏阅读面板" },
  "zh-TW": { main: "正篇", volume: "單行本", extra: "番外與附錄", unknown: "其他章節", ranges: "章節分組", lock: "鎖定操作面板", unlock: "解鎖操作面板", locked: "已鎖定操作面板", unlocked: "已解鎖操作面板", toggle: "點按顯示或隱藏閱讀面板" },
  en: { main: "Chapters", volume: "Volumes", extra: "Extras and appendices", unknown: "Other chapters", ranges: "Chapter groups", lock: "Lock reader controls", unlock: "Unlock reader controls", locked: "Reader controls locked", unlocked: "Reader controls unlocked", toggle: "Tap to show or hide reader controls" },
  ja: { main: "本編", volume: "単行本", extra: "番外編と付録", unknown: "その他の章", ranges: "章のグループ", lock: "操作パネルをロック", unlock: "操作パネルを解除", locked: "操作パネルをロックしました", unlocked: "操作パネルを解除しました", toggle: "タップして操作パネルを表示または非表示" },
  ru: { main: "Главы", volume: "Тома", extra: "Дополнения и приложения", unknown: "Другие главы", ranges: "Группы глав", lock: "Заблокировать панель", unlock: "Разблокировать панель", locked: "Панель заблокирована", unlocked: "Панель разблокирована", toggle: "Нажмите чтобы показать или скрыть панель" },
  fr: { main: "Chapitres", volume: "Volumes", extra: "Bonus et annexes", unknown: "Autres chapitres", ranges: "Groupes de chapitres", lock: "Verrouiller les commandes", unlock: "Déverrouiller les commandes", locked: "Commandes verrouillées", unlocked: "Commandes déverrouillées", toggle: "Touchez pour afficher ou masquer les commandes" },
};
