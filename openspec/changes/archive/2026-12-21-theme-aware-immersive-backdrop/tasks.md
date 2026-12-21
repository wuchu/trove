# Tasks

## 1. 沉浸查看器 backdrop 随主题

- [x] 1.1 在 `packages/desktop/src/capture/portrait-viewer.ts` 中将 `BACKDROP_CSS` 的固定 `#000` 拆为无底色样式，`enter()` 按 `matchMedia('(prefers-color-scheme: dark)')` 写入 `s.backdrop.style.background`（dark `#1F1F1F`，light `#EFEFEE`），并通过 CSSOM 设置避免站点 CSP 干扰。
- [x] 1.2 同文件：会话期注册 `MediaQueryList` 的 `change` 监听实时刷新 backdrop 底色，`exit()` 与其他 handler 一并移除；更新脚本头部注释（不再是 black backdrop）。
- [x] 1.3 更新 `packages/desktop/test/portrait-viewer.test.ts`：断言 backdrop 不再含固定 `#000`、含双主题色值与 change 监听清理；从仓库根运行 `pnpm test` 全绿。

## 2. 失败/404 页随主题

- [x] 2.1 `packages/desktop/src/trove-protocol.ts` 的 `notFoundResponse` 内联样式改为 `@media (prefers-color-scheme)` 双态（dark `#1F1F1F` 底浅色字，light `#EFEFEE` 底深色字，替换现 `#111`）。
- [x] 2.2 `packages/ui/pages/static/error.html` 的 `#111111` 背景改为主题双态（同样式媒体查询），验证：开发运行 `pnpm dev` 下访问一个失败的内部路由，切主题两侧渲染正确。
- [x] 2.3 `packages/desktop/src/main.ts` 的 `loadDevErrorPage` 背景同步双态（dev-only，改后以 `pnpm dev` 停掉 Vite 触发该页目检一次即可）。

## 3. 实机验证

- [x] 3.1 `pnpm dev` 起真实窗口：亮色主题下在本地合成竖屏视频页进入沉浸，确认浅色实色底、沉浸中切到暗色底色实时变深、Esc 退出无残留；暗色主题重复一遍。

## 4. OpenSpec 维护

- [x] 4.1 运行 `openspec validate theme-aware-immersive-backdrop --strict` 通过；实现完成后同步 delta 时，将 `openspec/specs/portrait-video-rotation/spec.md` 的 Purpose 中"黑底"措辞改为"随主题实色底"。

## Workflow follow-up

- 归档该 change（`/opsx:archive`，先 sync delta spec）并随下一轮改动提交。
