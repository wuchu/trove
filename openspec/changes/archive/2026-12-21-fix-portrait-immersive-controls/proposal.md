# Proposal

## Why

竖屏沉浸查看器在真机上有两个体验缺陷：窗口进入 macOS 原生全屏后，顶部浮现的 ✕ 用真鼠标点击无法退出（只有 Esc 有效）；旋转入口按钮浮在媒体右下角，与 ✕ 的顶部出现方式不一致，视觉上突兀。CDP 合成点击绕过原生视图叠放层，现有 harness 测不出该失效。判别实验已定罪（见 diagnostics.md）：根因是站点页面自带 `-webkit-app-region: drag` 顶栏（抖音 `__isFullPlayer`），Chromium 在 JS 之前把该像素的 mousedown 转为原生窗口拖拽——注入浮层声明 `no-drag` 即可解，且窗口态同样受影响。

## What Changes

- 沉浸会话的 ✕ 退出按钮在任意窗口状态（含 macOS 原生全屏）与任意站点全局事件拦截下都必须响应真实鼠标点击：改为在 `window` capture 阶段监听退出点击，并加固按钮自身的命中样式。
- 先以真鼠标（CGEvent）在 live dev 窗口做判别实验，锁定 ✕ 失效是原生视图抢事件还是站点 capture 拦截；若确认原生层抢事件，则追加后备修复（沉浸期间确保 chrome 视图不压在内容之上）。
- 旋转入口按钮位置从媒体右下角改到媒体顶缘：水平居中、略偏右，样式与 ✕ 同款（顶部浮现的一致性）。
- 更新 `portrait-viewer.test.ts` 与 `verify-portrait-viewer.mjs`（真实鼠标路径），并同步 `portrait-video-rotation` spec。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `portrait-video-rotation`：
  - "Hover entry button for portrait media"——入口按钮浮现位置由"媒体角上"改为"媒体顶缘居中偏右"。
  - "Explicit exit restores the page"——补充 ✕ 在全屏窗口与站点拦截环境下仍可真实点击退出的行为约束。

## Impact

- `packages/desktop/src/capture/portrait-viewer.ts`（入口按钮定位、退出监听阶段、命中样式）。
- `packages/desktop/test/portrait-viewer.test.ts`（现有用例断言 + 新断言）。
- `packages/desktop/scripts/verify-portrait-viewer.mjs`（真鼠标点击路径）。
- 可能触及 `packages/desktop/src/main.ts`（仅当判别实验证明需原生层让位）。
- 基线依赖：`theme-aware-immersive-backdrop`（7/8）改动了同一 spec 的退出与浮层样式需求，本 change 的 delta 以其归档后的文本为基线。
