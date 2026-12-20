# Proposal

## Why

用户在 Trove 里浏览抖音、B 站这类站点时，竖屏 `<video>` 只占横向视口中间一条窄列（如 1080×1920 视频在 16:9 视口内仅约 21% 面积），大量空间被黑边浪费。配合横置显示器（macOS 屏幕旋转 90°）的使用场景，把这些页面的 video 元素旋转 90° 铺满视口长边，可将视频内容放大到约 3 倍可视面积。

## What Changes

- 桌面端新增"竖屏视频旋转观看"能力：按域名开关命中后，向页面注入常驻控制器，找到当前播放中的最大竖屏 `<video>`，将其（连同播放器容器）旋转 90° 并缩放铺满视口，形成横躺的最大区域画面。
- 支持随 SPA 换节点（信息流滚动）持续跟随；提供退出路径（Esc/手动关闭、离开命中域名、页面原生全屏时让位）。
- app 配置新增 `portraitRotateByHost` 持久化字段，复用现有 host 后缀最长匹配解析惯例（与 `videoCaptureByHost` 同一套 `hostMatchesSuffix` 语义）。
- 设置页新增独立"视频"tab，内含竖屏旋转域名列表（每域"旋转播放"开关），与采集 tab 的录制域名设置分离。
- 工具菜单（三点）调整：条目顺序改为 页内查找 / 缩小 / 放大 / 重置缩放，并新增"视频自适应旋转"勾选开关（直接翻转当前域名的 `portraitRotateByHost` 条目，内页置灰）。
- 工具菜单迁移为独立覆盖层面板（新增 `tools-menu.html` 页面 + `toolsMenuView`，常驻 `contentOverlays()` 白名单），修复 antd Dropdown 压在 chromeView 内被页面 view 遮挡导致真实点击失效的 z-order 缺陷。
- 不改动 MediaDetail 库内播放器；不改动视频录制/装配管线。

## Capabilities

### New Capabilities

- `portrait-video-rotation`: 浏览网页时按域名对竖屏 video 元素做旋转铺满观看的完整行为——域名解析与开关、目标元素选择、旋转呈现、生命周期与退出、设置页"视频"tab 开关、工具菜单快捷开关。

### Modified Capabilities

- `app-config-store`: 新增要求——app 配置持久化 `portraitRotateByHost`（host → enabled），缺失或非法时安全退化为空（默认全关），并向桌面端暴露读写。
- `desktop-browser-shell`: 修改"Toolbar tools menu"要求——条目顺序调整为 页内查找/缩小/放大/重置缩放，加入"视频自适应旋转"开关项；菜单改为独立覆盖层面板，真实鼠标点击在任意页面上方均可命中条目，选择/Esc/点击菜单外/切 tab/页面导航时自动关闭。

## Impact

- `packages/app/src/types.ts` / `config-store.ts`：新配置字段与 normalize。
- `packages/desktop/src/capture/`（或相邻新模块）：注入控制器脚本、按域名的注入时机（导航事件）与销毁。
- `packages/desktop/src/main.ts` / `ipc` / `preload`：Esc/手动切换（如做即时开关）与配置读取通道。
- `packages/ui/src/sections/settings/`（`SettingsTabs` + 旋转域名列表编辑器）+ i18n：新"视频"tab，per-domain"旋转播放"开关；`VideoDomainsEditor` 移除旋转列回归纯录制配置。
- `packages/ui/src/shell/Shell.tsx` + i18n：三点工具菜单顺序调整与"视频自适应旋转"开关项。
- 依赖一次真机 spike（抖音/B 站竖屏页 DOM 结构）确定旋转挂载层级（video vs 播放器 wrapper），结论回写 design。
