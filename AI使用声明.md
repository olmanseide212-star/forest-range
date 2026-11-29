# AI 使用声明

- **Codex** 根据已确定的手势交互方案编写了网页、手势状态机、抛射模型、计分、启动脚本和操作文档，并进行了 Chrome 检查和样例摄像头测试。
- **OpenAI ImageGen 内置工具**依照下方提示生成户外背景。项目使用经过缩放和 WebP 转换的 `public/meadow.webp`，靶面、弓箭和轨迹由程序绘制。
- **Google MediaPipe Hand Landmarker** 是程序运行时采用的预训练手部关键点模型。摄像头画面在本机浏览器内推理。
- **提交者补充**。请按实际情况填写你完成的设计、现场测试、修改内容和相应截图。随附演示中使用的是样例手部画面，真人测试结果应按实测另记。

## ImageGen 提示词

> Use case: stylized-concept. Create one full-bleed wide background plate for a 2D side-view outdoor archery practice videogame. A peaceful alpine meadow at golden hour in a pine valley, stylized high-end hand-painted game environment, soft gouache and cinematic atmospheric perspective, textured but clean color shapes, ochre green grass, warm pale golden sky, distant folded blue sage mountains, pine forest dark on edges. Wide horizontal 2:1 crop-safe composition. A continuous calm grassy clearing occupying bottom quarter, level across entire center width, side-view profile, horizon and mountain silhouettes in upper half, dominant central negative space between 20 and 85 percent width and 35–72 percent height for a game trajectory over subtle terrain. Detailed framing trees at edges only, no objects in the clearing. No people, no animals, no archery equipment, no target, no arrows, no text, no UI, no border, no markings.


## 第一人称 3D 泥地靶场

- Codex 编写了 Three.js 场景、头部标定和视角控制、3D 抛射命中判定、弓和靶面模型，并用样例视频验证功能。
- OpenAI ImageGen 内置工具生成单棵树的透明贴图，保存为 `public/terrain/fir.png`。程序将它放在不同深度的 3D 林线位置。
- 泥地和木板来自 Poly Haven 的 CC0 素材，详见 README。头部追踪使用 Google 的 MediaPipe Face Landmarker。

### 松树贴图生成提示词

> Asset for a local first-person rainy forest video game: one single isolated full-height mature Douglas fir, front elevation against genuinely transparent background, alpha cutout, realistic high-detail photographic textured fine evergreen needles and branches, uneven lobes and drooping boughs, straight trunk with visible bark and clear lower exposed trunk. Natural spruce green, neutral diffuse overcast light. Vertical portrait orientation, centered, show whole root base and top, tree fills usable height but is fully inside margins, no terrain, no sky, no shadow on background, no other objects, no text, no border. This will be used as intersecting 3D billboards in a foggy forest.


## 雪地、沙漠、雨中森林与第一人称身体

- Codex 实现场景切换、不同环境的材质和光影、雨雪效果、人物衣服和靴子、基于骨骼的双臂，以及向下看的头部标定。
- OpenAI ImageGen 内置工具生成覆雪松树透明贴图，保存为 `public/terrain/fir-snow.png`。程序在不同三维位置复用这张贴图。
- 雪地和沙纹来自 Poly Haven 的 CC0 素材，详见 README。

### 覆雪松树贴图生成提示词

> Asset for an original first-person winter woodland 3D game: one single isolated full-height mature Douglas fir with believable heavy soft white snow layered on the top of each dark evergreen bough, front elevation against genuinely transparent background, alpha cutout for realtime rendering as a 3D scene billboard. Realistic photographic needles, rich branch detail, distinct tree silhouette, trunk partly exposed, treetop and base fully visible. Neutral cloudy daylight, no sun glints. Vertical portrait orientation, centered, whole tree visible. No ground, no sky, no bevel, no other trees, no text, no background shadow.

### 头部防抖与保存标定更新

使用 Codex 辅助检查和修改头部角度过滤、标定采样、本地参数保存及启动选择界面，并编写自动化回归测试。需求来自用户对静止漂移和重复标定的反馈。仅保存参数和摄像头配置，不保存画面。测试使用程序生成角度序列和公开样例合成视频，真人操作效果待用户试玩；没有把自动化结果当作真人识别成功率。
