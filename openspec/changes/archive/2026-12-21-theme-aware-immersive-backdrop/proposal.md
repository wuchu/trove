# Proposal

## Why

竖屏沉浸查看器的背景目前写死纯黑（`BACKDROP_CSS` 的 `#000`，spec 明文"不透明黑底"），浅色主题下进入沉浸时整屏突兀压黑；同样，`trove://` 的 404 页与 `error.html` 加载失败页也写死深色 `#111`，浅色主题下像渲染错误。用户要求这些页面背景改为跟随主题：深色用深、浅色用浅。

## What Changes

- 沉浸查看器 backdrop 从固定 `#000` 改为随主题的实色底：暗色主题深色底、亮色主题浅色底（对齐 `BgBase` 色值），复用注入脚本对 `prefers-color-scheme` 的读取与 `change` 监听，沉浸中切换主题实时换色，无需新增 IPC。
- 入口按钮与 ✕ 关闭按钮保持现有深色高对比浮层样式（浮在任意站点内容上，不随主题），此为明确非目标。
- `trove://` 未知路由的 404 页（`trove-protocol.ts` notFoundResponse）与 `error.html` 加载失败页背景、文字色改为随主题。
- dev 加载失败页（`loadDevErrorPage`）仅开发环境可见，随手对齐主题色，不单列 spec 行为。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `portrait-video-rotation`："Immersive landscape presentation" 的黑底改为随主题实色底，并新增沉浸中主题切换实时更新底色的场景；"Explicit exit restores the page" 中"移除黑底"措辞随行为同步。
- `desktop-internal-pages`："Internal scheme and route namespace" 与 "Internal page reload and failure" 的 not-found / retry 呈现增加随主题着色的要求。

## Impact

- `packages/desktop/src/capture/portrait-viewer.ts`：`BACKDROP_CSS` 颜色由注入表达式按 `prefers-color-scheme` 决定；会话中监听主题变化刷新 backdrop。
- `packages/desktop/src/trove-protocol.ts`：notFoundResponse 内联样式改用 `prefers-color-scheme` 双态。
- `packages/ui/pages/static/error.html`：硬编码 `#111111` 改为双主题。
- `packages/desktop/src/main.ts`：`loadDevErrorPage` 同步双态（dev-only）。
- `packages/desktop/test/portrait-viewer.test.ts`：现有黑底断言改为主题双态断言。
- 无新 IPC、无偏好存储变更；`nativeTheme.themeSource` 已保证网页侧 `prefers-color-scheme` 跟随应用主题（desktop-theme-system 既有约束）。
