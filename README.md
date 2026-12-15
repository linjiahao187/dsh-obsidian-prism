# Obsidian Prism for DeepSeek Harness（社区移植适配版）

> **来源致谢与非官方声明 / Attribution & Non-Affiliation**
>
> 本项目是基于知名开源项目 **[Obsidian Prism（黑曜棱镜）](https://github.com/RMvdesi/obsidian-prism)**（原作者 **[@RMvdesi](https://github.com/RMvdesi)**）制作的 **DeepSeek Harness 非官方社区移植与适配插件**。
>
> 非常感谢 **@RMvdesi** 开源了如此精致的光学界面、弹簧动效、3D 键盘/周期表模型选择器、物理上下文试管、WebGL2 壁纸与像素伙伴体系！同时诚挚感谢 Obsidian Prism 上游吸收与致敬的各位开源作者（见下方「致谢与上游来源」）。
>
> 本仓库并非 RMvdesi 或 DeepSeek 官方发布，不代表原作者或官方背书；全部衍生改动严格遵循原版 **[GNU GPL-3.0-only](./LICENSE)** 协议开源，并完整保留 [NOTICE](./NOTICE) 与 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

---

## 这是怎么改过来的？（上游原理 vs 本项目适配）

### 1. 原项目 [RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism) 是怎么做的
- 原版 Obsidian Prism 是为 **Google Antigravity** 打造的光学 UI 与工作台增强套件（本项目上游基线已同步至原版 `v1.1.0-beta.4`，对应提交 [`7d228e9`](https://github.com/RMvdesi/obsidian-prism/tree/7d228e995aafcb8d2ff79f3cb28cead7ad9aee10)）。
- 原版在 Antigravity 中采用 **CDP 通道注入 + 29 通道微内核 + 本地 sidecar 守护进程** 的架构，实现了四套明暗主题、右侧 Prism Dock、2D 周期表 / 3D 键盘模型选择器、512K 物理上下文试管、推理强度滑杆、双模式思考翻译、WebGL2 壁纸及像素伙伴等丰富能力。

### 2. 本项目针对 DeepSeek Harness 做了哪些改动（2026-12-11 – 2026-12-15）
为了让大家能在 **DeepSeek Harness** 里直接以原生插件方式一键安装，本项目在原版 `assets/vendor/` 前端设计、着色器与动效资产的基础上，完成了以下宿主层重构与适配：

- **重构为 DeepSeek Harness 原生 Cordis 插件（免注入、免改本体）**
  - 移除 Antigravity 的 CDP 注入和独立 sidecar 守护进程，改由 [index.js](./index.js) 与 [cordis.patch.yml](./cordis.patch.yml) 注册为标准 DSH 插件，通过 DSH 原生 `slots`、`configForms`、`connection.fetch` 接入；停用插件即可干净卸下全部界面与动效。
  - 新增本地持久化存储 [wallpaper-store.js](./wallpaper-store.js) 与 [system-store.js](./system-store.js)，负责本地壁纸媒体与配置快照的导入、导出和恢复。
- **DeepSeek Harness 浏览器适配层与零编译打包**
  - 新增宿主适配入口 [client.source.js](./client.source.js) 及构建脚本 [build-client.mjs](./build-client.mjs)，将上游模块、样式及离线 OFL 字体子集打包为 DSH `window.__ModuleLoader__` 格式的预构建文件 [client.js](./client.js)，支持在 DSH 插件管理里直接填 GitHub 网址安装，无需本地二次编译。
- **贴合 DeepSeek Harness 的交互与数据接入**
  - **模型选择器联动**：单击输入框模型按钮展开 AGY 风格模型列表、长按呼出 3D 键盘或 2D 周期表，直接读写 DSH 当前提供方/模型、推理等级及智能体团队协作开关。
  - **物理上下文试管**：对接当前 DSH 会话的上下文窗口、速度、缓存与 `our-free-model` 订阅配额缓存。
  - **侧栏与 AI 能力接入**：在左侧栏挂载 **Prism Dock** 快捷入口（`⌥⇧P`）并同步至原生「设置 → Obsidian Prism」；思考翻译、提示词增强与追问建议接入当前 DSH 已配置的模型路由（`assets/vendor/ai/host.js`）。
- **同步上游 `v1.1.0-beta.4` 前端升级与插件内一键更新（2026-12-15，`v1.1.0-dsh.1`）**
  - 移植上游 **Prism Dock v3**（Swiss 光学样式 `dock-swiss.css`、Specimen 预览与滑块 FLIP 飞跃动效 `dock-specimen.js`、面板折叠态记忆）、更新后的 `ripple-core`、`vial-core`、`periodic-2d-view`、`oled-cyber-screen`、`wallpaper-procedural` 及 11 国语言词库（新增繁体中文完整清洗、越南语 `vi`、巴西葡语 `pt-BR`）。
  - 在「系统 → 通用 → 版本与更新」中内置检查更新与一键更新（直连本仓库 Release，无外部跳转链接）。
  - 更新 `package.json` 的 `engines.dsh` 与 `@deepseek-ai/schemastery` 范围，并为 `0.2.2` 旧版 `schemastery` 与 `settings` 做了向后兼容守卫，支持 **DeepSeek Harness `0.2.2-rc.1+`（含 `0.2.2-rc.5`）、`0.2.3-alpha.1+`（含 `0.2.3-alpha.4`）、`0.3.0-alpha.1+`（含 `0.3.0-rc.2`）及后续 `>=0.3.0`**。
  - 调整默认偏好配置，安装即启用暗色 Obsidian Prism + Vivid 氛围、柔和圆角、Aura 气泡、全对话波纹、高质量/原生帧率、长按 3D 键盘、物理上下文试管、四只像素伙伴（`quad-minis`）、配额速度卡与 90% 上下文守卫（所有项均可在 Prism Dock 中自由开关或还原）。

---

## 安装与使用

1. 打开 DeepSeek Harness 的 **「插件 → 添加插件」**，直接输入本仓库网址：
   ```text
   https://github.com/linjiahao187/dsh-obsidian-prism
   ```
   点击「安装」并「立即启用」即可（仓库已内置预构建的 `client.js`，无需编译）。
2. 通过 **「设置 → Obsidian Prism」** 配置，也可点击左侧栏「自动化任务」与「更多」之间的 **Prism Dock**（快捷键 `⌥⇧P`）。收起侧栏后点击棱镜图标即可打开，取消固定后可从「更多」中找回。
3. 原版六个主标签都可在设置中访问；停用插件即可卸下界面和动效。Prism 设置、快照和本地壁纸保存在当前 Harness 配置中。
4. 单击输入框的模型按钮，在按钮旁展开 AGY 样式的「Model」菜单；模型超过六个时可滚动或搜索，支持多档推理的模型可拖动滑杆调节，「View Usage」可悬停或点击展开。
   - 在主会话的「View Usage」上方可切换「开启智能体团队协作」（沿用 DSH 当前会话设置）。
   - 按住模型按钮约 420 毫秒，或点击菜单底部快捷键，打开 3D 键盘或周期表；可在「工作区 → 模型与输入」中切换长按视图或切回 DSH 原生菜单。
   - 聚焦模型按钮后，用 `↓` 展开，方向键和回车选模型，`Esc` 逐层关闭，`⌥↓` 直接进入 DSH 原生菜单。
5. 输入框的上下文底栏随活动对话出现，空白首页隐藏。悬停「周」「5 小时」或 `Ctx` 即可预览试管，也可点击固定；可在「工作区 → 状态与配额」选择实体试管、长条或关闭。
6. 用量、上下文窗口、分层、速度和缓存来自当前 DSH 会话；选择 Our Free Model 的 Codex 或 Claude 订阅模型时，本地配额缓存会自动填入「周」「5 小时」。

---

## 六个设置页与宿主范围

| 设置页 | DSH 已接入 | 宿主差异说明 |
|---|---|---|
| 外观 | 四套配色、宿主配色、明暗模式、应用缩放、字体、连字、自定义 CSS、氛围和圆角、Prism/Aura 气泡、首页波纹和辉光、内置于设置页与 Dock 顶部的 Home Studio 本机用量卡片、原生审批卡与设置页克制换肤、输入框折射、平滑光标、性能预设 | 原生换肤在选择宿主配色时自动礼让；Home Studio 仅内置在设置与工作区遥测面板，不占用新会话主页空间，0 额外网络请求 |
| 壁纸 | Gallery、Optics、Scene，五款内置画面、未开壁纸引导卡与深/浅双槽位预览、播控工具栏、分类计数搜索与收藏、本地图片和视频库、每个媒体的独立预设、透明度、模糊、遮罩、画框布局。晴日百叶使用原版 WebGL2 着色器和深度图，支持导入本地声明的图片或视频 | Steam 实时场景、网页壁纸、场景属性和录制依赖 Windows 原版引擎 |
| 工作区 | 单击模型列表、长按 2D 周期表或 WebGL2 键盘及 OLED、对话底栏和实体试管悬停、试管与模型选择器联动、推理等级滑杆和记忆、项目分区、导航折叠、代码块和对话目录、多步工具折叠降噪与毛玻璃高清灯箱（缩放/翻页/双图对照） | 模型和档位取自 DSH。「5 小时」和「周」仅使用当前 Our Free Model 订阅已有的本地额度缓存。守卫达到阈值时显示提醒，压缩使用 DSH 原生策略或手动运行 `/compact` |
| 像素伙伴 | 原版完整骨架、四个主角色和三只小螃蟹、拖拽、栖息地、原版星辰酒馆、WebGL2 / Canvas 渲染和 18 组羁绊图鉴 | 宿主状态取自 DSH 输入框和会话，部分触发时机与 Antigravity 宿主略有差异 |
| AI | 设备翻译入口、已配置的 DSH 模型、推理翻译、双语显示、提示词增强、追问建议和缓存、诊断、预览后插入 | 沿用 DSH 配置和凭据，无 Antigravity 原版独立中继接线 |
| 系统 | 模块开关和撤销、3D 键盘启用、语言设置入口、原生插件管理、快照、差异预览、恢复、JSON 导入导出及重置 | Antigravity Go 语言服务器、原版会话数据库归档及 Windows 原生扩展安装器不适用于 DSH；更新和卸载由 DSH 管理 |

Prism 本身不上传会话或使用统计。AI 功能默认需在界面主动触发，选用 DSH 在线模型时相关内容按当前 DSH 配置发送。

---

## 致谢与上游来源（Credits & Acknowledgments）

衷心感谢以下开源项目与作者的卓越工作：

- **核心上游项目**：**[RMvdesi/obsidian-prism](https://github.com/RMvdesi/obsidian-prism)** — Copyright (C) 2026 **RMvdesi**（`GPL-3.0-only`），本插件的全部核心视觉设计、光学动效、Prism Dock v3、WebGL2 壁纸、3D 键盘/周期表、上下文试管与像素伙伴均移植自该项目（当前上游基线 `v1.1.0-beta.4` / `7d228e9`）。
- **Obsidian Prism 上游吸收与致敬的 MIT 开源项目**（完整版权与许可文本见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)）：
  - [0DNANCY/agy-claude-style](https://github.com/0DNANCY/agy-claude-style)（MIT）
  - [ATtacK030130/antigrative-dashboard](https://github.com/ATtacK030130/antigrative-dashboard)（MIT）
  - [LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider](https://github.com/LLYSH-HANNARI/antigravity-Codex-Claude-effort-slider)（MIT）
  - [yiheng8023/antigravity-chinese](https://github.com/yiheng8023/antigravity-chinese)（MIT）
  - [wp3171216237/dsh-TUI](https://github.com/wp3171216237/dsh-TUI)（MIT，Deepy 像素鲸鱼灵感与配色）
  - 以及设计灵感来源：[Nwflower/dsh-claude-style](https://github.com/Nwflower/dsh-claude-style)、[Microqian2th/dsh-codex-effort-slider](https://github.com/Microqian2th/dsh-codex-effort-slider)、[mobius/dsh-performance-slider](https://github.com/mobius/dsh-performance-slider)、[claudenoshujin/claude-web](https://github.com/claudenoshujin/claude-web)。
- **宿主与字体**：
  - [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（MIT，`FishLogo` 图标归属见 [DeepSeek-LICENSE.txt](./assets/vendor/models/DeepSeek-LICENSE.txt)）
  - Google Fonts：[Google Sans Flex](https://fonts.google.com/specimen/Google+Sans+Flex) 与 [Google Sans Code](https://fonts.google.com/specimen/Google+Sans+Code)（SIL OFL 1.1）

---

## 源码重建与开源协议

如需修改源码并重新打包前端文件，在仓库根目录运行：

```bash
node build-client.mjs
```

- 开源协议：**[GNU General Public License v3.0 (`GPL-3.0-only`)](./LICENSE)**
- 署名与衍生义务声明：**[NOTICE](./NOTICE)** · **[THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)**
