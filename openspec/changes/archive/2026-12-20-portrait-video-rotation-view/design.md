# Design

## Context

见 proposal.md - Why。当前状态：Trove 向页面注入 JS 的既有通道是一次性 `executeJavaScript`（`packages/desktop/src/capture/one-shot.ts` 页面扫描、`pointer-media.ts` 光标媒体排序）；域名配置已有 `videoCaptureByHost` + `hostMatchesSuffix` 最长后缀匹配惯例（`packages/desktop/src/capture/video-mode.ts`、`packages/app/src/types.ts`）。硬约束：抖音 feed 视频为 MSE（blob src），页面外无法回放，因此旋转必须作用于页面内的活 video 元素；Chromium 对元素做 CSS transform 不受页面 CSP 限制（`executeJavaScript` 以主世界特权执行）。

## Goals / Non-Goals

**Goals:**
- 命中域名内，竖屏视频以站点原生交互（控件随画面一起旋转）铺满视口长边。
- 控制器常驻但低扰动：未命中域名零注入影响；命中但无合格目标时页面表现与原站一致。
- 与录制管线完全解耦，可独立开关。

**Non-Goals:**
- 不做 MediaDetail 库播放器旋转（已有讨论，另行提案）。
- 不做画面裁切填充（cover zoom）模式。
- 不改视频录制/装配、不新增存储字段以外的持久化。
- 不提供 270° 反向旋转（首版单向）。

## Decisions

### D1：旋转 video 元素本身（spike 实测后修订，容器上提被否决）
~~就地旋转站点播放器容器~~ 2026-12-19 真机 spike（dev 实例 + CDP，抖音 `/?recommend=1` 信息流 xgplayer 与 B 站观看页 bpx player）证实：**两站的播放器容器盒本身就是横屏形状**（抖音 854×638、B 站 668×376，竖屏内容在盒内 pillarbox + 模糊填充），旋转任何容器祖先都只是在转一个横盒，画面面积不会变大。实测有效方案：直接对 `<video>` 元素打样式——把盒尺寸换成内容固有比例的竖盒（`boxW = footprintH, boxH = footprintW`，其中 `footprintW = min(vw, vh·vh_nat/vw_nat)`），再 `position:fixed; left/top:50%; transform:translate(-50%,-50%) rotate(90deg)`。两站实测画面均横躺铺满视口宽度（986×555 / 986×453），页面导航、动作栏不受影响，撤除样式后布局无残留。

控件处理随实测改为：**站点控件保持站立**（抖音点赞列/底栏、B 站操作栏均为容器兄弟节点，不随转），叠加在旋转画面之上仍可点击，视为可用而非缺陷；spec 已同步修订。直播预览卡（抖音 feed 中 `直播中` 徽标卡片）首版排除，选择器需按 slide 文本过滤（注意普通 feed 播放器 class 也含 `LivePlayer_Preview`，不可用类名判直播）。

固定定位基准注意：抖音 slide 祖先链带 identity `transform: matrix(1,0,0,1,0,0)`，`position:fixed` 实际相对该变换祖先（即播放器区域盒）定位——实测效果等价（该区域≈视口内容区）；若实现中发现区域小于视口需要真视口定位，需同时清祖先 transform 并纳入还原备份。

### D2：常驻幂等控制器 + 捕获期 play 事件跟随
一次性 `executeJavaScript` 装一个幂等 IIFE（`window.__trovePortraitRotate` 安装哨兵），内部：
- 目标发现：`document.addEventListener('play', …, true)` 捕获期监听（video 的 play 不冒泡，capture 可拦）+ 节流后的对账（rAF 合帧，避免 feed 快速滑动时风暴）；spike 实测抖音 feed 切换是**复用同一批 video 节点**（旧节点 pause、新节点 play），故 `pause` 也需在监听清单内，作为"当前目标失效、等待重选"的信号；
- 存活：对播放器子树挂 MutationObserver 侦测 style 被站点重写，重写则重打（全部声明带 `!important`）；feed 换节点时旧目标还原、新目标接管；
- 还原：撤除时精确恢复安装前记录的 inline style，不留残余类。
相比轮询方案事件驱动在大 DOM 页面上开销低；相比在页面加 `<webview>` 包装不现实。

### D3：注入时机与开关通道在 main 进程
浏览 WebContents 的导航事件（`did-navigate` / `did-navigate-in-page` 稳定后）按当前 URL host 解析 `portraitRotateByHost`，命中即注入；设置变更（app RPC 推送或保存回执）时向已打开的命中页面追加一次 evaluate 做即时启停，关闭时执行控制器卸载路径。选 main 进程驱动而非 preload 常驻：与现有 capture 注入一致，且 preload 无法感知配置热更新。Esc 在控制器内监听（仅活动态劫持，处理完 stopPropagation 前先看 `document.fullscreenElement`，全屏让位逻辑同 in 控制器）。

