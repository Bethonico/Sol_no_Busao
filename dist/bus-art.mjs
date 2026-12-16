import {paintAvatar} from './avatars.mjs';

const ink = '#0b1023';
const cyan = '#6cecf4';
const gold = '#ffcf56';
const frame = '#536180';

const skies = {
  morning: ['#5476a8', '#81adb9', '#c8dfc5', '#edd39d'],
  day: ['#367cab', '#5da8cb', '#80c2cf', '#b8e0d5'],
  evening: ['#463660', '#775077', '#bd687b', '#f3a078'],
  night: ['#0d1636', '#14234a', '#263a60', '#426083']
};

const numbers = {
  0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'],
  2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'],
  4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'],
  6: ['111', '100', '111', '101', '111'], 7: ['111', '001', '010', '010', '010'],
  8: ['111', '101', '111', '101', '111'], 9: ['111', '101', '111', '001', '111'],
  A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'],
  C: ['111', '100', '100', '100', '111'], D: ['110', '101', '101', '101', '110'],
  E: ['111', '100', '110', '100', '111'], F: ['111', '100', '110', '100', '100'],
  H: ['101', '101', '111', '101', '101'], L: ['100', '100', '100', '100', '111'],
  R: ['110', '101', '110', '101', '101'], S: ['111', '100', '111', '001', '111'],
  '-': ['000', '000', '111', '000', '000']
};

function painter(canvas) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.lineJoin = 'miter';
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const poly = (points, color, border, width = 1) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  };
  const line = (points, color, width = 1) => {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const sprite = (rows, x, y, size, color) => {
    rows.forEach((row, j) => [...row].forEach((point, i) => {
      if (point === '1') rect(x + i * size, y + j * size, size, size, color);
    }));
  };
  return {ctx, rect, poly, line, sprite};
}

export function drawMark(canvas) {
  painter(canvas)?.sprite([
    '0001000', '1000001', '0011100', '1011101', '0011100', '1000001', '0001000'
  ], 0, 0, 2, gold);
}

function octagon(x, y, size) {
  return [[x + size, y], [x + size * 3, y], [x + size * 4, y + size],
    [x + size * 4, y + size * 3], [x + size * 3, y + size * 4],
    [x + size, y + size * 4], [x, y + size * 3], [x, y + size]];
}

