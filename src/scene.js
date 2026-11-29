import { W, H, ground, origin, target } from './physics.js';

const rings = ['#e8e4cb', '#e8e4cb', '#344139', '#344139', '#67a4ae', '#67a4ae', '#d46b4b', '#d46b4b', '#edbe5d', '#efcb72'];

function line(ctx, points, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}

function polygon(ctx, points, fill) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawLogo(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.lineCap = ctx.lineJoin = 'round';
  line(ctx, [[10, 51], [30, 20], [39, 34], [47, 25], [62, 51]], '#e6c482', 4);
  line(ctx, [[13, 58], [58, 58]], '#a5b78a', 3);
}

function drawArrow(ctx, x, y, rotation, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.lineCap = 'round';
  line(ctx, [[-62, 0], [-4, 0]], '#263626', 7);
  line(ctx, [[-62, 0], [-4, 0]], '#f0deaf', 3);
  polygon(ctx, [[0, 0], [-12, -4], [-10, 0], [-12, 4]], '#eceddb');
  polygon(ctx, [[-46, 0], [-55, -5], [-62, -5], [-58, 0], [-62, 5], [-55, 5]], '#edc571');
  ctx.restore();
}

function drawBow(ctx, angle, power, nocked) {
  const bend = nocked ? 16 + 64 * power : 15;
  ctx.save();
  ctx.translate(origin.x, origin.y);
  ctx.rotate(-angle * Math.PI / 180);
  line(ctx, [[-19, -82], [-bend, 0], [-19, 82]], '#232a21', 4.3);
  line(ctx, [[-19, -82], [-bend, 0], [-19, 82]], '#ffefd0', 1.6);
  ctx.beginPath();
  ctx.moveTo(-19, -82);
  ctx.bezierCurveTo(-28, -91, 19, -61, 14, -30);
  ctx.quadraticCurveTo(4, 0, 14, 30);
  ctx.bezierCurveTo(19, 61, -28, 91, -19, 82);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#3b2c22';
  ctx.lineWidth = 13;
  ctx.stroke();
  ctx.strokeStyle = '#c79554';
  ctx.lineWidth = 7;
  ctx.stroke();
  line(ctx, [[10, -13], [10, 13]], '#4b4e34', 12);
  for (const y of [-8, -2, 4, 10]) line(ctx, [[5, y], [15, y - 3]], '#a0a080', 1.5);
  if (nocked) drawArrow(ctx, 62 - bend, 0, 0);
  ctx.restore();
}

function drawTarget(ctx) {
  const { x, y, radius } = target;
  ellipse(ctx, x + 7, ground - 6, 96, 15, '#26331b55');
  line(ctx, [[x - 15, y + 34], [x - 61, ground]], '#423425', 14);
  line(ctx, [[x + 19, y + 30], [x + 66, ground]], '#413425', 14);
  line(ctx, [[x - 15, y + 38], [x - 61, ground - 1]], '#a48251', 7);
  line(ctx, [[x + 19, y + 36], [x + 65, ground - 1]], '#916f48', 7);
  line(ctx, [[x - 43, y + 127], [x + 43, y + 127]], '#826242', 8);
  ellipse(ctx, x + 10, y, radius * 0.87 + 7, radius + 9, '#4e402c');
  ellipse(ctx, x, y, radius * 0.84 + 7, radius + 7, '#b59c61');
  rings.forEach((color, index) => {
    const r = radius * (10 - index) / 10;
    ellipse(ctx, x, y, r * 0.84, r, '#27352d');
    ellipse(ctx, x, y, r * 0.84 - 0.8, r - 0.8, color);
  });
  line(ctx, [[x - 4, y], [x + 4, y]], '#3d32216f', 1);
  line(ctx, [[x, y - 4], [x, y + 4]], '#3d32216f', 1);
}

function placeBackground(ctx, image) {
  if (!image.complete || !image.naturalWidth) {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, '#c7c59e');
    gradient.addColorStop(0.62, '#9aa77a');
    gradient.addColorStop(1, '#56643d');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    polygon(ctx, [[0, 272], [194, 101], [410, 269], [611, 144], [830, 245], [1034, 146], [W, 234], [W, H], [0, H]], '#647b65');
    polygon(ctx, [[0, 428], [250, 353], [492, 410], [830, 373], [W, 414], [W, H], [0, H]], '#8d965d');
    return;
  }
  const scale = Math.max(W / image.naturalWidth, H / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.drawImage(image, (W - width) / 2, (H - height) / 2, width, height);
  const fade = ctx.createLinearGradient(0, 0, 0, H);
  fade.addColorStop(0, '#192c253d');
  fade.addColorStop(.26, '#1c2b2408');
  fade.addColorStop(.60, '#18262212');
  fade.addColorStop(1, '#17221555');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, W, H);
}

function drawPath(ctx, flight) {
  ctx.save();
  ctx.lineWidth = 3.3;
  ctx.setLineDash([6, 9]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  for (let i = 1; i <= 52; i++) {
    const point = flight.position(flight.end * i / 52);
    ctx.lineTo(point.x, point.y);
  }
  ctx.strokeStyle = '#34402bbd';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = '#fff2c8';
  ctx.lineWidth = 2.7;
  ctx.stroke();
  ctx.restore();
  const { x, y } = flight.impact;
  ellipse(ctx, x, y, 10, 10, '#283c2dbf');
  ellipse(ctx, x, y, 7, 7, '#f9d474');
  ellipse(ctx, x, y, 3, 3, '#263929');
}

export function createScene(canvas, illustration) {
  const ctx = canvas.getContext('2d');
  const background = new Image();
  background.src = illustration;

  return function draw({ angle, power, loaded, preview, active, hit, now }) {
    ctx.clearRect(0, 0, W, H);
    placeBackground(ctx, background);
    ellipse(ctx, origin.x, ground, 63, 10, '#2839274e');
    line(ctx, [[origin.x, ground - 21], [origin.x, ground + 9]], '#fff1c081', 3);
    drawTarget(ctx);
    if (preview) drawPath(ctx, preview);
    drawBow(ctx, angle, power, loaded);
    if (active) {
      const elapsed = Math.min(active.flight.end, (now - active.started) / 1000);
      const point = active.flight.position(elapsed);
      drawArrow(ctx, point.x, point.y, active.flight.direction(elapsed));
    }
    if (hit) {
      const fade = Math.min(1, (now - hit.finished) / 820);
      const { x, y } = hit.flight.impact;
      drawArrow(ctx, x, y, hit.flight.direction(hit.flight.end), .88);
      if (fade < 1) {
        ctx.beginPath();
        ctx.arc(x, y, 9 + 32 * fade, 0, 2 * Math.PI);
        ctx.strokeStyle = hit.flight.rings ? '#ffe399' : '#ebefc6';
        ctx.lineWidth = 3;
        ctx.globalAlpha = 1 - fade;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  };
}
