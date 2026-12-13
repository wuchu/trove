# Proposal

## Why

捕获面板（右侧 320px 的 Capture 面板）目前从头到尾都是文字：计数器、候选 URL 行、事件日志
（`packages/ui/src/capture/CapturePanel.tsx:241-304`）。连续抓取时用户只能看到数字上涨，看不到
抓到了什么；"抓取本页"的候选列表也只有一行截断的 URL 文本（`CapturePanel.tsx:281`），无法
判断该保存哪张图。用户反馈"抓取过程，看不到预览图，体验很差"正是这一结构性缺失。

数据其实已经具备：会话快照里保留最近 20 条已保存媒体（`recentItems`，含 `hash`/`mimeType`/
`size`/`sourceUrl`，`packages/desktop/src/capture/session-store.ts:137-148`），但没有任何 UI
消费它；扫描脚本也收集了图片尺寸和视频 poster。缺的只是展示链路：`capture.html` 的 CSP 只放行
`'self' data: blob:`（`packages/ui/pages/capture.html:7`），面板不会渲染任何图片；媒体库使用的
缩略图 URL（`/files/<hash>/thumbnail`）会按需生成，是最省事的预览来源。

## What Changes

- **最近保存缩略图网格**：捕获面板新增"最近保存"区块，渲染当前标签会话快照的 `recentItems`
  （最多 20 条，最新在前），图片与视频统一使用媒体库缩略图；重复项带角标；无内容时显示空态。
- **面板内大图预览**：点击缩略图在面板内打开大图（图片）或播放器（视频，带缩略图 poster），
  可关闭；不跳出主窗口、不切换标签。
- **抓取本页候选项带预览**：候选列表由纯文本行改为"缩略图 + 元信息 + 复选框"的行布局；
  缩略图按可见区域懒加载，经主进程用所属标签页的会话抓取并降采样为 data URL；抓取失败或
  `blob:` 等无法跨上下文加载的候选回退为类型图标，不阻塞选择与保存。
- **预览抓取边界**：单张候选预览输入上限 2 MB、单标签并发 4、结果 LRU 缓存、带页面来源
  Referer；预览请求**无副作用**——不附加调试器、不写 VFS、不发捕获事件、不改会话计数。
- **CSP 与契约**：`capture.html` 放行本机媒体服务（development 为 18776、production 为 18766，
  因此按 `localhost`/`127.0.0.1` 端口通配）；新增 `capturePreviewCandidate` IPC 及 preload/桥接
  类型；新增 CDP 驱动的端到端校验脚本；补齐中英文案。
- 明确不在本次范围内：标签栏 hover 预览（`tab-strip-foundation-and-identity` 已声明延后）、
  捕获过程中的实时页面截图预览、历史会话预览、AI/OCR 预览。

## Capabilities

### New Capabilities

- `desktop-capture-preview`: 捕获面板的视觉预览行为——最近保存项缩略图与面板内大图/视频预览、
  扫描候选缩略图的懒加载与回退、预览抓取的资源边界与无副作用约束、按标签页归属。

### Modified Capabilities

<!-- 无：capture-session 快照已包含 recentItems，desktop-browser-shell 的面板宽度/归属不变。 -->

## Impact

**受影响代码**

- `packages/ui/src/capture/CapturePanel.tsx` — 最近保存网格、候选行缩略图、大图预览层
- `packages/ui/pages/capture.html` — CSP 放行媒体库 HTTP 源
- `packages/ui/src/styles/shell.css` — 面板缩略图网格、候选行、预览层样式（986-1155 区域）
- `packages/desktop/src/ipc/contract.ts` — 新增 `capturePreviewCandidate` 通道
- `packages/desktop/src/preload.ts` + `packages/ui/src/bridge/types.ts` — 暴露新方法与类型
- `packages/desktop/src/main.ts` — 新 IPC 处理器：按 tab 解析 capture target，调用预览抓取
- `packages/desktop/src/capture/preview.ts`（新增） — 有界抓取、降采样、data URL、LRU 缓存
- `packages/i18n/src/locales/{zh,en}.ts` — 最近保存、空态、重复、预览、关闭等文案
- 复用：`packages/ui/src/console/media/utils/media.ts`（`buildVfsThumbnailUrl`/`buildVfsFileUrl`）、
  `packages/vfs` 现有按需缩略图、`packages/desktop/src/capture/local-target.ts` 的会话抓取

**受影响测试**：`packages/desktop/test/`（preview 边界与缓存、ipc-contract）、`packages/ui/test/`
（面板预览渲染与回退）；i18n parity 脚本。

**依赖**：无新增运行时依赖；缩略图沿用 VFS 懒生成（图片 sharp / 视频首帧 ffmpeg）。

**不受影响**：捕获管线与事件语义、会话持久化与计数、标签栏、权限队列、媒体库。