export function drawBoarding(canvas, route = '7710', avatar = 'david') {
  const p = painter(canvas);
  if (!p) return;
  const {rect, poly, line, sprite} = p;
  ['#161932', '#262346', '#393056', '#514163'].forEach((color, index) => rect(0, index * 29, 320, 29, color));
  poly([[0, 90], [29, 64], [48, 54], [62, 61], [82, 49], [111, 62], [131, 58], [163, 83], [320, 92], [320, 130], [0, 130]], '#302b50');
  for (const [x, y, w] of [[2, 62, 14], [18, 53, 20], [39, 72, 11], [51, 45, 16], [68, 60, 22], [94, 69, 18], [266, 39, 17], [284, 55, 15], [301, 37, 13]]) {
    rect(x, y, w, 120 - y, '#161b34');
    rect(x + 2, y - 3, w - 4, 3, '#32294c');
    for (let row = y + 5; row < 110; row += 8) {
      rect(x + 3, row, 2, 3, row % 3 === 0 ? '#f295bd' : '#4c748f');
      rect(x + w - 6, row, 2, 2, '#48778a');
    }
  }
  line([[4, 95], [86, 95], [86, 107], [320, 107]], '#7291a5', 2);
  rect(0, 119, 320, 61, '#171d32');
  poly([[0, 121], [310, 135], [320, 151], [0, 145]], '#485169');
  poly([[0, 145], [319, 151], [320, 159], [0, 153]], '#30374f');
  for (const [x, y, width] of [[7, 161, 57], [83, 163, 41], [138, 166, 27], [254, 167, 64]]) {
    rect(x, y, width, 2, '#655b83');
    rect(x + 4, y + 4, width - 10, 1, '#3d7090');
  }
  rect(20, 74, 3, 77, '#658197');
  rect(22, 75, 2, 76, '#282f49');
  rect(13, 71, 17, 19, ink);
  rect(15, 73, 13, 13, '#319bad');
  rect(17, 76, 9, 5, cyan);
  rect(17, 82, 2, 2, cyan);
  rect(24, 82, 2, 2, cyan);
  poly([[78, 131], [278, 134], [307, 151], [92, 155]], '#11162b');
  poly([[79, 52], [98, 37], [273, 44], [294, 64], [302, 118], [289, 136], [81, 134], [73, 126], [73, 61]], '#313d5b', ink, 3);
  poly([[79, 54], [99, 41], [270, 48], [288, 64], [84, 60]], '#617490');
  poly([[83, 65], [287, 72], [294, 113], [80, 108]], '#17283f', ink);
  for (let x = 86; x < 194; x += 27) {
    poly([[x, 69], [x + 22, 70], [x + 22, 103], [x, 102]], '#263a53', '#527f92');
    line([[x + 2, 73], [x + 19, 74]], cyan, 1);
    line([[x + 3, 93], [x + 16, 81]], '#44637a', 2);
  }
  poly([[80, 110], [291, 115], [287, 131], [81, 130]], '#3c4e6c');
  line([[78, 116], [196, 118], [198, 122], [284, 125]], '#f278b2', 2);
  line([[83, 106], [195, 109]], cyan, 2);
  poly([[206, 67], [248, 69], [250, 132], [205, 132]], '#112339', '#80b2c4', 2);
  poly([[210, 73], [243, 76], [245, 117], [209, 118]], '#1c4359');
  line([[211, 75], [211, 118], [245, 118]], cyan, 2);
  line([[239, 83], [239, 110], [218, 110]], '#da90c3', 1);
  poly([[210, 118], [245, 118], [251, 134], [204, 134]], '#637388', ink);
  rect(210, 120, 36, 2, '#d1b58d');
  rect(207, 127, 42, 2, gold);
  poly([[254, 76], [284, 79], [291, 112], [255, 111]], '#254958', ink);
  line([[258, 81], [281, 84], [285, 99]], '#689bb0', 2);
  rect(258, 60, 31, 13, '#112036');
  const digits = [...route.toUpperCase()].slice(0, 7);
  digits.forEach((char, i) => sprite(numbers[char] || numbers['-'], 274 - digits.length * 2 + i * 4, 63, 1, gold));
  rect(284, 121, 11, 4, '#b8ffff');
  line([[295, 123], [319, 133]], '#527d88', 2);
  for (const x of [98, 264]) {
    poly(octagon(x, 123, 6), '#101526', '#152037');
    poly(octagon(x + 5, 128, 4), '#445775');
    rect(x + 10, 133, 6, 5, '#8794a9');
  }
  paintAvatar(p.ctx, avatar, 174, 75, {scale: 2, pose: 'boarding'});
}

const windows = [
  [[4, 33], [53, 47], [53, 111], [4, 127]],
  [[59, 50], [95, 59], [95, 99], [59, 109]],
  [[101, 61], [128, 68], [128, 91], [101, 98]]
];

