# Design

## Context

- 媒体库现有删除入口：网格/详情删除 `requestDelete`（`MediaLibrary.tsx:577-589`）与批量
  `handleBulkTrash`（`MediaLibrary.tsx:725-753`），两者都先 `Modal.confirm` 再调用
  `trashFile`。真正的不可逆操作（`requestPurge`、`handleBulkPurge`、`handleEmptyTrash`）
  同样用 `Modal.confirm`，文案里声明「不能撤销」。
- 列表刷新已由事件驱动：`file:trashed` / `file:restored` 到达后 500ms 触发
  `refreshHistorical()`（`MediaLibrary.tsx:530-548`），删除/恢复操作中还显式调用
  `loadTags()`、`loadTrashStats()`。
- UI 依赖 antd 6.4。`message` 的接口没有 action 按钮；`notification` 支持
  `actions: ReactNode` 与 `duration`（`antd/es/notification/interface.d.ts`）。
- `restoreFile` 已由 app 侧实现并广播 `file:restored`（`packages/app/src/handlers.ts`），
  批量恢复在 `handleBulkRestore` 中有 `mapLimit(4)` 先例。

## Goals / Non-Goals

**Goals:**

- 移入回收站的动作零阻塞：单项、批量都在点击后立即执行。
- 用短期撤销提示替代二次确认，撤销只作用于该次动作的条目。
- 不可逆删除的确认语义保持原样。

**Non-Goals:**

- 不改回收站视图内的批量还原/永久删除流程（只确认它们保留弹框）。
- 不做跨动作、跨启动的撤销历史；不做删除等待队列。
- 不改捕获面板（其批量删除在 `capture-recent-batch-delete` 变更内同步设计）。

## Decisions

### D1 移入回收站去掉阻塞确认

`requestDelete` 直接调用 `handleDelete(hash)`；`handleBulkTrash` 去掉 `Modal.confirm`
外层、保留内部逻辑。理由：目标动作可逆、入口点击已是明确意图、批量入口在按钮上已显示
`已选 N`。替代方案（保留批量确认、只去掉单项）被否——两个入口语义相同，交互不应分裂。

### D2 撤销用 `notification`，而不是 `message`

antd 6 的 `message` 无 action 槽位；`notification.open({ type: 'success', message, description,
actions: <Button>撤销</Button>, duration: 5 })` 是现成且不阻塞的形态。替代方案（自建
toast 状态组件）代码量更大且与全局样式不一致；静态 `notification` 与现有静态 `message`
用法同源，风险一致。

### D3 撤销集合来自本次动作的逐项结果

- 单项：仅在 `trashFile` 成功后通知，撤销集合 = `[hash]`。
- 批量：复用 `handleBulkTrash` 的逐项结果；撤销集合 = 成功项，失败项按现有逻辑提示
  `bulkTrashFailed` 并留在网格。
- 通知里不出现「成功 message + 撤销 notification」两条并存：有成功项时只发撤销通知，
  数量文案承担成功反馈；全失败时仍发 `message.error`/`warning`。

### D4 撤销执行与失败统计

新增 `restoreTrashed(hashes)`：`mapLimit(hashes, 4, restoreFile)`，以 `rpcSucceeded`
判定；失败计数后用 `message.warning`（部分失败）或 `message.error`（全部失败）报告，
全部成功发 `message.success('已恢复 N 项')`。撤销提示一次性消费：点击后立即关闭，防止
重复触发。

### D5 单条删除需要成功反馈

`handleDelete` 现在只有失败分支有提示。改为成功后发撤销通知（含数量 1），失败照旧；
这样「不弹框」之后用户仍有明确的执行反馈。

### D6 选择态通过 `context` 传播，而不是 remount

`@virtuoso.dev/masonry` 在挂载时把 `ItemContent` 发布进内部 realm，之后 props 变化不再
同步（`dist/index.js` 只在 `useMemo(..., [])` 里发布一次）；但它会在每次渲染时重新发布
`context` prop，条目组件通过 context 订阅。网格原来把 `selectionMode`/`selectedHashes`
闭包在挂载时的 `ItemContent` 里，导致进入选择模式后格子仍是浏览态，勾选圈也不刷新。

- `ItemContent` 改为模块级稳定组件。
- 动态状态（选择模式、选中集合、点击/删除回调）放进 `useMemo` 的 `GridItemContext`，
  经 `VirtuosoMasonry` 的 `context` 传入。
- 曾试过把选择态并入 remount key：点击切换能生效，但 `selected` 仍停留在挂载时的快照，
  左上角勾选圈不会变蓝/打勾，故弃用。

### D7 文案

- 新增：`library.trashedNotice`（已移入回收站 {count} 项）、`common.undo`（撤销）、
  `library.undoRestored`（已恢复 {count} 项）、`library.undoFailed`（{count} 项恢复失败）。
- 退役：`library.trashTitle`、`library.trashContent`、`library.trashOk`。`pnpm i18n:check`
  验证中英键位一致。

## Risks / Trade-offs

- [单项误触失去确认] → 撤销提示覆盖 5 秒窗口；窗口外仍有回收站。
- [撤销与永久删除竞争] 用户可能在通知消失前切到回收站并永久删除 → `restoreFile` 返回失败，
  按 D4 计入失败并提示，不阻塞其余条目。
- [重复抓取自动恢复] 同一 hash 已被重新抓取（duplicate 自动 restore）时 `restoreFile`
  可能返回已激活状态 → 以 RPC 结果为准，视为成功即可，列表刷新幂等。
- [通知被其他 message 覆盖] antd 的 message 与 notification 是两个容器 → 成功路径只用
  notification，失败路径只用 message，避免堆叠。

## Migration Plan

无数据迁移。回滚 = 恢复两处 `Modal.confirm` 与旧文案键；已移入回收站的条目不受影响。
