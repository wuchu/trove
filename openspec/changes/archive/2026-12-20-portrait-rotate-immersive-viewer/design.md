# Design

## Context

已归档的 portrait-video-rotation-view 实现了配置驱动的自动旋转：main 按 `portraitRotateByHost` 命中域名后向整页注入控制器，rAF 对账自动挑选播放中的竖屏 `<video>`。2026-12-20 生产实测暴露两个结构性缺陷：

1. 旋转后的 `position:fixed` 元素覆盖整个视口，吞掉滚轮事件，抖音 swiper 无法翻页（feed 卡死）；
2. 直播卡抑制依赖 `[class*="dySwiperSlide"]` 祖先 + 文本"直播中"，精选页 DOM 变体不匹配，直播卡被误转。

自动接管模型下这两个问题没有可靠解（站点 DOM 不可控）。用户拍板改为**手动沉浸观看**：入口按钮只在悬停竖屏媒体时出现，进入/退出全部由用户显式触发，并扩展到竖向照片。已确认分叉：删除全部按域名自动逻辑（含配置字段、设置「视频」tab、菜单项）；沉浸覆盖范围限网页内容区（页内实现，不动窗口合成层）。

现有资产可复用：`portrait-rotate.ts` 的旋转几何（`geometry`/`declaration`）、样式备份还原、MutationObserver 抗重写、哨兵幂等安装；组 7 的 tools-menu 覆盖层面板（本 change 只删 rotate 项）。

## Goals / Non-Goals

**Goals:**
- 悬停竖屏 video/img 浮现页内入口按钮，点击进入全屏横屏沉浸（黑底 + 旋转 90° 铺满内容区）。
- Esc 与顶部悬停 ✕ 双退出路径；退出完全还原、可重复进入。
- 移除 `portraitRotateByHost` 全链路（app 配置、main 接线、设置 tab、菜单项、renderer 镜像）。
- 常装哨兵对未命中页面近零开销（事件委托，无轮询）。

**Non-Goals:**
- 不做整窗口覆盖（不隐藏 Trove chrome、不动 WebContentsView 合成层）。
- 不做站点控件随转或自定义播放器 UI；不处理 `<canvas>`/背景图渲染的照片。
- 不保留任何按域名自动模式；不做沉浸会话的跨导航恢复。
- 滚轮/触摸板在沉浸中不穿透（沉浸即暂停浏览，退出恢复）。

## Decisions

### D1 控制器职责：从"对账器"改为"会话管理器"
`portrait-rotate.ts` 重写为 `portrait-viewer.ts`（同目录）。哨兵仍幂等安装，但不再有 `enabled` 全局态与 rAF 对账；改为：
- `pointerover`/`pointerout` 文档级委托判定悬停目标（video：`videoHeight>videoWidth && ratio<0.8 && readyState>=2`；img：`naturalHeight>naturalWidth && 尺寸>=最小阈值`），命中时在目标角上定位一个 fixed 入口按钮（rAF 跟随 rect，仅 hover 期间挂监听）；
- 按钮点击 → 进入会话：备份样式、插入 backdrop、复用现有 `geometry`/`declaration` 旋转铺满、插入顶部 ✕（默认隐藏，`pointerover` 顶部感应区浮现）；
- Esc / ✕ 点击 → 退出会话：还原样式、移除 backdrop/✕、清理监听。
**理由**：进入即用户意志，滚轮被盖住是可预期行为；直播卡由用户自己决定，不需要 DOM 嗅探。备选（保留自动模式并修 wheel 穿透）被否——站点 DOM 不可控是根因。

### D2 常装注入：所有 http(s) 页面 did-navigate 安装哨兵
删除 `portraitRotateByHost` 解析与 `syncCaptureConfigFromApp` 相关段落后，main 在每个浏览 WebContents 的 `did-navigate` 直接 `executeJavaScript` 安装（沿用现 hook 位置）。哨兵只注册 3 个 passive 委托监听 + 1 个 window resize，未 hover 时零 DOM 变更；`document.fullscreenElement` 存在时按钮不出现（原生全屏优先）。
**理由**：入口在页内，main 无法预知哪些页面有竖屏媒体。备选（hover 上报 main 再注入）多一次 IPC 往返且无收益。

### D3 照片支持：仅 `<img>` 元素
竖向照片按 `img.naturalHeight > naturalWidth` 判定，进入会话时按图片实际显示盒换算铺满（与视频同一 geometry 公式，用 `clientWidth/clientHeight` 替代固有比）。背景图/canvas 渲染的照片不做。
**理由**：抖音图集主体是 `<img>`；覆盖其他渲染方式收益低、误检率高。

### D4 配置与 UI 全链路删除
`portraitRotateByHost` 从 app types/config-store 移除（加载器对残留键宽容忽略）；设置「视频」tab 整体移除（该 tab 只有 `RotateDomainsEditor`），`SettingsTabs` 回到 通用/AI/采集/存储/诊断；tools-menu 快照 items 去掉 rotate 项（面板机制保留）；renderer 镜像 `portrait-rotate-match.ts` 与其测试删除。i18n：删除视频 tab 与菜单旋转项键，新增入口按钮 tooltip 与 ✕ 的键（zh/en 同步）。
**理由**：用户明确"全部移除，纯手动"。

### D5 沉浸层几何沿用 D1(旧) 结论
旋转对象仍是媒体元素本体（容器旋转不放大内容，旧 spike 已证）；backdrop 为 fixed inset:0 纯黑 z-index 低于媒体一层；媒体盒沿用 `min(innerWidth, innerHeight/ratio)` 公式铺满长边。入口按钮定位在媒体 rect 右下角内缩 12px，玻璃底样式与站点控件区分。

## Risks / Trade-offs

- **常装注入的站点兼容**：委托监听在极端站点上可能与自有 hover 逻辑冲突 → 监听全部 passive、按钮挂 `pointer-events:auto` 独立节点、异常静默降级（按钮不出现即回到旧行为）。
- **img 沉浸后站点重绘替换节点**（图集懒加载换 src/换节点）→ 沿用 MutationObserver + `isConnected` 检查，节点失效即静默退出会话。
- **hover 判定阈值**（最小尺寸）过小会把头像/表情误浮按钮 → 阈值取显示盒 ≥ 240×320 CSS px，实测抖音/B 站后再调。
- **删除面大**：配置字段、设置 tab、菜单项、镜像模块、多个测试与 harness 同时动，回归风险集中在 settings 与 tools-menu → 以 `pnpm test` 全量 + 重写后的 live harness 兜底。

## Open Questions

（无——分叉已由用户确认：纯手动、内容区覆盖。）
