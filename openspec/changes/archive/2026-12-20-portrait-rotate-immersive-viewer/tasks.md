# Tasks

## 1. 控制器重写（desktop，portrait-viewer）

- [x] 1.1 新建 `packages/desktop/src/capture/portrait-viewer.ts`：哨兵幂等安装（委托 `pointerover`/`pointerout` 判定竖屏 video/img、入口按钮节点与 rAF 跟随、进入/退出会话状态机、backdrop 与顶部 ✕、`isConnected` 失效静默退出、`document.fullscreenElement` 让位），复用旧 `geometry`/`declaration`/样式备份逻辑；删除 `portrait-rotate.ts` 与 `video-mode.ts` 中 `resolvePortraitRotate`（验证：`packages/desktop/test/portrait-viewer.test.ts` 绿——脚本构造、竖屏判定阈值（ratio<0.8、img 自然比、显示盒 ≥240×320）、进入/退出表达式、旧 enabled 语义不再出现）
- [x] 1.2 main 接线：所有 http(s) 浏览 WebContents `did-navigate` 常装哨兵；删除 `portraitRotateByHost` 状态、`syncPortraitRotateTab` 与 `syncCaptureConfigFromApp` 中相关段落（验证：dev 窗口抖音/普通页无控制台报错，未 hover 页面 DOM 无注入残留）

## 2. 配置与设置链路删除（app + ui）

- [x] 2.1 `packages/app`：types 与 config-store 移除 `portraitRotateByHost` 与 normalize，加载器对残留键宽容忽略；`config.test.ts` 更新（验证：app 测试绿，旧配置文件含该键可正常加载）
- [x] 2.2 `packages/ui` 设置页：移除「视频」tab 与 `RotateDomainsEditor`，`SettingsTabs` 回到 通用/AI/采集/存储/诊断；删除 renderer 镜像 `portrait-rotate-match.ts` 及其测试；i18n 删视频 tab/菜单旋转键、加入口 tooltip 与关闭键（zh/en 同步，`pnpm --filter i18n build`）（验证：`video-domains-editor.test.tsx`/settings 相关测试更新后绿；i18n parity 脚本绿）

## 3. tools-menu 收敛（ui + desktop）

- [x] 3.1 `Shell.tsx` 快照模型去掉 rotate 项与相关状态（`rotateByHost` 订阅、toggle 函数），菜单只余 查找/缩小/放大/重置缩放；`ToolsMenuItemKey` 联合类型删 `rotate`（contract + 测试）（验证：`tools-menu-panel.test.tsx`、`ipc-contract.test.ts` 更新后绿）

## 4. 实测与文档

- [x] 4.1 重写 `packages/desktop/scripts/verify-tools-menu-rotate.mjs` 为 `verify-portrait-viewer.mjs`：dev:debug 实例上抖音竖屏视频 hover→按钮出现→点击→旋转铺满+黑底→Esc 退出还原→再进入；顶部 hover→✕ 出现→点击退出；竖向照片（图集帖）同路径；横屏媒体无按钮；切 tab/导航清理无残留；tools-menu 无旋转项且其余项正常（验证：harness ALL PASS）
- [x] 4.2 更新 `packages/desktop/MANUAL-CHECKLIST.md`（竖屏沉浸观看条目替换原自动旋转条目；更多菜单条目去掉旋转项）；全量 `pnpm test`、`pnpm lint`、`pnpm format:check`、`openspec validate portrait-rotate-immersive-viewer --strict` 绿
