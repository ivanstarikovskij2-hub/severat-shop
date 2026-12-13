import { paperRandom } from './catalog-peel.js?v=paper-motion';
import { writeCatalogLabel } from './catalog-lettering.js?v=tag-fold';

import { paperSurface } from './catalog-peel.js?v=paper-motion';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function layer(width, height) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  return image.getContext('2d', { willReadFrequently: true });
}

// Store when each droplet lands. Thousands of individual deposits build up the
// sprayed edges without repainting a stack of filters on every frame.
function makeBlack(sheet, height, paper, random) {
  const { width, titleX, headingBottom, ripY, mobile } = sheet;
  const ink = new ImageData(width, height);
  const arrival = new Uint8Array(width * height);
  const left = Math.max(0, titleX - 25);
  const right = width - titleX * .48;
  const [a, b, c] = Array.from({ length: 3 }, () => random() * Math.PI * 2);
  const softness = .8 + random() * .35;
  const passes = Array.from({ length: width }, (_, x) => {
    const position = (x - left) / (right - left);
    return .045 + .83 * (mobile ? position : position + .145 * Math.sin(Math.PI * position));
  });
  const top = Array.from({ length: width }, (_, x) => (mobile ? 14 : 16)
    + Math.sin(x * .044 + a) * 3 + Math.cos(x * .018 + b) * 4);
  const bottom = Array.from({ length: width }, (_, x) => Math.max(ripY(x) + 10, headingBottom + 9));
  for (let y = 0; y < height; y++) {
    const tapeMargin = Math.max(0, sheet.borderWidth * .83 - y) * .85;
    const leftEdge = left + tapeMargin + Math.sin(y * .125 + a) * 3;
    const rightEdge = right + Math.sin(y * .09 + b) * 7;
    const sweep = Math.sin(y * .031 + b) * .025 + Math.cos(y * .08 + c) * .013;
    for (let x = Math.max(0, Math.floor(leftEdge - 14)); x < Math.min(width, rightEdge + 14); x++) {
      const distance = Math.min(x - leftEdge, rightEdge - x, y - top[x], bottom[x] - y);
      if (distance < -11) continue;
      const index = y * width + x;
      const pixel = index * 4;
      const grain = random();
      const opacity = distance > 7 ? 1 : clamp((distance + 10) / 18 + (grain - .52) * .65 * softness, 0, 1);
      if (grain > opacity * 1.65 && distance < 3) continue;
      // Preserve the actual folds of the nine-slice poster under the pigment.
      const tone = 1 + paper[pixel] * .87 + (grain - .5) * 6;
      ink.data[pixel] = tone;
      ink.data[pixel + 1] = tone;
      ink.data[pixel + 2] = tone + 1;
      ink.data[pixel + 3] = opacity * paper[pixel + 3];
      const pass = passes[x] + sweep + (grain - .5) * .145 * softness;
      arrival[index] = clamp(Math.round(pass * 254), 1, 237);
    }
  }
  const mist = [];
  for (let index = 0; index < width * 2; index++) {
    const x = Math.floor(left + random() * (right - left));
    const y = Math.floor(random() * height);
    const deposit = arrival[y * width + x];
    if (deposit) mist.push({ x, y, deposit: deposit / 255, size: .35 + random() * 1.1,
      drift: (random() - .5) * 9, strength: .11 + random() * .27 });
  }
  return { ink, arrival, mist };
}

// Prepare the next coat in small slices while the black spray is moving.
function* makeWhite(sheet, height, paper, title, random) {
  const { width, titleX } = sheet;
  const stencil = layer(width, height);
  const { end, scale } = writeCatalogLabel(stencil, sheet, title, random);
  yield;
  const haze = layer(width, height);
  haze.filter = `blur(${Math.max(.5, scale)}px)`;
  haze.drawImage(stencil.canvas, 0, 0);
  const soft = haze.getImageData(0, 0, width, height).data;
  yield;
  haze.clearRect(0, 0, width, height);
  haze.filter = `blur(${scale * 5.7}px)`;
  haze.drawImage(stencil.canvas, 0, 0);
  const fringe = haze.getImageData(0, 0, width, height).data;
  yield;
  const ink = stencil.getImageData(0, 0, width, height);
  const arrival = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    if (y % 16 === 0) yield;
    const wave = .035 * Math.sin(y * .088);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const pixel = i * 4;
      const body = ink.data[pixel + 3] * .28 + soft[pixel + 3] * .72;
      const fog = fringe[pixel + 3];
      if (!body && !fog) continue;
      const grain = random();
      const worn = Math.min(.32, Math.abs(paper[pixel] - 16) * .007);
      const splash = 1 + 1.38 * Math.exp(-(((x - titleX) / (scale * 28)) ** 2));
      const mist = fog * (.19 + grain ** 3 * .66) * splash;
      const speck = random() * 255 < fog * .28 * splash ? 28 + random() * 78 : 0;
      ink.data[pixel] = 249;
      ink.data[pixel + 1] = 246;
      ink.data[pixel + 2] = 242;
      ink.data[pixel + 3] = body * (.92 - worn - grain ** 3 * .17)
        + (mist + speck) * (1 - body / 255);
      const pass = .04 + .79 * (x - titleX) / (end - titleX) + wave + (random() - .5) * .18;
      arrival[i] = clamp(Math.round(pass * 255), 1, 237);
    }
  }
  return { ink, arrival };
}

