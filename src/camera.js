import { describeHands } from './gestures.js';
import { poseFromFace } from './head.js';

const chains = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [17, 0]];
const videoWidth = 640;
const framePeriod = 1000 / 30;
let detectorPromise;
let facePromise;

function getDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
      const base = import.meta.env.BASE_URL;
      const vision = await FilesetResolver.forVisionTasks(base + 'wasm');
      const model = { modelAssetPath: base + 'models/hand_landmarker.task' };
      const options = {
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      };
      try {
        return await HandLandmarker.createFromOptions(vision, { ...options, baseOptions: { ...model, delegate: 'GPU' } });
      } catch {
        return HandLandmarker.createFromOptions(vision, { ...options, baseOptions: model });
      }
    })().catch(error => {
      detectorPromise = null;
      throw error;
    });
  }
  return detectorPromise;
}

function getFaceDetector() {
  if (!facePromise) {
    facePromise = (async () => {
      const { FilesetResolver, FaceLandmarker } = await import('@mediapipe/tasks-vision');
      const base = import.meta.env.BASE_URL;
      const vision = await FilesetResolver.forVisionTasks(base + 'wasm');
      const model = { modelAssetPath: base + 'models/face_landmarker.task' };
      return FaceLandmarker.createFromOptions(vision, {
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
        baseOptions: { ...model, delegate: 'CPU' },
      });
    })().catch(error => {
      facePromise = null;
      throw error;
    });
  }
  return facePromise;
}

function paintHand(context, hand, width, height, color) {
  if (!hand) return;
  context.strokeStyle = color;
  context.lineWidth = 3;
  context.lineCap = 'round';
  for (const chain of chains) {
    context.beginPath();
    chain.forEach((index, i) => {
      const point = hand[index];
      if (i === 0) context.moveTo((1 - point.x) * width, point.y * height);
      else context.lineTo((1 - point.x) * width, point.y * height);
    });
    context.stroke();
  }
  context.fillStyle = color;
  for (const point of hand) {
    context.beginPath();
    context.arc((1 - point.x) * width, point.y * height, 3, 0, Math.PI * 2);
    context.fill();
  }
}

export async function startCamera(video, overlay, onFrame, onError, signal, onHead) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('摄像头需要通过本机网页地址开启。可以先用鼠标练习。');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { width: { ideal: videoWidth }, height: { ideal: 480 }, facingMode: 'user' },
  });
  let animation;
  let stopped = false;
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(animation);
    stream.getTracks().forEach(track => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
    signal.removeEventListener('abort', stop);
  };

  try {
    signal.throwIfAborted();
    signal.addEventListener('abort', stop, { once: true });
    video.srcObject = stream;
    await video.play();
    const detector = await getDetector();
    signal.throwIfAborted();
    const faceDetector = onHead ? await getFaceDetector() : null;
    signal.throwIfAborted();
    const context = overlay.getContext('2d');
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    const aspect = overlay.width / overlay.height;
    let lastFrame = -1;
    let lastRead = -Infinity;
    let lastHeadRead = -Infinity;
    function fail(error) {
      if (stopped) return;
      stop();
      onError(error);
    }
    stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => fail(new Error('摄像头连接已断开。'))));

    function tick(now) {
      if (stopped) return;
      try {
        if (video.readyState >= 2 && video.currentTime !== lastFrame && now - lastRead >= framePeriod - 1) {
          lastFrame = video.currentTime;
          lastRead = now;
          const result = detector.detectForVideo(video, now);
          let left;
          let right;
          result.handedness.forEach(([item], index) => {
            if (item?.score >= 0.55) {
              if (item.categoryName === 'Left') left = result.landmarks[index];
              if (item.categoryName === 'Right') right = result.landmarks[index];
            }
          });
          context.clearRect(0, 0, overlay.width, overlay.height);
          paintHand(context, left, overlay.width, overlay.height, '#b9f5a7');
          paintHand(context, right, overlay.width, overlay.height, '#ffcf75');
          onFrame(Boolean(left), Boolean(right), describeHands(left, right, aspect), now, left?.[9].y);
          if (faceDetector && now - lastHeadRead >= 67) {
            lastHeadRead = now;
            const head = faceDetector.detectForVideo(video, now);
            onHead(poseFromFace(head.facialTransformationMatrixes?.[0]), now);
          }
        } else if (Number.isFinite(lastRead) && now - lastRead > 230) {
          lastRead = -Infinity;
          context.clearRect(0, 0, overlay.width, overlay.height);
          onFrame(false, false, null, now);
          onHead?.(null, now);
        }
        animation = requestAnimationFrame(tick);
      } catch (error) {
        fail(error);
      }
    }
    animation = requestAnimationFrame(tick);
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
