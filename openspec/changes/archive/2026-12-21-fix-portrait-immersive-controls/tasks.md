# Tasks

## 1. 判别实验（根因锁定）

- [x] 1.1 在 live dev 窗口（`pnpm dev`，抖音页）进入沉浸后，closeBtn 挂 pointerdown/click 探针 + `elementFromPoint` 快照，OS 级真鼠标点击 ✕ 位置，判定失效层，结论与证据记入 `diagnostics.md`
- [x] 1.2 判定结果：根因 = 站点自身 `-webkit-app-region: drag`（非原生视图、非站点 JS 拦截）；live 验证 no-drag 后真鼠标单击即退出。D4 不触发，design.md 已更新

## 2. 页内浮层加固（no-drag + 退出监听）

- [x] 2.1 `portrait-viewer.ts`：closeBtn/entryBtn 内联 `-webkit-app-region: no-drag !important`（主修复）；exit 点击改为 `window` capture 阶段监听并校验 `e.target` 属于 closeBtn；命中相关样式加 `!important`；同步 `packages/desktop/test/portrait-viewer.test.ts`（no-drag 断言、监听阶段、target 校验、拦截页 simulate 用例），`pnpm test` 全绿

## 3. 入口按钮顶缘重定位

- [x] 3.1 `portrait-viewer.ts` `positionEntry`：媒体可见框顶缘 + 水平居中略偏右 + 视口钳制；按钮尺寸/底色对齐 CLOSE_CSS；更新 `portrait-viewer.test.ts` 位置断言，`pnpm test` 全绿

## 4. 原生层让位（已作废）

- [x] 4.1 诊断证实事件消失于 Chromium app-region 层，非原生视图叠放：不实施 IPC / `lowerChromeBelowContent` 改动

## 5. 验证与收尾

- [x] 5.1 `verify-portrait-viewer.mjs` ✕ 点击改走 `Input.dispatchMouseEvent` 真实事件序列并新增 closeBtn target 断言；脚本对本地合成页跑通（`node packages/desktop/scripts/verify-portrait-viewer.mjs`）
- [x] 5.2 live 复验：窗口化与 macOS 原生全屏两种状态下，真鼠标点击 ✕ 均退出并还原；悬停竖屏媒体入口按钮出现在顶缘居中偏右且可点击进入；`pnpm test`、`pnpm lint` 通过
- [x] 5.3 delta rebase 至 theme-aware-immersive-backdrop 归档后的主 spec 文本（保留其全部场景名），`openspec validate fix-portrait-immersive-controls --strict` 通过

## Workflow follow-up

- 实施完成后运行 /opsx:apply 流程；验收通过后按需归档（先确保 theme-aware-immersive-backdrop 已归档 sync）
