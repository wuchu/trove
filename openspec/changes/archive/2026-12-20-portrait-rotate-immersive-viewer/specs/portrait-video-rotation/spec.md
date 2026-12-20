# Spec Delta

## REMOVED Requirements

### Requirement: Per-host activation for portrait rotation
**Reason**: 自动接管导致滚轮劫持与直播卡误转，入口改为媒体级手动按钮。
**Comments**: 域名配置、设置「视频」tab 与菜单快捷开关同步退役。

### Requirement: Portrait video target selection
**Reason**: 不再有后台自动选目标；目标即用户悬停并点击的媒体元素。

### Requirement: Rotated fit-to-viewport presentation
**Reason**: 被沉浸模式呈现需求取代（覆盖整个内容区而非播放器盒）。

### Requirement: Rotation follows page lifecycle
**Reason**: 被显式进入/退出的沉浸会话生命周期取代。

### Requirement: Settings toggle for portrait rotation
**Reason**: 配置字段 `portraitRotateByHost` 移除。

### Requirement: Tools-menu quick toggle for portrait rotation
**Reason**: 菜单项移除，入口在媒体本身。

## ADDED Requirements

### Requirement: Hover entry button for portrait media
浏览页面 SHALL 常驻检测鼠标悬停的竖屏媒体：`<video>`（固有宽高压比 < 0.8 且元数据就绪）或竖向 `<img>`（自然高 > 宽）。命中时 SHALL 在该媒体角上浮现旋转入口按钮，移开后 SHALL 隐藏；系统 SHALL NOT 未经用户点击而改变任何页面布局。

#### Scenario: Portrait video hover shows the button
- **WHEN** 鼠标悬停在播放中的竖屏视频上
- **THEN** 旋转入口按钮出现在该视频角上

#### Scenario: Portrait photo hover shows the button
- **WHEN** 鼠标悬停在竖向照片（`<img>`）上
- **THEN** 同样的旋转入口按钮出现

#### Scenario: Landscape media has no entry
- **WHEN** 鼠标悬停在横屏视频或方形/横版图片上
- **THEN** 不出现旋转入口按钮

#### Scenario: No automatic takeover
- **WHEN** 用户从未点击入口按钮
- **THEN** 页面布局、滚动与站点控件保持原样

### Requirement: Immersive landscape presentation
点击入口按钮后，目标媒体 SHALL 旋转 90° 并按网页内容区（Trove 工具栏以下的页面区域）长边铺满居中，SHALL 以不透明黑底遮蔽站点自身 UI；Trove 的标题带与地址栏 SHALL 不受影响。

#### Scenario: Video fills the content area
- **WHEN** 用户点击竖屏视频上的入口按钮
- **THEN** 视频转 90° 铺满内容区，四周为黑底，无站点 UI 残留覆盖

#### Scenario: Photo fills the content area
- **WHEN** 用户点击竖向照片上的入口按钮
- **THEN** 照片以同一机制铺满内容区

#### Scenario: Browser chrome stays usable
- **WHEN** 沉浸模式进行中
- **THEN** Trove 标题带与地址行仍可见可交互

### Requirement: Explicit exit restores the page
沉浸会话 SHALL 仅由用户显式退出：按 Esc，或将鼠标移到页面顶部浮现 ✕ 按钮后点击。退出 SHALL 完整还原目标元素样式并移除黑底与 ✕；同一媒体 SHALL 可再次进入。页面导航或标签切换 SHALL 清理会话而不残留样式。

#### Scenario: Escape exits and restores
- **WHEN** 沉浸中按下 Esc
- **THEN** 元素还原到原布局位置，黑底与 ✕ 移除

#### Scenario: Top hover reveals close button
- **WHEN** 沉浸中鼠标移到页面顶部区域
- **THEN** ✕ 关闭按钮浮现，点击后同 Esc 效果

#### Scenario: Re-entry after exit
- **WHEN** 退出后再次悬停同一媒体并点击入口按钮
- **THEN** 沉浸模式可再次进入且呈现一致

#### Scenario: Navigation cleans up
- **WHEN** 沉浸中页面发生导航或用户切换标签
- **THEN** 会话状态被清理，无残留注入元素或样式
