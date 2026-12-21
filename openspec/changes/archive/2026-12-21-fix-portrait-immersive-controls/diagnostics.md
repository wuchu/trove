# Diagnostics — ✕ 失效根因实验（2026-12-21，live dev 窗口 + 抖音）

## 方法

- 注入脚本 `enter()` 后，在 page 的 window/document capture + window bubble 阶段挂
  pointerdown/mousedown/click 探针（`tmp-portrait-enter.mjs`），记录目标与坐标。
- OS 级真鼠标（CGEvent `clicktool`/`dragtool`）点击与拖拽屏幕坐标；窗口固定在 (55,30)，
  页面坐标 = 屏幕坐标 − (55,126)。
- 主进程 `elementFromPoint` + computed style 链快照（`tmp-appregion-page.mjs`）、
  全页 app-region 扫描（`tmp-dragregions.mjs`）、AX API 命中查询。

## 现象矩阵

| 点击点（page 坐标） | 事件是否送达渲染进程 | 顶部元素 app-region |
| --- | --- | --- |
| (932, 34) ✕ 中心 | 否（探针全零；`dragtool` 起点拖走了整个窗口） | `drag` |
| (695, 42) 顶缘居中 | 否 | `drag` |
| (932, 50) | pointerdown/mousedown 到、click 不到 | 边缘 |
| (345, 34) / (1545, 34) 同 y 两侧 | 完整事件链 | `none` |
| 视频中央 / y≥60 任意 | 完整事件链 | `none` |

被吃区域形状：水平以视口中心为轴（约 window 相对 x 645–1250），垂直 page y 0–48。

## 定罪证据

`elementFromPoint(932,34)` 链首元素：

```
DIV.ceWDfUN1 G1lApzkD __isFullPl…  -webkit-app-region: drag  z: auto  position: relative
```

即**抖音页面自身**（为其 Electron 客户端适配遗留）在顶部中央播放器覆盖层上声明了
`-webkit-app-region: drag`。Chromium 对命中 drag 区域的 mouseDown 在浏览器层直接转为
原生窗口拖拽手势，**任何 JS（含我们最高 z-index 的注入浮层）都收不到事件**——
z-index 只影响绘制/命中测试排序，像素级 app-region 快照仍会采纳下层 drag 元素，
除非浮层显式声明 `no-drag` 将其从 drag 区挖出。

排除项（均已实测）：

- 站点 capture 拦截器：window capture 阶段连 pointerdown 都没有 → 非 JS 层截获。
- 原生 chromeView 抬起 / BMR omnibox NSPanel：`dragtool` 移动的是整个窗口（页面 drag 区行为），
  且 chrome 页自身 drag rect（窗口 y 0–44）与受害条带（y 110–150）不吻合；无其他在屏子窗。
- macOS 菜单栏下滑带：窗口化与全屏受害形状一致，且 ESC 始终有效（键盘不受 drag 影响）。

## 修复验证（live）

`enter()` 后仅对 closeBtn 内联
`setProperty('-webkit-app-region','no-drag','important')`，真鼠标单次点击
screen (987,160)：

```
probe: pointerdown/mousedown/click 各 xN，t=path @932,34（✕ 图标）
immersive: false → 立即退出，close 按钮随 exit 移除
```

## 结论

1. 根因 = 站点 `app-region: drag`，与全屏无关（窗口态同样被吃，只是全屏顶缘更贴近该区域）。
2. 主修复 = 注入浮层（closeBtn、entryBtn）声明 `-webkit-app-region: no-drag !important`。
3. D2（window capture 监听 + pointer-events `!important`）仍保留，抵御站点 JS 拦截作为第二层。
4. **D4（原生 chrome 让位）不触发**——事件并非被原生视图吃掉；任务 4.1 作废。
5. 入口按钮移到媒体顶缘（D3）后同样落在 drag 高发区，`no-drag` 是其可点击的前置条件。
