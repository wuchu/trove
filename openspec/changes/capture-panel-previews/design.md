# Design

## Context

- 捕获面板是独立 `WebContentsView`（`partition: 'persist:ui'`，`packages/desktop/src/main.ts:1874-1894`），
  页面入口 `capture.html` 有自己的 CSP（`packages/ui/pages/capture.html:7`），当前只允许
  `'self' data: blob:` 图片。
- 会话快照已经返回最近 20 条已保存媒体 `recentItems`（`hash`/`mimeType`/`size`/`sourceUrl`/
  `capturedAt`/`duplicate`，`packages/desktop/src/capture/session-store.ts:137-148`），面板按标签页
  缓存快照（`CapturePanel.tsx:68-115`），但从未渲染这些条目。
- "抓取本页"候选由页面脚本产出 `MediaCandidate`（`url`、`kind`、`width/height`、`label`），
  面板只渲染一行截断文本（`CapturePanel.tsx:258-286`）。
- 媒体库缩略图走本地 HTTP：`/files/<hash>/thumbnail?size=small|medium|large`，VFS 在首次请求时
  用 sharp（图片）或 ffmpeg 首帧（视频）懒生成（`packages/vfs/src/api.ts:611-630`）。
- `media://` 协议已注册到 `persist:ui`（`main.ts:5484`），但缩略图分支只 `statSync` 预生成文件，
  不会按需生成（`packages/desktop/src/media-protocol.ts:99-119`），新抓到的媒体多半 404。
- 每个页面 tab 的抓取 target 提供带页面会话的 `PageFetcher`
  （`packages/desktop/src/capture/local-target.ts:96-138`），`fetchBytes` 有字节上限但 `timeoutMs`
  目前被忽略。

## Goals / Non-Goals

**Goals:**

- 抓取过程中立刻能看到"抓到了什么"：已保存项缩略图 + 扫描候选缩略图。
- 面板内可放大/播放，无需跳到媒体库或切换标签。
- 预览链路有界、失败可降级，不影响采集管线。
- 复用已有缩略图与页面会话能力，不新增运行时依赖。

**Non-Goals:**

- 标签栏 hover 预览（`tab-strip-foundation-and-identity` 已明确延后）。
- 抓取中的实时页面截图（`capturePage`）、历史/跨会话预览、AI/OCR 标签。
- 新的缩略图服务、缩略图持久化格式变化、抓取事件结构变化。

## Decisions

### D1 已保存项缩略图使用媒体库 HTTP 端点，而不是 `media://`

`recentItems` 只有 `hash`，直接用 `http://<backend>/files/<hash>/thumbnail?size=large` 渲染（400px，
覆盖 2x DPR 的 140px 卡片；`small` 在 Retina 下明显糊），
首次加载触发 VFS 懒生成；视频自动得到首帧缩略图。面板通过 `backendGetInfo().httpBaseUrl`
刷新媒体库基址（复用 `console/runtime.ts` 的 `getMediaBaseUrl`/`refreshMediaBaseUrl`，
默认 `http://localhost:18766`）。`capture.html` 的 `img-src`/`media-src` 放行
`http://localhost:* http://127.0.0.1:*`：开发 profile 的 HTTP 端口是 18776、生产是 18766，
写死单一端口会在 dev 下被 CSP 拦截；通配仍限定本机，且 URL 只来自 `backendGetInfo`。

- 放弃 `media://`：缩略图分支不生成文件，刚保存的 hash 会 404。
- 放弃在 ingest 阶段预生成缩略图：改动 VFS 管线，且每张保存都付出解码成本。
- 大图预览直接使用 `/files/<hash>` 原始文件；视频用 `<video controls poster=缩略图>`，
  HTTP 端点已支持 range。

### D2 面板直接消费现有 `recentItems`，不扩展快照

`CaptureSessionSnapshot.recentItems` 字段足够渲染（hash、mime、size、duplicate）。面板按
tabId 存储快照，`onCaptureState` 每到一次就重建网格；不新增 IPC、不改会话存储结构。
重复项由 `session-store.apply()` 写入 `recentItems`（`duplicate: true`），直接映射角标。

### D3 候选缩略图经主进程抓取为 data URL

新增 IPC `desktop:capture-preview-candidate`（入参 `{ tabId, url, pageUrl }`）：

1. 校验 `isTrusted(event)`、`tabId` 可解析、`url` 为绝对 `http:`/`https:`；
2. 通过 `captureTargetForTab(tabId)` 取该标签页的 `PageFetcher`，调用
   `fetchBytes(url, { headers: { Referer: origin(pageUrl) + '/' }, maxBytes: 2MiB, timeoutMs: 8000 })`；
   复用 `local-target.ts` 中已有的 referer 规则；