export function drawInterior(canvas, side, phase, seat, avatar = 'david', glance = 0, minutes) {
  const p = painter(canvas);
  if (!p) return;
  const {ctx, rect, poly, line} = p;
  const sky = skies[phase] || skies.day;
  const night = phase === 'night';
  const dominantSide = side === 'mixed' && minutes
    ? Math.sign(minutes.right - minutes.left)
    : 0;
  const sunDirection = side === 'left' ? -1 : side === 'right' ? 1 : dominantSide;
  rect(0, 0, 320, 180, '#1b243f');
  poly([[0, 180], [320, 180], [189, 108], [131, 108]], '#272d45', ink, 2);
  poly([[97, 180], [223, 180], [169, 107], [151, 107]], '#3a4a66');
  line([[105, 180], [149, 112]], '#83b5be');
  line([[215, 180], [171, 112]], '#83b5be');
  for (const [y, x] of [[121, 145], [136, 136], [155, 122], [177, 102]]) line([[x, y], [320 - x, y]], '#56607a');
  poly([[0, 0], [320, 0], [190, 57], [130, 57]], '#303b59', ink, 2);
  poly([[54, 0], [266, 0], [181, 42], [139, 42]], '#17263c');
  for (const [x, y, w] of [[125, 10, 70], [137, 24, 46], [145, 34, 30]]) {
    rect(x - 3, y - 1, w + 6, 4, '#365c74');
    rect(x, y, w, 2, '#a4f3f3');
  }
  rect(131, 56, 58, 54, '#344261');
  rect(136, 64, 48, 25, ink);
  rect(138, 66, 44, 9, sky[1]);
  rect(138, 75, 44, 12, sky[2]);
  poly([[139, 84], [151, 76], [160, 82], [171, 78], [182, 83], [182, 87], [138, 87]], '#36526b');
  rect(139, 91, 42, 12, '#192e47');
  rect(144, 94, 18, 3, cyan);
  rect(170, 96, 6, 4, '#f48abb');

  for (const windowSide of ['left', 'right']) {
    ctx.save();
    if (windowSide === 'right') {
      ctx.translate(320, 0);
      ctx.scale(-1, 1);
    }
    const alternating = side === 'mixed' && minutes?.[windowSide] > 0;
    const sunny = side === windowSide || alternating;
    poly([[0, 23], [132, 62], [132, 103], [0, 156]], sunny ? '#584c58' : '#293654', ink, 2);
    for (const [index, window] of windows.entries()) {
      const top = Math.min(window[0][1], window[1][1]);
      const bottom = Math.max(window[2][1], window[3][1]);
      ctx.save();
      poly(window, sky[0]);
      ctx.clip();
      const band = Math.ceil((bottom - top) / sky.length);
      sky.forEach((color, i) => rect(0, top + band * i, 130, band, color));
      if (night) {
        for (const [x, y] of [[12, 57], [22, 74], [40, 65], [77, 67], [85, 76], [113, 76]]) {
          rect(x, y, 1, 1, '#cde8ff');
        }
      }
      if (sunny && !alternating && index === 0) {
        const y = phase === 'day' ? 53 : phase === 'morning' ? 63 : 77;
        poly(octagon(18, y - 1, 5), '#f1ac5c');
        poly(octagon(22, y + 3, 3), gold);
        rect(11, y + 9, 5, 1, '#ffe4aa');
        rect(39, y + 9, 7, 1, '#ffe4aa');
      }
      poly([[0, 106], [14, 95], [31, 98], [51, 89], [79, 95], [97, 84], [130, 89], [130, 136], [0, 140]],
        night ? '#1b2e49' : phase === 'evening' ? '#754f6d' : '#46798e');
      for (const [x, y, w, h] of [[3, 109, 14, 27], [22, 99, 12, 32], [39, 102, 16, 26], [70, 91, 11, 27], [89, 94, 15, 27]]) {
        rect(x, y, w, h, sunny ? '#74605d' : '#293b57');
        rect(x + 3, y + 4, 2, 2, sunny ? gold : '#689bbc');
      }
      ctx.restore();
      line([...window, window[0]], sunny ? '#9e754a' : '#526581', 2);
    }
    if (sunny) {
      const opacity = alternating ? .12 : .24;
      poly([[8, 65], [50, 72], [197, 133], [126, 147]], 'rgba(255, 211, 117, ' + opacity + ')');
      poly([[13, 92], [49, 93], [175, 148], [109, 158]], 'rgba(255, 221, 127, ' + opacity + ')');
    }
    line([[1, 21], [132, 61]], '#76e3e9', 2);
    line([[56, 39], [56, 148]], sunny ? gold : '#8da9c6', 2);
    line([[99, 55], [99, 124]], '#7696ab', 2);
    for (const [x, y, w, h] of [[104, 94, 33, 22], [73, 111, 43, 26], [35, 130, 58, 33], [-10, 152, 75, 41]]) {
      if (y === 130 && seat === windowSide) {
        const localDirection = windowSide === 'left' ? sunDirection : -sunDirection;
        paintAvatar(ctx, avatar, 55, 83, {
          scale: 2, pose: 'seated',
          light: localDirection, look: glance * (localDirection || 1)
        });
      }
      poly([[x + 3, y], [x + w - 4, y], [x + w, y + 4], [x + w, y + h], [x, y + h], [x, y + 4]],
        sunny ? '#79526a' : '#29496c', ink, 2);
      rect(x + 4, y + 4, w - 9, 6, sunny ? '#a57470' : '#3f668b');
      rect(x + 7, y + 13, w - 15, 2, sunny ? '#ebbc72' : '#63acc3');
      rect(x + 10, y + 19, 3, 2, '#cfc6e2');
    }
    ctx.restore();
  }
  if (seat === 'aisle') {
    paintAvatar(ctx, avatar, 145, 110, {
      scale: 1.5, pose: 'standing', light: sunDirection, look: glance * (sunDirection || 1)
    });
  }
}
