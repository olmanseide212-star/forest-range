# 松林靶场 · Pine Range

## 下载游戏

[打开 Releases 下载页](https://github.com/olmanseide212-star/forest-range/releases)。发布成功后，选择与你电脑匹配的 ZIP：Apple 芯片 Mac 用 `darwin-arm64`，Intel Mac 用 `darwin-x64`，常见 Windows 用 `win-x64`，ARM Windows 用 `win-arm64`。

完整解压，Mac 双击 `Mac-start.command`，Windows 双击 `Windows-start.bat`。Release 游戏包包含运行环境，无需安装 Node.js。请保持启动窗口开启，用 Chrome 访问自动打开的 3D 地址。不要下载 GitHub 自动生成的 Source code 包来直接试玩。详情见 [下载说明](DOWNLOAD.txt)。

发布流程：推送 `v*` 标签后，GitHub Actions 构建网页、校验并打包官方 Node.js 运行环境，全部包完成后创建 Release。首次成功发布前，下载页可能没有游戏包。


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

## 头部防抖与沿用标定

首次完成头部、手部标定和试射后，参数会保存在当前浏览器的本地存储中。下一次从同一个地址打开，右侧「摄像头启动方式」默认选择「使用上次标定」。开启摄像头并正视约 1 秒后即可开始，无需重复两套四步流程。也可选择重新完整标定、仅重标头部或仅重标手部。2D 和 3D 分开保存；摄像头或分辨率变化时要求重新标定。变更坐姿距离、浏览器、端口或清除网站数据后，可能需要重新标定。不会保存摄像头照片或视频。

头部控制增加各角度静止死区、中值滤波、自适应平滑、异常跳变确认及丢失后的稳定恢复。左右与上下灵敏度可分别设置为 0.5–1.5 倍，R 或「回正」按钮用于重设当前中心。建议先用 1.0 倍，若仍觉得过敏可降低至 0.7–0.8 倍。

运行 `npm test` 验证静止噪声、异常跳变、跟踪丢失、慢速转头、标定范围和存储校验。真人摄像头的抖动、舒适度仍需现场试玩确认。

## Mac / Windows 通用启动

Mac 双击 `start.command`，默认进入 3D。Windows 安装 Node.js 22 或更新版本后，完整解压通用测试包并双击 `Windows-start.bat`，游戏期间保持命令窗口开启。启动器打开默认浏览器，推荐使用 Chrome。地址为 `http://127.0.0.1:4387/?view=3d`。

从 GitHub 下载的源码不包含构建目录，首次需先运行 `npm ci` 和 `npm run build`。预构建测试包已包含网页、模型和素材。Windows 入口已检查脚本语法，尚未在真实 Windows 设备上实测。
