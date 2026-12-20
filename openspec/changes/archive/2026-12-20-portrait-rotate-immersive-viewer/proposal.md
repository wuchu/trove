# Proposal

## Why

按域名自动旋转竖屏视频在生产实测中暴露了不可接受的缺陷：接管后的 `position:fixed` 层吞掉滚轮事件导致 feed 卡死、直播卡片被误转（DOM 变体绕过了 `dySwiperSlide` 抑制），且"哪张会被转"对用户不可预期。用户决定重构为手动沉浸观看：把入口放到视频本身，进入/退出都由用户主动触发，并扩展到竖向照片。

## What Changes

- **BREAKING** 移除按域名自动旋转：删除 `portraitRotateByHost` 配置字段、设置「视频」tab（`RotateDomainsEditor`）、更多菜单「视频自适应旋转」项及桌面端配置驱动的注入接线。
- 页面内常驻观看器（纯事件委托哨兵，无配置开关）：鼠标悬停竖屏 `<video>`（固有宽高比 < 0.8）或竖向 `<img>`（自然高 > 宽）时，媒体角上浮现旋转按钮。
- 点击按钮进入沉浸模式：黑底 backdrop 盖住站点 UI（限网页内容区，不遮挡 Trove 自身 chrome），目标元素旋转 90° 按视口长边铺满居中。
- 退出路径：Esc 直接退出；鼠标移到页面顶部浮现 ✕ 按钮，点击退出；退出即完整还原元素样式并移除 backdrop/✕，可再次进入（取代原"一次性抑制"语义）。
- 支持竖向照片（图片帖），与视频同一进入/退出机制。

## Capabilities

### New Capabilities

（无——复用既有能力边界）

### Modified Capabilities

- `portrait-video-rotation`: 从"按域名自动旋转竖屏视频"重构为"手动沉浸观看竖屏媒体（视频+照片）"：hover 入口按钮、内容区全屏横屏、Esc/✕ 退出；删除域名解析、自动接管、直播卡抑制、一次性 Esc 抑制等需求。
- `app-config-store`: REMOVED「Portrait rotation host configuration」——`portraitRotateByHost` 字段退役。
- `desktop-browser-shell`: MODIFIED「Toolbar tools menu」——菜单去掉 视频自适应旋转 项，仅保留 页内查找/缩小/放大/重置缩放。

## Impact

- `packages/desktop/src/capture/portrait-rotate.ts`：重写为媒体沉浸观看器（hover 检测、按钮注入、沉浸进出、img 支持）；`video-mode.ts` 的 `resolvePortraitRotate` 删除。
- `packages/desktop/src/main.ts`：注入改为所有 http(s) 页面常装（did-navigate），删除 `portraitRotateByHost` 状态与 `syncCaptureConfigFromApp` 中的相关段落。
- `packages/app`：types + config-store 删字段与 normalize 及测试。
- `packages/ui`：设置「视频」tab 与 `RotateDomainsEditor` 移除（SettingsTabs 回到 通用/AI/采集/存储/诊断）；tools-menu 快照去掉 rotate 项；i18n 键增删（zh/en）。
- 测试与 harness：`portrait-rotate.test.ts`、`video-domains-editor`/settings、`tools-menu-panel`、`ipc-contract`、`config.test.ts` 相应更新；`verify-tools-menu-rotate.mjs` 重写为沉浸观看器实测；`MANUAL-CHECKLIST.md` 更新。
- 已归档 change `portrait-video-rotation-view` 的主 spec 将被本 change 的 delta 覆盖修订。
