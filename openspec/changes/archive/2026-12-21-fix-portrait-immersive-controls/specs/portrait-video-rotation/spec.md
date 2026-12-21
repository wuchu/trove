# Spec Delta

## MODIFIED Requirements

### Requirement: Hover entry button for portrait media
浏览页面 SHALL 常驻检测鼠标悬停的竖屏媒体：`<video>`（固有宽高压比 < 0.8 且元数据就绪）或竖向 `<img>`（自然高 > 宽）。命中时 SHALL 在该媒体可见框顶缘、水平居中略偏右处浮现旋转入口按钮，样式与顶部 ✕ 一致，移开后 SHALL 隐藏；按钮落在屏幕外时 SHALL 收回可见范围。系统 SHALL NOT 未经用户点击而改变任何页面布局。

#### Scenario: Portrait video hover shows the button
- **WHEN** 鼠标悬停在播放中的竖屏视频上
- **THEN** 旋转入口按钮出现在该视频可见框顶缘中央偏右处

#### Scenario: Portrait photo hover shows the button
- **WHEN** 鼠标悬停在竖向照片（`<img>`）上
- **THEN** 同样的旋转入口按钮以同一顶缘位置出现

#### Scenario: Landscape media has no entry
- **WHEN** 鼠标悬停在横屏视频或方形/横版图片上
- **THEN** 不出现旋转入口按钮

#### Scenario: No automatic takeover
- **WHEN** 用户从未点击入口按钮
- **THEN** 页面布局、滚动与站点控件保持原样

### Requirement: Explicit exit restores the page
沉浸会话 SHALL 仅由用户显式退出：按 Esc，或将鼠标移到页面顶部浮现 ✕ 按钮后点击。真实鼠标点击 ✕ SHALL 在任意窗口状态（含 macOS 原生全屏）与站点全局事件拦截下都能退出。退出 SHALL 完整还原目标元素样式并移除随主题背景底与 ✕；同一媒体 SHALL 可再次进入。页面导航或标签切换 SHALL 清理会话而不残留样式。

#### Scenario: Escape exits and restores
- **WHEN** 沉浸中按下 Esc
- **THEN** 元素还原到原布局位置，背景底与 ✕ 移除

#### Scenario: Top hover reveals close button
- **WHEN** 沉浸中鼠标移到页面顶部区域
- **THEN** ✕ 关闭按钮浮现，点击后同 Esc 效果

#### Scenario: Fullscreen window close stays clickable
- **WHEN** 窗口处于 macOS 原生全屏，沉浸中鼠标移到页面顶部并点击 ✕
- **THEN** 会话退出并完整还原，效果同 Esc

#### Scenario: Re-entry after exit
- **WHEN** 退出后再次悬停同一媒体并点击入口按钮
- **THEN** 沉浸模式可再次进入且呈现一致

#### Scenario: Navigation cleans up
- **WHEN** 沉浸中页面发生导航或用户切换标签
- **THEN** 会话状态被清理，无残留注入元素或样式