### D4：配置形态 `portraitRotateByHost: Record<string, boolean>`
布尔而非对象：首版旋转无可调参数，避免为未来假设建壳（对照 `VideoCaptureHostConfig` 的两字段是有真实配置才成对象）。normalize 与 `normalizeVideoCaptureByHost` 并列实现，非法条目丢弃并 log（遵守 no-silent-catch）。设置 UI 直接复用 `VideoDomainsEditor` 行模型。2026-12-20 修订：旋转配置从采集 tab 共享行改为设置页独立"视频"tab——旋转域名列表编辑器只写 `portraitRotateByHost`，采集 tab 恢复纯录制配置，两份域名列表各自独立，天然允许仅开旋转不开录制的条目。

### D5：工具菜单快捷开关直接翻转域名配置（2026-12-20 追加）
菜单"视频自适应旋转"点击即写 `portraitRotateByHost[host] = !当前解析值`（host = 活动 tab hostname 去 `www.`），而非 per-tab 临时 override：热更新通道（D3）已负责向打开页面即时启停，配置翻转天然与设置页共享同一真相，无需新状态模型。勾选态取 `resolvePortraitRotate(activeTabUrl)`。trove:// 内页与无 host 页面置灰。顺序调整（页内查找/缩小/放大/重置）为纯渲染层排列，重置缩放保留实时百分比。

### D6：三点菜单改为独立覆盖层 WebContentsView（2026-12-20 追加，替代 chromeView 内 antd Dropdown）
真机实测暴露 z-order 缺陷：antd Dropdown 渲染在 chromeView 内，打开时 `bringChromeToFront()` 只是临时 `addChildView` 置顶，而 `contentOverlays()` 白名单不含 chromeView——页面 tab 任何一次重挂（`attachContentBelowOverlays`，SPA 加载期间频繁发生）都会把页面 view 插回 chrome 之上，真实鼠标点击全部落在页面 view，菜单看得见点不到（CDP 合成事件直发 webContents，掩盖了该缺陷）。

改为复刻采集面板/omnibox 面板的成熟模式：新增 `tools-menu.html` UI 页面 + 专用 `toolsMenuView`（WebContentsView，`persist:ui` 分区 + preload，透明背景），常驻注册进 `contentOverlays()`，菜单打开期间必然压在页面之上且可点击。分工：Shell 仍持有全部菜单状态（顺序、本地化文案、实时缩放百分比、旋转勾选/置灰），点击 更多 时连同锚点矩形一并推送快照给 main，main 转发面板并定位（锚点钳制在内容区内）；面板只负责渲染与交互——条目点击/Esc/菜单外点击回报 select/close，Shell 在 chrome 侧执行原有动作（查找/缩放/旋转翻转逻辑、D5 配置写入不迁移）。自动关闭：切换 tab、活动页开始导航、omnibox 会话启动时 main 收回面板。玻璃/主题态与 omniboxView 一样随 EVENTS.glass 下发。非目标：zoom 浮签与站点气泡暂不迁移（同一白名单已保证后续迁移可行）；不做原生 NSPanel（条目含分隔线/勾选/i18n/快捷键提示，ObjC 手绘成本远高于 JS 覆盖层，且覆盖层天然跨平台）。

## Risks / Trade-offs

- **R1 站点 CSS 对抗**：播放器容器样式由站点 SPA 运行时管理，可能与注入声明互相覆盖 → `!important` + MutationObserver 重打；最坏情形退化为短暂闪烁，不破坏播放本身。
- **R2 固定定位基准偏移**：~~容器上提选错层级~~ spike 已排除容器方案；残余风险为抖音 slide 的 identity transform 祖先使 fixed 相对播放器区域而非视口定位 → 实测区域≈视口内容区，可接受；实现时以"旋转后 video 矩形宽度 ≥ 视口宽 90%"作对账断言，不达标再清祖先 transform（还原时一并恢复）。
- **R3 横躺观感依赖显示器旋转工作流**：普通横屏显示器上首次使用者可能困惑 → 首版接受（用户明确要横躺），设置项文案注明"配合屏幕旋转 90° 使用"。
- **R4 feed 高速滑动时的接管闪烁**：换节点瞬间新旧目标交替 → 对账合帧 + 仅在稳定（如 150ms 无新 play 事件）后切换呈现。
- **R5 executeJavaScript 字符串脚本的维护性**：控制器脚本以模板字符串维护，超过 ~150 行应提取为独立 ts 源经构建注入，避免 main.ts 膨胀（仓库已有 similar 脚本组织方式则跟随）。

## Migration Plan

配置默认空对象即全关，无数据迁移；回滚 = 域名条目关闭旋转（或代码回退，无持久化残留）。开发期验证一律走 `pnpm dev` + development profile，真机 spike 用只读 CDP 探针，不改仓库代码。

## Open Questions

- 阈值 0.8 作为常量放置（ui 共享 vs desktop 本地）——不影响行为，实现时定。
- 关闭标签页/窗口销毁时控制器的显式卸载是否需要（页面上下文本身销毁已足够）——倾向不需要，验证后定。
