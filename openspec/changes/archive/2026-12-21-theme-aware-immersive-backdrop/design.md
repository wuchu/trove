# Design

## Context

见 `proposal.md` 的 Why。当前状态：

- 注入脚本 [portrait-viewer.ts:47](packages/desktop/src/capture/portrait-viewer.ts#L47) 的 `BACKDROP_CSS` 写死 `background:#000`，通过 `setAttribute('style', …)` 落到 backdrop 元素上。
- `applyNativeTheme`（[main.ts:1602](packages/desktop/src/main.ts#L1602)）把 `nativeTheme.themeSource` 设为应用的解析主题模式，且该值是 Chromium 全局的——所有第三方页面的 `prefers-color-scheme` 已随应用主题联动（desktop-theme-system 既有 requirement "Native controls" 已约束）。
- not-found 内联页（[trove-protocol.ts:93](packages/desktop/src/trove-protocol.ts#L93)）与 [error.html](packages/ui/pages/static/error.html) 写死 `#111`；dev 失败页（[main.ts:464](packages/desktop/src/main.ts#L464)）同样写死。
- 主题色值对：dark `#1F1F1F`、light `#EFEFEE`（`THEME_WINDOW_BACKGROUNDS` / palette `BgBase`）。

## Goals / Non-Goals

**Goals:**

- 沉浸 backdrop 与三类失败/404 页背景随应用主题切换，含沉浸会话进行中的实时切换。
- 注入脚本不新增 IPC 通道，不改安装/刷新协议。

**Non-Goals:**

- 入口按钮、✕ 按钮、hover 预览的深色浮层样式不变（specs 已定为独立 requirement）。
- 不改窗口/glass 背景链路（已随主题）；不给站点页面强制换色。

## Decisions

**D1：backdrop 色用注入脚本内 `matchMedia('(prefers-color-scheme: dark)')`，不建 IPC。**
主题→`nativeTheme.themeSource`→页面 `prefers-color-scheme` 的链路已存在且被 spec 约束，注入脚本直接消费即可，第三方 tab 视图（sandbox、无 preload）也天然可用。备选：主进程在 `appSetTheme` 时向所有 page tab `webContents.send` 主题事件——被否，需要新 IPC 契约、且要遍历已销毁视图，复杂度无收益。

**D2：实时切换用会话期 `MediaQueryList.addEventListener('change')`，不用注入 `<style>` + `@media`。**
`enter()` 时按当前 matchMedia 结果设置 backdrop 色，注册 change 监听更新 `s.backdrop.style.background`（CSSOM 属性写入），`exit()` 随其他 handler 一并移除。备选：注入全局 `<style>` 媒体查询——被否，站点 CSP `style-src` 无 `'unsafe-inline'` 时会整块失效，CSSOM 路径不受该限制。

**D3：色值直接内嵌脚本常量 `#1F1F1F` / `#EFEFEE`，与 palette 对齐并在测试中锁定。**
注入上下文拿不到 CSS 变量（第三方页面根上无 `--surface-app`）。备选：主进程把 palette 字符串传入 `buildPortraitViewerScript`——留作后续（若底色要开放设置再引）。

**D4：静态失败页（trove 404、error.html、dev 失败页）用 CSS `@media (prefers-color-scheme)` 双态。**
这些是应用自服务的 HTML，CSP 由我们控制（404 响应已带 `style-src 'unsafe-inline'`），媒体查询足够且零 JS。error.html 在 `persist:ui` 分区也可读 `desktop-console-theme` localStorage，但 `nativeTheme.themeSource` 已同步应用模式，媒体查询与 UI 一致性足够，不引入双源。

## Risks / Trade-offs

- [启动竞态：renderer 尚未 `setTheme` 时 `themeSource` 为 `system`，OS 浅色 + 应用强制暗色会短暂浅色] → 沉浸与 404 均是瞬时静态呈现，且 `bootThemeResolved` 在开窗前已 `applyNativeTheme`；实际窗口极小，接受。
- [第三方页面对 `change` 事件的媒体查询监听在旧 Chromium 内核行为] → Electron 30+ 均支持 `MediaQueryList.addEventListener`，测试覆盖 enter 前后各状态。
- [浅色底 + 视频自带白画面边缘对比度低] → 视频本体 z-index 高于 backdrop 且 cover 铺满，视觉上仅在裁切边缘可见；实测若嫌弱可在浅底上加 4% 内阴影，属后续微调。
- [backdrop 不再是纯黑遮蔽，浅色主题下站点浮层若比 backdrop z 更高会透出] → 现实现已将媒体 re-parent 到 body 且 backdrop z-index 为 int32 高位，风险与黑底版本相同。

## Migration Plan

纯行为微调，无数据/协议迁移。回滚即还原 `BACKDROP_CSS` 与静态页样式。
