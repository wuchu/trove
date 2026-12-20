# Tasks

## 1. 真机 spike（决策输入，不改仓库代码）

- [x] 1.1 在 `pnpm dev` 窗口打开抖音竖屏视频页，用只读 CDP 探针记录：正在播放 video 的祖先链（ tag/class/尺寸/含哪些控件层），确定满足 D1"恰好覆盖播放器且含控件、不含页面导航"的容器层级；验证手动 executeJavaScript 打 `position: fixed + rotate(90deg) + scale` 后画面铺满视口长边且控件随转、无裁切，记录选定选择器策略与 scale 公式（验证：dev 窗口肉眼可见旋转效果，结论回写 design.md D1）
- [x] 1.2 同法探测 B 站竖屏视频页（含其播放器容器结构与可能的自带 transform），确认同一容器上提策略适用或记录降级例外；结论回写 design.md（验证：B 站 dev 窗口实测旋转 + design 更新）
- [x] 1.3 验证滑动信息流换视频时节点复用/重建行为与捕获期 `play` 事件监听的接管可行性，确认 R4 的稳定切换窗口取值（验证：spike 脚本观察到新 video 起播即被接管、旧目标还原）

## 2. 配置层（app）

- [x] 2.1 `packages/app/src/types.ts` 新增 `portraitRotateByHost: Record<string, boolean>`（默认 `{}`）与 `normalizePortraitRotateByHost`（非法条目丢弃并 log），config-store 接入持久化；`packages/app/test/config.test.ts` 覆盖默认值、非法退化、往返持久化（验证：`pnpm test` app 套件绿）
- [x] 2.2 桌面端读取通道：desktop 侧按 `hostMatchesSuffix` 最长后缀解析当前 URL 是否启用旋转，补 `packages/desktop/test/` 解析用例（含子域命中、未配置为 off）（验证：desktop 测试绿，命令从仓库根运行）

## 3. 注入控制器（desktop）

- [x] 3.1 实现幂等控制器脚本模块（安装哨兵 install-once、目标发现 capture `play`/`pause`/`loadedmetadata` + rAF 合帧对账、D1 修订版旋转 video 元素本体并按固有比例换幅 `!important`、MutationObserver 抗样式重写、禁用时还原 inline style、`document.fullscreenElement` 让位、Esc 退出）；脚本独立文件组织，不内联进 main.ts（验证：`packages/desktop/test/portrait-rotate.test.ts` 绿，dev 窗口在抖音实测旋转/还原无残留）
- [x] 3.2 main 进程接线：浏览 WebContents `did-navigate(-in-page)` 按域名命中注入；`syncCaptureConfigFromApp` 热更新时向已开页面下发启停（未命中页仅 guarded 更新，不安装）；标签页随页面上下文销毁无残留监听（验证：dev 窗口开关域名后已打开页面即时生效/还原；`pnpm dev` 全流程无 console 报错）

## 4. 设置 UI（ui + i18n）

- [x] 4.1 `VideoDomainsEditor` 每行新增"旋转播放"勾选并接通 app RPC 读写，允许仅开旋转的条目；en/zh locale 补键（验证：dev 窗口设置页勾选后重启仍生效；`packages/ui/test/video-domains-editor.test.tsx` 扩展用例绿）
- [x] 4.2 设置页新增独立"视频"tab（`SettingsTabs` 顺序：通用/AI/采集/视频/存储/诊断）：新建竖屏旋转域名列表编辑器（只写 `portraitRotateByHost`），`VideoDomainsEditor` 与 `rowsFromDomains`/`domainsToRotateMap` 去掉旋转耦合，en/zh locale 补 tab 与文案键（验证：采集 tab 不再出现旋转开关；视频 tab 开关持久化并在进入命中域名时生效；`video-domains-editor.test.tsx` 更新后绿）
  - 2026-12-20 实测（dev:debug 实例，`verify-settings-video-tab.mjs`，CDP 9444）：tab 条顺序含「视频」；采集 pane 旋转开关数 0 且域名编辑器保留；视频 pane 渲染「竖屏旋转观看」卡片，添加 douyin.com 后 `portraitRotateByHost` 落库 `{"douyin.com":true}`；全量 `pnpm test` 173 文件绿。

## 5. 集成验证

- [x] 5.1 全量回归：`pnpm test`、`pnpm lint`、`pnpm format:check` 绿；对照 spec 五类场景在 dev 窗口逐项手测抖音与 B 站（启用/未启用域名、横屏不转、feed 滑动跟随、Esc/导航/全屏退出、录制开关互不绑定），记录结果（验证：命令全绿 + 手测清单通过；若发现 spec 与实况不符，回写 delta spec）
  - 2026-12-20 实机记录（dev 实例，`verify-portrait-rotate-live.mjs`）：抖音 720x1280 竖屏自动旋转为 986x555 铺满视口宽、横屏 1920x1280 播放中不旋转、feed 滚动切换新竖屏目标自动接管、Esc 还原且不停播、热更新启停即时生效/还原；B 站 BV1ZRUjzJE9F 294x640 → 986x453，站点控件保持站立。全屏让位场景由代码路径 + 单测覆盖，未实机触发。

