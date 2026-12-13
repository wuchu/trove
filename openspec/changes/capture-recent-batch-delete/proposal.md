# Proposal

## Why

捕获面板新增的「最近保存」缩略图网格（`capture-panel-previews` 变更）让用户能立刻看到刚抓到的
图片和视频，但每条只能点开预览：抓错、抓了广告图或重复图时，只能逐条移入回收站，或者离开当前
标签去媒体库处理。批量清理是连续抓取场景里最高频的后续动作，当前面板缺少入口。

## What Changes

- **最近保存网格支持选择模式**：区块头部新增「选择」入口；进入后每个缩略图显示复选框，点击缩略图
  切换选中而不是打开大图预览；支持「全选当前/取消全选」「退出选择」，并显示已选数量。
- **批量移入回收站**：选择模式下提供「移入回收站」操作，二次确认后按有界并发（4）逐条调用现有
  VFS `trashFile`；部分失败时保留失败项并提示数量，全部成功时清空选择并退出选择模式。
- **会话快照同步移除**：删除成功后从该标签会话快照的 `recentItems` 中移除对应 hash 并重新推送快照，
  缩略图立即消失，关闭/重开面板也不会复活。
- **新增一条 IPC**：`captureTrashRecent`（tabId + hashes），主进程负责参数清洗、并发上限、调用
  后端 `trashFile`、更新会话快照，并返回逐项结果；不新增 VFS 接口，不改变回收站语义。
- **选择状态按标签隔离**：选中集合存放在该标签的面板状态中；快照更新后自动剔除已不存在的 hash；
  切换标签不影响其他标签的选择。
- **交互与文案**：补中英文案（选择、全选、删除、确认、成功/部分失败、数量）；选择模式下禁用大图
  预览；删除进行中禁用重复点击。
- 明确不在本次范围内：面板内的批量恢复/永久删除/导出（回流媒体库处理）、跨标签聚合选择、
  选择状态持久化到下一次启动、删除撤销 toast（回收站本身可恢复）。

## Capabilities

### New Capabilities

<!-- 无：本次在 capture-panel-previews 引入的桌面捕获预览能力上追加行为。 -->

### Modified Capabilities

- `desktop-capture-preview`: 最近保存画廊新增选择模式与批量移入回收站、选择状态与快照的同步规则。
  （该能力由进行中的 `capture-panel-previews` 变更引入，本变更在其规格之上追加要求。）
- `capture-session`: 快照内容规则补充——被用户从最近保存画廊删除的条目 SHALL 从该标签的
  `recentItems` 中移除，且后续快照不得再包含它。

## Impact

**受影响代码**

- `packages/ui/src/capture/CapturePanel.tsx` — 选择模式、缩略图复选框、批量操作栏、确认弹窗
- `packages/ui/src/capture/preview.ts`（或同目录选择辅助模块） — 选择集合的增删与按快照裁剪
- `packages/ui/src/styles/shell.css` — 最近保存区块的选择复选框、操作栏、忙碌态样式
- `packages/desktop/src/ipc/contract.ts`、`packages/desktop/src/preload.ts`、
  `packages/ui/src/bridge/types.ts` — 新增 `captureTrashRecent` 通道与类型
- `packages/desktop/src/main.ts` — 新 IPC 处理器：参数清洗、有界并发、调用 `trashFile`、刷新快照
- `packages/desktop/src/capture/capture-manager.ts` / `capture-runner.ts` /
  `session-store.ts` — 从 `recentItems` 移除 hash 并 emit 快照
- `packages/i18n/src/locales/{zh,en}.ts` — 新文案
- 复用：`packages/app/src/handlers.ts` 的 `trashFile`（含 `file:trashed` 事件）、
  `packages/desktop/src/backend/backend-client.ts`

**依赖**：建立在进行中的 `openspec/changes/capture-panel-previews` 之上（最近保存网格与大图预览）；
该变更未归档前，本次改动的 UI 落点尚不存在。

**受影响测试**：`packages/desktop/test/`（session-store 移除、ipc-contract、IPC 参数边界）、
`packages/ui/test/`（选择辅助函数、面板选择/批量删除交互）；i18n parity 脚本。
