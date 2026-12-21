# Design

## Context

动机见 proposal.md - Why。现状约束：

- 注入脚本（`portrait-viewer.ts`）对全屏/非全屏行为完全一致，`enter()` 无 fullscreen 分支，所以 ✕ 在全屏下失效的差异只可能来自原生层或站点拦截，而非 JS 逻辑本身。
- 窗口原生层：`chromeView` bounds 为全窗口（[layout.ts:130](file:///Users/wuchu/Downloads/projecs/trove/packages/desktop/src/window/layout.ts)），平时经 `lowerChromeBelowContent()` 压在内容视图之下，但 `chromePopoverOpen` 或待确认对话框会把它整体抬起；另有原生 omnibox NSPanel 浮在窗口顶部。✕ 的页内位置（视口 y 14~54）换算到窗口坐标约 y 110~150，紧贴 96px chrome 条下缘。
- ESC 走键盘 focus 路由直达沉浸式 WebContents，鼠标走原生 hit-testing——"ESC 有效、✕ 无效"正是原生层抢事件的指纹。
- 现有 `verify-portrait-viewer.mjs` 用 CDP 合成点击，绕过 WebContentsView 叠放层级（已知盲区），测不出该缺陷。
- 基线依赖：`theme-aware-immersive-backdrop`（7/8 完成）改动了同一 spec 的 "Explicit exit restores the page" 与浮层样式需求。本 change 实施/归档前须在其之后 rebase delta 文本（保留其全部场景名）。

## Goals / Non-Goals

**Goals:**
- ✕ 在 macOS 原生全屏 + 真实鼠标下可靠退出（抖音等重拦截站点优先验证）。
- 入口旋转按钮出现在媒体可见框顶缘、水平居中略偏右，样式与 ✕ 一致。
- 验证路径升级为真鼠标，堵住 CDP 盲区。

**Non-Goals:**
- 不在沉浸会话内新增回转/换向控件（入口按钮位置对齐 ✕ 即可）。
- 不改沉浸进入/退出的整体机制、背景主题逻辑。
- 不处理站点自身 Fullscreen API 全屏（`document.fullscreenElement`）下的入口显示。

## Decisions

**D1：先判别实验，再定修复面。〔已执行，结论见 diagnostics.md〕**
实测根因 = 抖音页面在顶部中央覆盖层（`__isFullPlayer` 系）自带 `-webkit-app-region: drag`，
Chromium 在浏览器层把该像素的 mouseDown 转为窗口拖拽，JS 永远收不到事件（window capture 探针同样为零）。
非原生视图抢事件、非站点 JS 拦截。→ D2 升级为"no-drag + capture 监听"双保险，D4 不触发。

**D2：注入浮层声明 `no-drag` + 页内退出监听改 window capture 阶段。**
closeBtn/entryBtn 内联 `-webkit-app-region: no-drag !important`——这是把浮层从站点 drag 区挖出来的
唯一可靠手段（z-index 高不顶用）。在此基础上，`window.addEventListener('click', …, true)` 检查
`e.target` 属于 closeBtn 即 exit。窗口 capture 先于站点常挂的 document capture 拦截器执行；同时给 closeBtn/entryBtn 的 `pointer-events:auto` 用带 `!important` 的内联写入，抗站点 `* { pointer-events:none !important }` 类规则。备选：仅给 closeBtn 挂 bubble 监听（现状，可被 document capture stopPropagation 杀死）；`mousedown` 替代 click（改变交互语义，弃）。

**D3：入口按钮定位 = 媒体可见框顶缘 + 视口钳制。**
`positionEntry` 从右下钳制（bottom-48）改为：`top = r.top + 12`（钳 `≥8`），`left = r.left + r.width/2 + 24 - 18`（居中略偏右，减半径对齐图标中心；钳制到 `[8, innerWidth-44]`）。样式沿用 ENTRY_CSS 深色圆钮（与 CLOSE_CSS 同尺寸 40px、同底色），保持 theme-aware change 的"浮层不随主题"约束。

**D4（已作废）：全屏期间保证 chrome 层不压制内容。**
原设想"原生抢事件"未被实验证实——事件消失点在 Chromium app-region 层而非视图叠放层，
且未出现站点在 capture 早于我们拦截的情形。不实施 IPC / `lowerChromeBelowContent` 改动。

**D5：验证脚本走真鼠标路径。**
`verify-portrait-viewer.mjs` 的 ✕ 点击改为 `Input.dispatchMouseEvent`（CDP 输入管线，模拟真实事件序列到目标 renderer）并新增断言：closeBtn 收到的 click target 即按钮本身；同时保留 OS 截图人工核对顶缘按钮位置。原生叠放问题仍以 D1 的一次性实验结论为准（CDP 无法完全复现，见 Context）。

## Risks / Trade-offs

- [站点在 window capture 阶段也拦截且早于我们注册] → exit 监听与脚本重装同在 enter 时刻注册，晚于页面加载时的站点监听；实测抖音无此情形，若他站出现再议原生退出通道。
- [站点用更强规则覆盖我们的 no-drag] → 浮层样式全部内联 + `!important`，且 script 每次 run 重设；理论上站点无法在 app-region 上赢过内联 important（同级只能靠更精确命中的 no-drag/drag 嵌套，实验未见）。
- [顶缘入口按钮压住站点自身控件] → 规格本就允许覆盖站点 UI，且按钮仅在悬停时出现、点击即进入沉浸，可接受。
- [与 theme-aware-immersive-backdrop 的 delta 冲突] → 实施顺序上排在其归档之后，rebase 场景名后再 sync。
- [macOS 全屏下系统菜单栏下滑吃掉 y<~50 事件区] → ✕ 在窗口 y≈110 起，不在该带内；实验若意外复现，再调整 TOP_ZONE。

## Migration Plan

纯行为修复，无数据/配置迁移。回滚 = revert 单提交。

## Open Questions

- 判别实验若同时命中 D2 与 D4（双因），是否仍保留 D4 全部范围——按最小修复原则裁到实际抢事件的那一层。
