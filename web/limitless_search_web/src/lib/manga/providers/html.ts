import { parse, type DefaultTreeAdapterMap } from "parse5";
import { MangaRequestError } from "../errors";
import type { Operation, ProviderId } from "../types";

export type Node = DefaultTreeAdapterMap["node"];
export const attr = (n: Node, key: string): string =>
  "attrs" in n ? (n.attrs.find((a) => a.name === key)?.value ?? "") : "";
export const tag = (n: Node): string => ("tagName" in n ? n.tagName : "");
export const children = (n: Node): Node[] =>
  "childNodes" in n ? n.childNodes : [];
export const parent = (n: Node): Node | undefined =>
  "parentNode" in n ? (n.parentNode ?? undefined) : undefined;
export const hasClass = (n: Node, value: string): boolean =>
  attr(n, "class").split(/\s+/).includes(value);
export function findAll(root: Node, predicate: (n: Node) => boolean): Node[] {
  const result: Node[] = [],
    queue = [root];
  while (queue.length) {
    const n = queue.pop()!;
    if (predicate(n)) result.push(n);
    queue.push(...children(n).slice().reverse());
  }
  return result;
}
export const first = (
  root: Node,
  predicate: (n: Node) => boolean,
): Node | undefined => findAll(root, predicate)[0];
export function rawText(n: Node): string {
  return "value" in n && n.nodeName === "#text"
    ? n.value
    : children(n).map(rawText).join("");
}
export function text(n?: Node): string {
  if (!n || ["script", "style", "template", "noscript"].includes(tag(n)))
    return "";
  return (
    "value" in n && n.nodeName === "#text"
      ? n.value
      : children(n).map(text).join(" ")
  )
    .replace(/\s+/g, " ")
    .trim();
}
export function ancestor(
  n: Node,
  predicate: (n: Node) => boolean,
): Node | undefined {
  let p = parent(n);
  while (p) {
    if (predicate(p)) return p;
    p = parent(p);
  }
}
/** parse5 creates a data tree only: no document, resource loads, or script execution. */
export function document(
  body: string,
  id: ProviderId,
  operation: Operation,
): Node {
  if (!body.trim() || body.length > 2_000_000)
    throw new MangaRequestError(id, operation, "PARSE_FAILED");
  const root = parse(body);
  const title = text(first(root, (n) => tag(n) === "title"));
  const visible = text(first(root, (n) => tag(n) === "body"));
  if (/章节数据缺少/.test(visible) && /进行屏蔽处理/.test(visible))
    throw new MangaRequestError(id, operation, "UNAVAILABLE");
  if (
    /搜索繁忙|请求过于频繁|Too Many Requests/i.test(visible) ||
    /^\s*[\w$]+\s*\(\s*\{[^]*"msg"\s*:\s*"搜索繁忙"/.test(body)
  )
    throw new MangaRequestError(id, operation, "RATE_LIMITED");
  if (
    /^(?:404|403|500|502|503)\b|Access Denied|Just a moment|验证码|安全验证/i.test(
      title,
    ) ||
    /^(?:404|403|500|502|503)\b|^访问被拒绝/.test(visible)
  )
    throw new MangaRequestError(id, operation, "HTTP_ERROR");
  if (/^\s*[\w$]+\s*\(/.test(body) || /^\s*\{\s*"(?:msg|code)"/.test(body))
    throw new MangaRequestError(id, operation, "PARSE_FAILED");
  return root;
}