// Bound each arrival time by its leftmost and rightmost droplets. Only
// the moving edge needs a new alpha value or an upload to the canvas.
function prepareDisplay(coat) {
  const { ink, arrival } = coat;
  const left = new Uint32Array(256).fill(ink.width);
  const right = new Uint32Array(256);
  const display = new ImageData(new Uint8ClampedArray(ink.data), ink.width, ink.height);
  for (let i = 0; i < arrival.length; i++) {
    const time = arrival[i];
    if (!time) continue;
    const x = i % ink.width;
    left[time] = Math.min(left[time], x);
    right[time] = Math.max(right[time], x + 1);
    display.data[i * 4 + 3] = 0;
  }
  return { ...coat, display, left, right, limit: 0 };
}

function reveal(context, layerData, progress) {
  const limit = progress * 255;
  const { ink, arrival, display, left, right } = layerData;
  let start = ink.width, end = 0;
  for (let t = Math.max(1, Math.floor(layerData.limit - 18)); t <= limit; t++) {
    start = Math.min(start, left[t]);
    end = Math.max(end, right[t]);
  }
  layerData.limit = limit;
  if (end <= start) return;
  for (let row = 0; row < arrival.length; row += ink.width) {
    for (let index = row + start; index < row + end; index++) {
      const alpha = index * 4 + 3;
      display.data[alpha] = ink.data[alpha] * clamp((limit - arrival[index]) / 18, 0, 1);
    }
  }
  context.putImageData(display, 0, 0, start, 0, end - start, ink.height);
}

function sprayMist(context, mist, progress) {
  if (progress === 0 || progress === 1) return;
  context.save();
  context.fillStyle = '#b2adab';
  for (const { x, y, deposit, size, drift, strength } of mist) {
    const life = (progress - deposit + .11) / .16;
    if (life <= 0 || life >= 1) continue;
    context.globalAlpha = Math.sin(life * Math.PI) * strength * Math.min(1, (1 - progress) * 16);
    context.fillRect(x + drift * life, y - 2.8 * life, size, size);
  }
  context.restore();
}

export function prepareInk(sheet, seed) {
  const { width, cut } = sheet;
  const height = Math.ceil(cut + 31);
  const paper = paperSurface(sheet, height).getImageData(0, 0, width, height).data;
  const black = makeBlack(sheet, height, paper, paperRandom(seed ^ 0x7f6e45));
  return { paper, black: prepareDisplay(black), height };
}

export function paintCatalogTitle(canvas, sheet, title, seed, prepared = prepareInk(sheet, seed)) {
  const { width } = sheet;
  const { height, black, paper } = prepared;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const stencil = layer(width, height);
  const lettering = makeWhite(sheet, height, paper, title.toLocaleUpperCase('ru'), paperRandom(seed ^ 0x2d0b93));
  let white;
  let blackProgress = 0;
  let textProgress = 0;
  const backing = layer(width, height);

  return (blackTime, textTime) => {
    if (!white && (blackTime > 0 || textTime > 0)) {
      const deadline = performance.now() + 3;
      do {
        const step = lettering.next();
        if (step.done) {
          white = prepareDisplay(step.value);
          break;
        }
      } while (textTime > 0 || performance.now() < deadline);
    }
    if (blackTime !== blackProgress) reveal(backing, black, blackTime);
    if (textTime !== textProgress) reveal(stencil, white, textTime);
    blackProgress = blackTime;
    textProgress = textTime;
    context.clearRect(0, 0, width, height);
    context.drawImage(backing.canvas, 0, 0);
    sprayMist(context, black.mist, blackTime);
    if (textTime > 0) context.drawImage(stencil.canvas, 0, 0);
  };
}
