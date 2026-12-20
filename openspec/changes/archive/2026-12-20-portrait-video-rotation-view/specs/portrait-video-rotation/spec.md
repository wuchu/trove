# Spec Delta

## Purpose

浏览网页时按域名对竖屏视频做旋转铺满观看：命中域名的页面上，当前播放的最大竖屏 `<video>` 被旋转 90° 并缩放铺满视口，供横置显示器场景下以最大区域观看竖屏内容。

## ADDED Requirements

### Requirement: Per-host activation for portrait rotation
竖屏旋转观看 SHALL 按域名后缀开关启用，解析语义与视频录制域名配置一致（最长后缀匹配，未配置域名保持关闭）。

#### Scenario: Enabled host activates rotation
- **WHEN** 用户打开的页面 host 命中已启用旋转的域名后缀
- **THEN** 该页面的竖屏视频进入旋转观看行为

#### Scenario: Unconfigured host stays off
- **WHEN** 页面 host 未命中任何启用后缀
- **THEN** 页面呈现不受任何干预，无注入控制器常驻影响

#### Scenario: Suffix matching covers subdomains
- **WHEN** 配置项为 `douyin.com` 且访问 `www.douyin.com`
- **THEN** 与录制域名配置相同的后缀匹配规则命中并启用

### Requirement: Portrait video target selection
注入控制器 SHALL 只在竖屏视频上生效：目标为页面中正在播放、固有尺寸为竖屏（高明显大于宽，阈值宽高比 < 0.8）、可见面积最大的 video 元素；横屏视频 SHALL 不被旋转。

#### Scenario: Portrait playing video is chosen
- **WHEN** 命中域名的页面同时存在多个 video，其中一个正在播放且为竖屏、可见面积最大
- **THEN** 旋转应用于该 video 的播放器区域

#### Scenario: Landscape video is not rotated
- **WHEN** 页面正在播放的视频固有尺寸为横屏（宽高比 ≥ 0.8）
- **THEN** 不应用旋转，视频保持站点原生呈现

#### Scenario: No eligible video
- **WHEN** 命中域名的页面没有正在播放的竖屏 video
- **THEN** 页面保持原生呈现，控制器等待合格目标出现

### Requirement: Rotated fit-to-viewport presentation
旋转呈现 SHALL 将视频画面绕中心旋转 90°（内容为横躺方向）并等比缩放至铺满视口长边，保持视频宽高比，不得裁切画面内容；播放器区域内的站点控件（点赞、进度条等）SHALL 保持站立且可交互，叠加于旋转画面之上（真机实测：两站播放器容器为横屏盒，旋转容器无法增大画面区域，控件随转方案已否决）。

#### Scenario: Portrait video fills viewport long edge
- **WHEN** 9:16 竖屏视频在 16:9 视口内进入旋转呈现
- **THEN** 画面横向铺满视口宽度，视频可见面积显著大于未旋转的居中等比呈现，且画面上下内容完整无裁切

#### Scenario: Site controls remain usable
- **WHEN** 旋转呈现中用户点击站点的站立控件（如点赞、暂停）
- **THEN** 控件正常响应，不因旋转失效

#### Scenario: Resize keeps rotated fit
- **WHEN** 窗口尺寸或缩放变化
- **THEN** 旋转画面重新按同一规则适配视口，不出现溢出裁切或留白失衡

### Requirement: Rotation follows page lifecycle
旋转 SHALL 在信息流切换视频时持续跟随新目标，并在退出条件发生时完整恢复页面原生呈现：用户按 Esc 或手动关闭、导航离开命中域名、页面进入原生全屏。

#### Scenario: Feed switch keeps rotation on new video
- **WHEN** 用户在启用的信息流站点滚动切换到下一个竖屏视频
- **THEN** 旋转跟随到新的播放目标，无需用户再次操作

#### Scenario: Escape restores native layout
- **WHEN** 用户在旋转呈现中按下 Esc
- **THEN** 注入层撤除，页面恢复原生布局与原生控件状态，视频继续播放不中断

#### Scenario: Native fullscreen takes precedence
- **WHEN** 页面自行进入原生全屏播放
- **THEN** 旋转呈现让位并撤除，不与站点全屏冲突

#### Scenario: Leaving enabled host cleans up
- **WHEN** 用户导航到未启用旋转的域名或关闭该标签页
- **THEN** 该页面的注入控制器随页面上下文销毁，无残留

### Requirement: Settings toggle for portrait rotation
设置页 SHALL 提供独立的"视频"tab，内含竖屏旋转域名列表编辑器（每个域条目提供"旋转播放"开关），与"采集"tab 的录制域名设置相互独立、互不绑定（可只开录制不开旋转，反之亦然），开关状态 SHALL 持久化并在下次进入该域名时生效。

#### Scenario: Enable rotation for a domain
- **WHEN** 用户在设置中为 `bilibili.com` 打开"旋转播放"并保存
- **THEN** 之后访问 bilibili 竖屏视频页时自动进入旋转呈现

#### Scenario: Rotation independent from capture mode
- **WHEN** 某域录制设为关闭但旋转设为开启
- **THEN** 页面获得旋转呈现，且不因旋转开启而开始录制

### Requirement: Tools-menu quick toggle for portrait rotation
工具菜单 SHALL 提供"视频自适应旋转"开关项：勾选态 SHALL 等于活动 tab 当前域名的解析结果（与设置页一致）；点击 SHALL 翻转 `portraitRotateByHost` 中该域名条目（开启写 true、关闭写 false，host 取活动 tab hostname 去 `www.` 前缀），并经配置热更新通道对已打开页面即时启停；活动 tab 为内页（trove://）或无 http(s) host 时该项 SHALL 置灰。

#### Scenario: Enable rotation from the tools menu
- **WHEN** 用户在未启用的 http(s) 页面点击"视频自适应旋转"
- **THEN** `portraitRotateByHost` 写入该域名 true 条目，页面竖屏视频自动进入旋转呈现，设置页视频 tab 同步显示

#### Scenario: Disable rotation from the tools menu
- **WHEN** 用户在已勾选的页面再次点击该项
- **THEN** 该域名条目置 false，当前页面旋转即时还原，设置页同一域名开关同步关闭

#### Scenario: Internal pages disable the toggle
- **WHEN** 活动 tab 为 trove:// 内页
- **THEN** 该菜单项呈禁用态，点击无任何效果
