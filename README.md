# 松林靶场 · Pine Range

这是面向 macOS Chrome 的体感户外靶场，包含 2D 松林靶场，以及泥地、雪地、沙漠和雨中森林四种第一人称 3D 场景。左手竖握持弓，右手用拇指捏食指或中指搭箭、拉开蓄力、张掌放箭。场景有一个固定圆靶，可比较预测轨迹、命中位置和环数。

## 演示和进度

四步手势标定、固定圆靶计分、轨迹预览，以及鼠标和键盘练习均已实现。Chrome 样例测试用合成视频流调用实际的 MediaPipe 模型，验证了标定、试射不计分、正式发射及追踪中断时不误发。真人手势的成功率仍需在演示机上记录。

[2D 演示录屏](demo/calibration-and-shot.mp4) · [测试与修改记录](过程记录/测试与修改.md) · [AI 使用声明](AI使用声明.md)

## 在 Mac 上运行

如果从 GitHub 克隆源码或下载源码 ZIP，先在项目目录用 Node.js 22.12+（22.x）或 24+ 安装并构建：

```bash
npm ci
npm run build
```

如果使用已经包含 `dist/` 的预构建包，可以直接启动。

1. 用终端进入项目文件夹，输入 `bash start.command`。也可双击 `start.command`。
2. 启动脚本会打开 Chrome 中的 [本地靶场](http://127.0.0.1:4387/)。macOS 后台服务会在当前登录期间维持网页，启动终端可以关闭。
3. 页面默认是鼠标练习。点击「开启摄像头」并在 Chrome 授权，进入双手标定。

注销或重启 Mac 后，再双击 `start.command` 启动。若要停止服务，在项目目录执行 `bash start.command --stop`。

预构建版本只需要 Chrome 和本地的 Node.js 或 Python 3。模型、运行库和图片已包含在包中，运行时可断网。摄像头帧在浏览器进程内处理。页面和本地服务器都没有上传或保存这些画面。

如果启动脚本没有打开浏览器，在项目目录执行以下任一命令，再用 Chrome 打开上述本地地址。

```bash
node serve.mjs
# 或使用 Python 3
python3 -m http.server 4387 --bind 127.0.0.1 --directory dist
```

Chrome 若拒绝访问摄像头，先检查地址栏的网站权限，再检查 macOS「隐私与安全性 → 摄像头」是否允许 Chrome。也可以直接使用鼠标。

## 第一人称 3D 场景

启动后进入 [第一人称 3D](http://127.0.0.1:4387/?view=3d)，也可以点页面右上角「第一人称 3D」。推荐用 Chrome，3D 场景需要 WebGL 2。场景栏可切换泥地、雪地、沙漠和雨中森林。切换后保留标定、视角、姿势和成绩，每个场景使用相同的弓箭及计分模型。「画质 · 流畅」会减少天气粒子并降低渲染和阴影分辨率。

- **头部标定**。开启摄像头后，依次正视、轻轻左转、轻轻右转、回正后轻微低头，每个动作短暂停稳约一秒。转头和低头控制相机，低头可看到衣服、裤腿和靴子。在拉弦手遮住脸时，视角保持当前方向，恢复后平滑接回。正视屏幕后可按 R 或点「回正」。
- **双手标定**。接着完成下方四步。抬高或压低左手控制弓的高度和箭的仰角。右手后拉决定力度，张掌发射。
- **鼠标练习**。用 A / D 键或场景下方按钮左右看，W / S 键抬头或低头，R 回正。在靶场内向左拖动并松手发射。头部环顾时，弓仍朝之前的方向。
- **三维轨迹**。前方约 12 米处是木架圆靶。预览和命中共用三维抛射模型，理论射程以米显示。泥地与雨中森林的浅水坑采用近似天空反光。雨中森林还有雨线、落雨涟漪与雾。雪地有积雪和飘雪，沙漠有砂岩和斜阳长影。

手部模型、人脸模型、纹理和 Three.js 随预构建包提供，日常试玩可以离线。已用样例视频在 Chrome 验证头手同时识别，同时打开相机与头手识别时的操作舒适度和帧率需在实际电脑上试玩。

## 双手标定

1. **轻拉搭箭**。左手竖握，右手用拇指捏食指或中指并靠近左手。停稳约 2 秒。
2. **满拉保持**。左手保持竖握并尽量不动，右手保持相同捏法，朝右肩后拉。两手留在镜头内，停稳约 2 秒。
3. **满拉张掌**。右手留在满拉位置，张开手掌并停稳约 2 秒。这一步采样张掌姿势，不发射。程序用前两步的捏合样本和这一步的张掌样本设置个人阈值。
4. **试射确认**。回到轻拉位置，重新捏合搭箭、拉开，最后张掌放箭。发射成功即可开始正式练习，试射不计分。

左手在搭箭后可以微调瞄准。已记录的样本在本次摄像头会话内使用，可点击「重新标定」重做。

- 轨迹预览可开关。手部跟踪短暂抖动时暂停发射判定。失踪持续、或恢复时已经张掌，都会取消这一箭。点击「切换鼠标」可停止摄像头并练习。
- 鼠标按住靶场向左拖动，反向得到瞄准方向，距离决定力度，松手发射。键盘也可用。聚焦画布后用上下键调角度、左右键调力度，空格放箭。

## 抛射模型

力度取决于右手相对左手沿标定方向后拉了多少。向前还弓会减小力度，垂直于拉弓方向的偏移不会额外加力。仿真将力度映射到速度，用固定重力和无阻力解析解推进箭尖。靶面在侧视模型中是一条固定横坐标的竖直截面，环数按箭穿过该截面时与靶心的垂直距离计算。预览和飞行动画使用同一个函数。画面使用像素单位。「理论射程」是无靶面阻挡时到地面的水平距离，命中固定靶时箭会提前停在靶面。

现场可先锁定角度，再分别轻拉和满拉，比较两次轨迹的高度和命中位置。每次可以记录力度、角度、预测环数和实际环数。

## 源码与重建

- `src/main.js` 页面、标定、输入切换与计分。
- `src/camera.js` 摄像头与 MediaPipe 推理，`src/gestures.js` 手势判定。
- `src/physics.js` 和 `src/scene.js` 是 2D 抛射与 Canvas 场景。
- `src/head.js` 实现四姿势头部标定和相机平滑。`src/avatar3d.js` 实现身体、靴子和带骨骼的手臂。`src/physics3d.js`、`src/terrain3d.js` 和 `src/scene3d.js` 分别实现 3D 抛射、环境和第一人称绘制。
- `public/meadow.webp` 户外背景，`public/models` 和 `public/wasm` 为本地推理资源。
- `npm run dev` 启动 Vite 开发服务器，`npm run build` 将可离线运行的文件生成到 `dist/`。

手部追踪使用 [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web)。本地模型来自 [Google 的模型下载](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task)。3D 额外使用 [Face Landmarker 模型](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task)。依赖许可见 `third-party`。

泥地和木板材质来自 Poly Haven 的 [Mud Forest](https://polyhaven.com/a/mud_forest) 和 [Wood Planks Grey](https://polyhaven.com/a/wood_planks_grey)，按 [CC0](https://polyhaven.com/license) 提供。林线贴图及生成提示词见 [AI 使用声明](AI使用声明.md)。

雪地纹理来自 Poly Haven 的 [Snow 01](https://polyhaven.com/a/snow_01)，沙纹来自 [Aerial Beach 01](https://polyhaven.com/a/aerial_beach_01)，均按 [CC0](https://polyhaven.com/license) 提供。覆雪松树贴图的生成提示词见 AI 使用声明。