3. `nativeImage.createFromBuffer` 解码，空图即失败；长边缩放到 192px（覆盖 2x DPR 的小行图），
   输出 PNG data URL；
4. 返回 `{ ok, dataUrl }` 或 `{ ok: false, error }`，错误只做粗分类（too-large/invalid/network），
   不回传完整 URL。

渲染端：`data:` 候选直接作为 `<img src>`（CSP 已允许），不经过 IPC；`blob:` 无法跨上下文，
回退类型图标；http(s) 走懒加载（`IntersectionObserver` 观察候选行，可见才请求，每个 URL 只请求一次）。

**为什么不用渲染进程直接加载远程图**：CSP 不能为任意 https 源开口子；主进程可复用页面会话
cookie、限制字节与并发，并避免把页面 URL 暴露给第三方。

### D4 预览抓取的有界策略

- 主进程 `capture/preview.ts`：按 tab 的并发信号量上限 4；成功结果 LRU（100 条，按 URL）；
  同 URL 的并发请求合并到同一个 promise。
- 为 `LocalPageFetcher.fetch/fetchBytes/fetchRange` 补上 `signal`/`timeoutMs`（`FetchOptions`
  增加可选 `signal`），超时即中止，顺带修正现有未被使用的 `timeoutMs` 配置。
- 失败不进入 LRU；渲染端每行只请求一次，扫描重新执行时状态重置，避免重试风暴。
- 单条预览内存上限：输入 2 MiB，输出 PNG 通常 20-60 KB；100 条缓存约数 MB。

### D5 面板结构与交互（320px 宽）

- 顺序：控制区 → 状态/计数器 → **最近保存**（两列瀑布流：保留每张图原始比例，
  高度限制在 48–260px、极端比例 `object-fit: cover` 裁切；8px 圆角、10px 间距、
  重复角标、IMG/VID + 大小的页脚，空态）→ 抓取本页/保存选中 →
  候选列表（48px 缩略图 + 元信息 + 复选框）→ 事件日志。
- 缩略图 `onError` 或生成中：显示类型图标/骨架占位，不展示破图。
- 点击已保存项：面板内覆盖层展示大图或视频播放器，`Escape` 或关闭按钮退出；
  覆盖层限定在面板 bounds 内，不做焦点陷阱，不阻塞开始/停止等控制。
- 候选缩略图与已保存缩略图分离：前者是 data URL，后者是 HTTP URL，回退逻辑各自独立。

### D6 IPC/桥接与文案

- `contract.ts` 增加 `capturePreviewCandidate: 'desktop:capture-preview-candidate'`；
  `preload.ts` 暴露 `capturePreviewCandidate(input)`；`bridge/types.ts` 增加入参与返回类型。
- 新文案（zh/en 同步，过 `scripts/check-i18n-parity.ts`）：
  `capture.recent.title`、`capture.recent.empty`、`capture.recent.duplicate`、
  `capture.preview.close`、`capture.preview.unavailable`、`capture.preview.loading`。
- 纯函数（缩略图 URL 构造、候选预览状态归约）拆到 `packages/ui/src/capture/preview.ts`，
  便于 Vitest 单测。
- 端到端校验沿用仓库的 CDP 检查脚本模式（`scripts/check-*-*.mjs`）：临时 profile + 本地 HTTPS
  图片页，验证抓取、缩略图、大图、扫描预览与计数不变。

### D7 预览必须无副作用

只使用 `PageFetcher`（底层 `webContents.session.fetch`），不实例化 `PageSession`、不 attach
debugger；不调用 VFS 写入；不 `session.record()`。停止态会话仍可查看既有缩略图（HTTP 只读）。

## Risks / Trade-offs

- **缩略图端口/后端未就绪**：首次打开面板可能拿不到 `httpBaseUrl`。用默认 `localhost:18766`
  兜底，`onError` 降级；不阻塞面板。
- **视频缩略图首次请求慢**（ffmpeg 抽帧）：显示骨架；超时或失败回退类型图标。
- **CSP 放宽**：放行本机任意端口的媒体服务（兼容 dev/prod 端口差异），不引入远程源；
  缩略图 host 始终来自 `backendGetInfo`。
- **主进程代抓远程图**：URL 来自用户正在浏览的页面，页面本身已能请求；仍限制 http(s)、字节、
  并发，避免被大量候选拖垮；不记录完整 URL 日志。
- **320px 面板信息密度**：缩略图网格限制 2 列、候选行固定高度，日志区保持滚动，避免挤压控制区。
- **缓存内存**：按条数与输出尺寸双重限制；失败不缓存，防止一次扫描把内存打满。
