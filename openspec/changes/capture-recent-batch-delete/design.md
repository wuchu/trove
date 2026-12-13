# Design

## Context

- 最近保存网格建在 `capture-panel-previews` 之上：面板按标签缓存 `CaptureSessionSnapshot`，网格渲染
  `recentItems`（最多 20 条，含 `hash`/`mimeType`/`size`/`capturedAt`/`duplicate`，
  `packages/desktop/src/capture/session-store.ts:137-148`），点击打开 `PreviewOverlay`
  （`packages/ui/src/capture/CapturePanel.tsx:76-266,513-537`）。
- 面板渲染进程没有直连 VFS 的 WebSocket；主进程已有 `BackendClient`（`backend/backend-client.ts`），
  并通过 `IPC.backendRequest` 暴露任意后端方法（`main.ts:3586-3597`）。`trashFile` 在 app 侧实现
  为 `api.trashFile` 并广播 `file:trashed`（`packages/app/src/handlers.ts:51-58`）。
- 会话快照由 `CaptureSessionStore` 维护并在变更时 `emit()`，经 `CaptureManager.onState` 广播
  `EVENTS.captureState` 到 UI（`main.ts:4854-4866`）。快照里 `recentItems` 目前只增不减，会话停止后
  仍可供面板恢复。
- 主进程 IPC 统一先做 `isTrusted(event)` 与 tabId 解析（`captureTabIdFrom`），并有参数清洗先例
  （`sanitizeCandidates`、`sanitizeCandidatePreviewInput`）。

## Goals / Non-Goals

**Goals:**

- 选择模式与批量移入回收站的交互闭环：选择、全选、退出、确认、结果反馈。
- 删除结果与快照一致：删掉的条目不会因后续事件或面板重开而复活。
- 批量操作有界、可部分失败、可重试；复用现有 trash 语义，不新增后端接口。

**Non-Goals:**

- 面板内恢复/永久删除/导出；跨标签聚合删除；撤销 toast。
- 选择状态跨启动持久化；对会话计数器或事件日志做补偿写。
- 改造媒体库现有的批量操作实现。

## Decisions

### D1 新增专用 IPC `captureTrashRecent`，而不是在渲染进程循环 `backendRequest`

渲染进程若逐条调用 `api.backendRequest('trashFile')`，还要再回调主进程更新快照；两步之间的失败会
留下"后端已删、快照仍有"的不一致，且并发与超时策略散落在 UI。改为一条 IPC：

```
captureTrashRecent({ tabId, hashes }) ->
  { ok: true, result: { trashed: string[], failed: { hash, error }[] } }
  | { ok: false, error }
```

主进程负责清洗、去重、有界并发、调用 `trashFile`、把成功项从会话快照移除并 emit。渲染层只关心
逐项结果。替代方案（渲染层直连 VFS WebSocket）被否：捕获面板不持有后端连接，凭据与地址应留在主进程。

### D2 批量编排抽成纯函数模块，IPC 只做接线

新增 `packages/desktop/src/capture/trash-recent.ts`：

```ts
trashRecentHashes(input: {
  hashes: string[];
  trash: (hash: string) => Promise<{ success?: boolean; error?: string }>;
  forget: (hashes: string[]) => void;
  concurrency?: number; // 默认 4
}): Promise<{ trashed: string[]; failed: Array<{ hash: string; error: string }> }>;
```

- 输入先去重、去空；只有 `success === true` 记为成功，其余（含抛错、`success:false`、超时）记为失败。
- 成功后一次性 `forget(trashed)`；部分失败时只遗忘成功项。
- 并发固定 4（与媒体库批量删除一致），避免同时压满后端；不引入新依赖。
- 纯函数不依赖 Electron，便于对"全成功/部分失败/全部失败/重复 hash"做单测。

### D3 快照移除落在 store，`savedHashes` 保持不变

- `CaptureSessionStore.removeRecent(hashes: string[])`：过滤 `recentItems` 后 `emit()`；
  不触碰 `counters`、`events`、`savedHashes`。
- `CaptureRunner.forgetRecent(hashes)` 转发；`CaptureManager.forgetRecent(tabId, hashes)` 找 runner，
  runner 不存在时静默跳过（例如标签已关闭）。
- 保留 `savedHashes`：同一 hash 的后续 `image-saved` 事件不会再插入网格；`image-duplicate` 仍会
  记录一条（用户重新抓取了同图），此时 VFS 可能自动恢复该文件，面板显示属于真实状态，不做特殊处理。

### D4 选择状态放在已有的按标签面板状态里

`TabPanelState` 增加 `recentSelected: Set<string>`（hash 集合）。选择模式是否开启用组件级
`recentSelecting: boolean`，切换标签时重置为关闭并清空选中，保证"选择是标签内的临时动作"。快照到达时
用纯函数 `pruneRecentSelection(selected, recentItems)` 剔除已不存在的 hash，避免计数虚高。

新增 `packages/ui/src/capture/selection.ts`（与 `preview.ts` 同风格）承载该裁剪逻辑，便于测试。

### D5 选择模式下的缩略图交互

- 区块头部：非选择模式显示「选择」；选择模式显示 `已选 N`、`全选当前`、`清空`、`退出`。
- `SavedItemTile` 增加 `selectable`/`selected`/`onToggle`：选择模式下按钮切换为 `aria-pressed`
  语义并显示角标式勾选圈，点击只切换选中；非选择模式下保持打开预览。
- 进入选择模式时关闭已打开的大图预览，避免删除中仍在播放/展示同一文件。
- 批量操作栏只在有选中项时启用「移入回收站」；操作进行中禁用按钮并显示 loading。

### D6 确认与结果反馈

- 用 antd `Modal.confirm` 展示数量（与媒体库文案模式一致），确认按钮为 danger。
- 全成功：`message.success` + 清空选择并退出选择模式。
- 部分失败：`message.warning` 报告失败数；成功项已被快照裁剪，失败项保留选中以便重试。
- IPC 级错误（后端不可用、参数非法）：`message.error`，选择保留。

## Risks / Trade-offs

- [快照事件与本地选择竞争] → 以快照为唯一真源：快照到达即裁剪选中集合；批量结果只用于提示，不直接
  维护条目列表。
- [后端超时放大等待] `BackendClient` 默认 10s/请求；20 条 × 4 并发最坏约 50s → 按钮保持 busy 且
  文案可见；本轮不做取消（非目标）。
- [删除正在抓取的标签内的条目] 捕获管线可能在删除后再次保存同一来源 → 视为重新抓取，允许其重新出现；
  计数器不补偿，符合会话事实记录。
- [静态 message/Modal 在独立 WebContentsView 中的层级] → 与媒体库同样的 antd 静态调用；面板是独立
  视图，不会被主窗口遮挡；实现后需在运行中的面板验证。
- [依赖未归档的 capture-panel-previews] → 任务顺序上先确认该变更已落地（网格与预览存在），再实施本变更。

## Migration Plan

无数据迁移：IPC、类型、文案均为增量；回滚只需移除面板入口与新 IPC，已移入回收站的条目仍可在媒体库恢复。
