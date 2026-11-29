import type { CapabilityEvidence, Operation, ProviderId } from "../types";

/** Parser proof never grants browser capability; runtime diagnostics require fresh origin proof. */
export const SOURCE_PARSER_EVIDENCE: Record<
  ProviderId,
  Partial<Record<Operation, CapabilityEvidence>>
> = Object.fromEntries(
  ["tuku", "dm5", "dumanwu", "rumanhua", "manben", "manhuagui"].map((id) => [
    id,
    Object.fromEntries(
      ["search", "detail", "catalog", "chapterImages"].map((operation) => [
        operation,
        {
          status: "available",
          context: "controlled_test",
          observedAt: "2026-11-16T00:11:00Z",
          validUntil: "2026-11-17T00:11:00Z",
          note:
            id === "dumanwu" && operation !== "search"
              ? "当前固定入口的真实目录、加载更多及封装图片列表数据已验证；章节 ID 保留不透明字符串。运行时能力须另用本站浏览器证据确认。"
              : id === "rumanhua" && operation === "search"
                ? "固定 www 搜索的真实正结果、空结果和错误响应已验证；请求客户端标识及源生成分页已核实。运行时阅读与下载能力按本站 origin 另行验证。"
                  : "保存的真实响应解析已验证；不代表本站运行时阅读或下载能力，实际闭环见独立浏览器记录。",
          reference: "outputs/manga-source-access-fixes-20261116/closed-loop-summary.json",
        },
      ]),
    ),
  ]),
) as Record<ProviderId, Partial<Record<Operation, CapabilityEvidence>>>;
