# Tasks

## 1. 页面会话预览抓取（主进程）

- [x] 1.1 `FetchOptions` 增加可选 `signal`，让 `LocalPageFetcher.fetch/fetchBytes/fetchRange` 在传入 `timeoutMs` 时用 `AbortSignal` 中止；新增 `packages/desktop/test/capture-fetch-bounds.test.ts` 用假 `session.fetch` 验证成功、超时中止、超限拒绝，`pnpm vitest run packages/desktop/test/capture-fetch-bounds.test.ts` 通过
- [x] 1.2 新增 `packages/desktop/src/capture/preview.ts`：http(s) 校验、来源 referer、`fetchBytes` 2 MiB 上限、`nativeImage` 解码并缩放到 192px 长边、PNG data URL、按 tab 并发上限 4、成功结果 LRU 100 条、同 URL in-flight 合并；在 `packages/desktop/test/capture-preview.test.ts` 按 `favicon.test.ts` 的 `vi.mock('electron')` 方式覆盖上述分支并通过
- [x] 1.3 `packages/desktop/src/ipc/contract.ts` 增加 `capturePreviewCandidate: 'desktop:capture-preview-candidate'`，`preload.ts` 暴露 `capturePreviewCandidate(input)`，`packages/ui/src/bridge/types.ts` 增加入参与返回类型；更新 `packages/desktop/test/ipc-contract.test.ts` 验证通道存在且已注册，`pnpm vitest run packages/desktop/test/ipc-contract.test.ts` 通过
- [x] 1.4 `main.ts` 注册处理器：`isTrusted` + `tabId` 解析 + 非 http(s) 拒绝，经 `captureTargetForTab(tabId)` 调用 `preview.ts`，不 attach debugger、不写 VFS、不发捕获事件；验证 `pnpm vitest run packages/desktop/test/capture-service.test.ts packages/desktop/test/capture-preview.test.ts` 通过且无副作用断言覆盖

## 2. 面板缩略图基础

- [x] 2.1 新增 `packages/ui/src/capture/preview.ts`：缩略图 URL（`/files/<hash>/thumbnail?size=small`）、原始文件 URL、字节格式化、候选预览状态归约（idle/loading/ready/fallback）；在 `packages/ui/test/capture-preview.test.ts` 覆盖 URL 拼接与状态迁移并通过
- [x] 2.2 `CapturePanel` 挂载时调用 `refreshMediaBaseUrl()`（`packages/ui/src/console/runtime.ts`）并在其后重建缩略图 URL，失败时保持默认 `http://localhost:18766`；扩展 `packages/ui/test/capture-preview.test.ts` 验证基址刷新后的 URL 变化

## 3. 最近保存缩略图与大图预览

- [x] 3.1 `CapturePanel.tsx` 渲染 `capture.recentItems`（最新在前）为两列瀑布流：保留原图比例（高度限制 48–260px）、400px 缩略图、类型/大小页脚、重复角标、`onError` 回退类型图标、空态文案；按 tabId 切换不串数据；扩展 `packages/ui/test/capture-preview.test.tsx`（jsdom）验证条目渲染、重复角标、空态与切 tab
- [x] 3.2 点击条目打开面板内预览层：图片用原始文件 URL，视频用 `<video controls poster=缩略图>`，`Escape` 或关闭按钮退出，不改变活动 tab、不重载面板；扩展 `packages/ui/test/capture-preview.test.tsx` 验证打开/关闭与活动 tab 不变
- [x] 3.3 在 `packages/ui/src/styles/shell.css` 增加网格、封面、角标、预览层样式（限定 320px 面板内、日志区仍可滚动）；`pnpm build:ui` 通过，并用 `node scripts/check-capture-previews.mjs` 确认真实 320px 面板无横向溢出（scrollWidth ≤ clientWidth）

## 4. 抓取本页候选缩略图

- [x] 4.1 候选列表接入懒加载：`IntersectionObserver` 观察可见行、每个 URL 只请求一次、`data:` 直接渲染、`blob:`/失败回退类型图标；在 `packages/ui/test/capture-preview.test.ts` 覆盖“只请求可见项”“data:/blob: 分流”并通过
- [x] 4.2 候选行改为“复选框 + 48px 缩略图 + 元信息”布局并对接 `api.capturePreviewCandidate`，加载中显示骨架、失败不阻塞勾选与保存；扩展 `packages/ui/test/capture-preview.test.tsx` 验证缩略图请求参数（tabId/url/pageUrl）、加载与回退状态

## 5. CSP 与文案

- [x] 5.1 `packages/ui/pages/capture.html` 的 `img-src`/`media-src` 放行 `http://localhost:*` 与 `http://127.0.0.1:*`（development 端口 18776、production 18766，不能写死）；`node scripts/check-capture-previews.mjs` 断言缩略图与大图 `naturalWidth > 0`，无 CSP 拦截
- [x] 5.2 在 `packages/i18n/src/locales/{zh,en}.ts` 增加最近保存、空态、重复、加载、不可用、关闭文案；`pnpm i18n:check` 通过

## 6. 集成验证

- [x] 6.1 `pnpm test`、`pnpm lint`、`pnpm build:ui` 全部通过
- [x] 6.2 在 `BMR_PROFILE=development` 下用 `node scripts/check-capture-previews.mjs` 跑通端到端：连续抓取含图页面时网格出现缩略图、重复角标、点击放大并 Esc 关闭；扫描后候选预览加载；停止会话后网格保留；预览前后计数器与事件数不变；标签隔离由 `packages/ui/test/capture-preview.test.tsx` 覆盖

## 7. 校验脚本

- [x] 7.1 新增 `packages/desktop/scripts/check-capture-previews.mjs` 与 `check:capture-previews` 脚本；`node scripts/check-capture-previews.mjs` 退出码为 0

## Workflow follow-up

- 按项目评审要求完成后运行 `/opsx:archive` 归档本变更，并检查 `openspec/specs/desktop-capture-preview/spec.md` 的 Purpose 已正确落库。
