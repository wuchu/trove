# Proposal

## Why

Home 的页面标签栏目前只实现了 Chrome 标签能力的第一层，且实现得不完整：`BrowserTabState`
只有 11 个字段（`packages/desktop/src/ipc/contract.ts:218`），没有 favicon、音频状态和站点标识，
加载态只是把标题调暗（`packages/ui/src/styles/shell.css:186`），标签宽度是写死的
`width: 210px`（`packages/ui/src/styles/shell.css:137`），整条标签栏唯一的动效是关闭按钮的
透明度淡出。用户反馈"对比 Chrome 的 tab，功能少了很多功能和动效"是准确的。

更重要的是两个已成缺陷的键盘行为：`wireShortcuts`
（`packages/desktop/src/main.ts:2519-2557`）拦截了 `Cmd+L/R/[/]/I/F/缩放`，但**没有** `Cmd+T`
和 `Cmd+W` 分支，而这两个键只在 chrome 视图的 renderer 里监听
（`packages/ui/src/shell/Shell.tsx:604-611`）。因此当网页持有焦点——也就是用户绝大多数时间的状态——
`Cmd+T` 完全无效，而 `Cmd+W` 命中应用菜单的 `role: 'close'`（`packages/desktop/src/menu.ts:37`）
直接关闭整个窗口。这违反了 `desktop-browser-shell` 已有的要求："当内容视图持有键盘焦点时，
应用 SHALL 先于页面处理快捷键"以及"唯一起始页标签时关闭快捷键 SHALL 保持其打开"。

本变更先补齐标签栏的**基座 + 身份识别 + 轻量交互**，让手感和观感对齐 Chrome；把改动模型与
视图生命周期的规模化能力（固定、分组、拖拽排序、后台丢弃）留作后续变更。

## What Changes

- **标签状态基座**：`TabRecord`（当前只有 `{ id, closable }`，
  `packages/desktop/src/browser/tab-model.ts:1`）与 `BrowserTabState` 扩展出身份字段
  `faviconUrl`、`audible`、`muted`、`pendingUrl`（导航中未提交的 URL），并集中定义标签宽度算法。
- **Favicon**：监听 `page-favicon-updated`，取首个可渲染图标，缺失时回退为按域名派生的首字母色块。
- **加载指示**：加载中在 favicon 槽位显示旋转 spinner，替代现在把标题调暗的做法。
- **音频指示与静音**：使用 Electron 43 的 `audio-state-changed` 事件与
  `setAudioMuted()` 显示播放图标，点击切换静音（新增 `tabSetMuted` IPC）。
- **站点标识与标题兜底**：显示 `https`/`http` 协议色点，标题为空时显示域名而非"新标签"。
- **自适应宽度 + 动效包**：宽度按标签数量在容器内自适应（纯函数便于后续固定/分组扩展），
  增删与切换使用 `--motion-duration-*` / `--motion-ease-standard` 过渡；补上 hover 过渡、
  关闭按钮圆形底、抓取红点呼吸、激活标签指示条。
- **修复键盘归属**：把 `Cmd+T` / `Cmd+W` / 新增的标签快捷键移到主进程
  `wireShortcuts` 拦截，保证网页持焦时同样生效；`Cmd+W` 关闭当前标签而非窗口，
  唯一起始页标签保持不关闭。
- **新增标签快捷键**：`Ctrl+Tab` / `Ctrl+Shift+Tab` 前后切换、`← →`（标签持焦时）移动、
  `Cmd+1..8` 跳第 N 个标签、`Cmd+9` 跳最后一个、`Cmd+Shift+T` 重新打开最近关闭的标签。
- **标签右键菜单**：新建、复制标签、复制链接地址、关闭、关闭其他、关闭左侧、关闭右侧、
  重新加载、静音/取消静音。
- **BREAKING（键位）**：`Cmd+1..5` 从导航 rail 目的地区分改为跳转第 N 个标签；
  目的地快捷键迁移到 `Cmd+Shift+1..5`。
- 明确不在本变更范围内：固定标签、标签分组、拖拽排序、后台标签丢弃与内存治理、标签悬停预览。

## Capabilities

### New Capabilities

- `desktop-tab-strip`: Home 页面标签栏的标签身份呈现（favicon、加载、音频、站点、域名兜底）、
  标签条布局与宽度规则、标签键盘与右键交互，以及标签条动效约定。

### Modified Capabilities

- `desktop-global-navigation`: 数字键归属变更——`Cmd+1..8`/`Cmd+9` 归页面标签栏跳转，
  rail 目的地切换迁移到 `Cmd+Shift+1..5`；rail 五个目的地的顺序与语义不变。

## Impact

**受影响代码**

- `packages/desktop/src/browser/tab-model.ts` — `TabRecord` 扩展身份字段；新增最近关闭栈
- `packages/desktop/src/ipc/contract.ts` — `BrowserTabState` 新字段、`IPC.tabSetMuted` /
  `tabDuplicate` / `tabReopenClosed` / `tabActivateIndex`、`EVENTS.tabs` 语义
- `packages/desktop/src/main.ts` — `tabState()`(720)、`wireContentEvents()`(2559)、
  `wireShortcuts()`(2519)、`closeTab()`(2969)、新增 favicon 与 audio 事件接线
- `packages/desktop/src/preload.ts` + `packages/ui/src/bridge/types.ts` — 暴露新方法
- `packages/desktop/src/menu.ts` — 移除/替换 `role: 'close'` 的窗口关闭语义
- `packages/ui/src/shell/Shell.tsx` — 标签条渲染(999-1066)、快捷键处理(586-633)、右键菜单
- `packages/ui/src/styles/shell.css` — `.tab` 系列(118-265)宽度与动效规则
- `packages/i18n/src/locales/{zh,en}.ts` — 新增标签栏文案（需通过 `scripts/check-i18n-parity.ts`）

**受影响测试**：`packages/desktop/test/`（tab-model、ipc-contract）、`packages/ui/test/`
（标签条渲染与快捷键）。

**依赖**：无新增运行时依赖；favicon 用 Electron 内置 `nativeImage`/`net`，音频用
Electron 43 已有的 WebContents 音频 API。

**不受影响**：会话持久化格式（`session-store.ts` 保持 `version: 2`，本变更不新增持久化字段；
固定/分组/丢弃的 schema 迁移留给后续变更）；抓取管线、权限队列、AI 标签工具语义不变
（agent 标签获得同样的身份呈现）。
