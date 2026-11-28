# tau-skin 设计素材包

> 用途：给执行者（GPT / 人）一个**不用猜**的风格与组件依据。所有图形为原创 SVG；不含任何游戏截图、logo、专有字体或音频。

## 目录

| 文件 | 内容 |
|---|---|
| [tokens.json](tokens.json) | 颜色（石墨底 × 4 套信号色票 × 黑白）、状态语义、字体角色、形状 —— **运行时真源** |
| [glyphs.svg](glyphs.svg) | 原创 16px 工业 SVG sprite（图标、图腾、成员状态、条码、厚角、斜纹与 Bayer 抖动贴片）—— **运行时直接加载** |

## 风格依据（检索摘要）

**Graphic Realism / graphic retro futurism**（Bungie 美术总监 Joseph Cross 的说法）：复古根源 + 怪趣酷感 + 现代技术视觉，如渲染抖动（dither）、3D 打印晶格。
- 瑞士风网格、粗野主义块面、强烈负空间；“图形设计是最强的世界观工具”。
- 偏印刷三原色（青 / 品红 / 强黄）+ 酸性色的高饱和点缀；警示贴纸（CAUTION）、条码、对位记号。
- 字体：KH Interference、定制 Shapiro Wide、Maratype、TT Interphases Pro Mono —— 全部商业/专有，**只借气质不借字**。

参考（只看不搬）：[Space.com 访谈](https://www.space.com/entertainment/space-games/bungie-explains-marathons-graphic-retro-futurism-aesthetic-and-the-live-narrative-lessons-it-learned-from-destiny-interview) · [Creative Bloq](https://www.creativebloq.com/3d/video-game-design/bungies-art-director-explains-marathons-controversial-art-style) · [CBRPNK 解析](https://www.cbrpnk.de/blog/graphic-realism-der-artstyle-von-marathon-im-detail/) · [Fonts In Use](https://fontsinuse.com/uses/67879/marathon-2026-video-game-1) · [Paul Gates（前 Bungie UI）](https://paulgatesdesign.com/marathon) · [simplysid 社区 UX 评估](https://www.simplysiddhant.com/work/marathon-alpha) · [Joseph Kerr：Marathon UI 的问题](https://josephkerrdesign.com/bungies-overdesigned-uis-what-marathon-gets-wrong/) · 参考皮肤 [marathon-like-deepseek-harness-skin](https://github.com/yasneg616/marathon-like-deepseek-harness-skin)

组件/动效源码（实现时按需取用，MIT/开源）：frontend-inspo MCP → React Bits `DitherVeil`、Magic UI `dither-field`（Bayer 点阵）；Codrops 转场；21st.dev / Mobbin 用于常规交互参照。

## 七条风格规则（审稿时逐条对照）

1. **底色安静，颜色只当信号**：大面积只用石墨；信号色只出现在“当前/状态/操作”。
2. **一个元素最多一层可见描边**；聚焦 = 描边变信号色。
3. **价签**（反白小标签，等宽 10px 粗体大写）承担字段名/编号，不用来装饰。
4. **厚角**只给关键控件（主按钮、输入框、选中的成员卡）。
5. **警示斜纹**只表示危险/卡住；**抖动点阵**只用于进度/占用/背景空区。
6. **层级优先于装饰**：一个组件最多 2 种字体、3 个字号（避开 “fontslop” 批评）。
7. 所有状态 **图形 + 文字 + 颜色** 三重编码；动效三档并尊重“减少动态效果”。

## MK.II 两区规则（2026-11-25 定稿，优先于上面七条）

- **工作区**（会话正文、代码、diff、终端、浏览器、长列表）：继续执行七条规则，不加色面、贴纸、抖动。只允许价签、3px 信号色带、刻线。
- **展示位**（首页、空状态、HUD 面板、Swarm 头部、审批、Toast、设置区块、转场）：允许整块色面（`--tau-slab`）、宽体大字（Tau Wide，只用于数字和 ≤ 8 字英文标题）、对位记号、裁切角、条码、警示斜纹、Bayer 抖动、CMY 套印错位。
- 每屏最多 1 块信号色面 + 1 块状态色面。ACTION 仍是唯一会闪、唯一能整块琥珀的状态。
- 装饰必须带真实信息（编号、时间、计数）或只落在负空间。
- 首页不再显示 `NEW // 今日第 N 个会话` 标签，序号由右上巨型描边编号表达。
- HUD 移进输入框底栏（模型选择器右侧）：CTX、额度双排格（上 5 小时、下本周，斜线格 = 按当前速度到刷新前还会烧掉的部分）、状态。点击打开 SUPPLY 面板（额度 / 上下文 / 用量三页）。
