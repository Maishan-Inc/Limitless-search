# 漫画来源解析回归样本

这些文件是 2026-11-15、2026-11-16 诊断时保存的公开来源页面和响应，供 `providers.test.ts` 与 `node-extension.test.ts` 离线验证搜索、分页、目录及图片解析。测试只读取文本，不运行其中的网页脚本，也不请求图片。

原样本曾位于本地忽略目录 `outputs/manga-adapters-20261115/samples`、`outputs/manga-source-access-fixes-20261116` 和 `outputs/manga-node-extension-20261116`。这里只保留测试实际使用的 33 个文件，不包含 HTTP 响应头、环境配置或运行日志。将它们纳入版本控制后，全新检出和 GitHub Actions 均可运行相同测试。

样本是历史解析契约，不代表当前上游页面、图片签名或网络可用性。