## 6. 工具菜单快捷开关（ui + i18n，2026-12-20 追加）

- [x] 6.1 `Shell.tsx` 三点菜单：条目顺序改为 页内查找 / 缩小 / 放大 / 重置缩放（保留实时百分比），新增"视频自适应旋转"勾选项——勾选态 = 活动 tab 域名解析结果，点击翻转 `portraitRotateByHost[host]`（开启 true / 关闭 false，host 取 hostname 去 `www.` 前缀），trove:// 内页与无 http(s) host 置灰；renderer 侧镜像 `resolvePortraitRotate` 最长后缀语义为纯函数并补单测；en/zh locale 补键（验证：菜单顺序与勾选态单测绿；dev 窗口三点菜单目检顺序、抖音页勾选态正确）
- [x] 6.2 实测联动并更新 `packages/desktop/MANUAL-CHECKLIST.md` 更多菜单条目描述（验证：dev:debug 实例上菜单开→竖屏视频即时旋转、关→即时还原，设置页视频 tab 同步翻转；内页项置灰不可点）
  - 2026-12-20：`verify-tools-menu-rotate.mjs` 6/7——顺序/启用/开关联动配置/勾选态/关闭还原/内页置灰全过；"页面内即时旋转"一项因刚加载页无正在播放的 video 未接管（与 D6 无关），随 7.4 面板化复测。另发现真实缺陷：antd Dropdown 在 chromeView 内被页面 view 重加压住，真实鼠标点不到条目（见 D6，组 7 修复）。
  - 2026-12-20（随 7.4 收尾）：面板化后 12/12 ALL PASS，含"开→竖屏视频即时旋转、关→即时还原"页内断言。

## 7. 三点菜单独立覆盖层（desktop + ui，2026-12-20 追加）

- [x] 7.1 ui：新增 `packages/ui/pages/tools-menu.html` + `src/tools-menu/`（入口 main.tsx + ToolsMenuPanel 组件 + 样式）： dumb 渲染 main 推来的快照（条目顺序、图标/快捷键、勾选、置灰），黑玻璃菜单卡片锚定在快照给定 rect 下缘、钳制在窗口内；透明留白点击与 Esc 回报 close；条目点击回报 select(key)（验证：`packages/ui/test/tools-menu-panel.test.tsx` 快照渲染与回报用例绿）
- [x] 7.2 desktop：main 新增 `toolsMenuView`（`persist:ui` + preload，透明背景，覆盖整个内容区，模式同 capture/permission bubble）——`ensureToolsMenuView`/show/hide/raise，进 `contentOverlays()` 白名单与 EVENTS.glass 推送；contract + preload + bridge 类型新增 `IPC.toolsMenuState`（chrome→main：open/close + 快照与锚点）与 `IPC.toolsMenuAction`（panel→main→chrome 转发 select/close）；sender 信任校验同 `chromePopover`；切 tab、活动页 `did-start-loading`、omnibox 会话启动、窗口 resize 时自动关闭/重锚；chromeView `did-start-loading` 复位沿用现有逻辑（验证：`ipc-contract` 测试更新后全绿，`pnpm --filter desktop check:tabs` 等既有 harness 不受影响）
- [x] 7.3 `Shell.tsx`：移除 chromeView 内 antd `Dropdown`，更多 按钮改为——点击时取按钮 rect + 现有菜单模型（顺序/本地化/实时缩放百分比/旋转勾选与置灰，沿用 6.1 的状态与动作处理函数）调 `api.toolsMenuState({open:true, …})`；订阅 select 回报执行原 onClick 分支并关闭；打开期间 zoom/rotate 状态变化重推快照；保留 `setChromePopover('tools')` 抑制逻辑（验证：dev 窗口真实鼠标点击可命中条目，菜单在页面上方可交互）
- [x] 7.4 重写 `verify-tools-menu-rotate.mjs` 目标面板 webContents（真实覆盖层路径）复测 6.2 全部断言 + 菜单外点击关闭 + 切 tab 自动关闭；更新 `MANUAL-CHECKLIST.md` 更多菜单条目（独立浮层、页面上可点、菜单外/Esc/切 tab 关闭）；全量 `pnpm test`、`pnpm lint`、`pnpm format:check`、`openspec validate --strict` 绿
  - 2026-12-20：dev:debug 实测 12/12 ALL PASS（含页内即时旋转/还原、页面点击与切 tab 自动关闭、内页置灰）。修掉两处 harness 缺陷：`tabCreate` 返回值无 `tabId`（改经 `tabsGetState().activeTabId`）；抖音 feed 需真实 `mouseWheel` 事件翻页才有竖屏视频。全量：`pnpm test` 175 文件 1701 通过、`pnpm lint` 0 错、`pnpm format:check` 绿、`openspec validate --strict` 有效。

## Workflow follow-up

- 实施完成后走 `/opsx:apply` → 验证绿 → `/opsx:archive`（同步 delta specs 由用户确认范围）
