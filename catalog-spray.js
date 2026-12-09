import { paperRandom } from './catalog-peel.js?v=final-motion';
import { writeCatalogLabel } from './catalog-lettering.js?v=final-motion';

const material = new Image();
material.src = 'catalog-paper.png';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function layer(width, height) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  return image.getContext('2d', { willReadFrequently: true });
}

function paperPixels(width, height, sheetHeight, edge) {
  const surface = layer(width, height);
  if (material.naturalWidth) {
    const sourceX = [0, 280, material.naturalWidth - 280, material.naturalWidth];
    const sourceY = [0, 280, material.naturalHeight - 280, material.naturalHeight];
    const x = [0, edge, width - edge, width];
    const y = [0, edge, sheetHeight - edge, sheetHeight];
    for (let row = 0; row < 3; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        surface.drawImage(material, sourceX[column], sourceY[row], sourceX[column + 1] - sourceX[column], sourceY[row + 1] - sourceY[row], x[column], y[row], x[column + 1] - x[column], y[row + 1] - y[row]);
      }
    }
  } else {
    surface.fillStyle = '#171719';
    surface.fillRect(0, 0, width, height);
  }
  return surface.getImageData(0, 0, width, height).data;
}

// Store when each droplet lands. Thousands of individual deposits build up the
// sprayed edges without repainting a stack of filters on every frame.
function makeBlack(sheet, height, paper, random) {
  const { width, titleX, headingBottom, menuRight, ripY } = sheet;
  const ink = new ImageData(width, height);
  const arrival = new Uint8Array(width * height);
  const left = Math.max(19, titleX - 20);
  const right = width - Math.max(22, titleX * .75);
  const narrow = width < 610;
  const top = narrow ? 24 : 34;
  const [a, b, c] = Array.from({ length: 3 }, () => random() * Math.PI * 2);
  const fromRight = random() > .58;
  const softness = .8 + random() * .45;
  const topEdges = Array.from({ length: width }, (_, x) => top + Math.sin(x * .044 + a) * 5 + Math.cos(x * .018 + b) * 7);
  const bottomEdges = Array.from({ length: width }, (_, x) => Math.max(ripY(x) + 7,
    x <= menuRight + 20 ? headingBottom + 9 : 0));
  for (let y = top - 12; y < height; y += 1) {
    const tapeMargin = narrow ? Math.max(0, 47 - y) * .3 : Math.max(0, 83 - y) * .68;
    const leftEdge = left + tapeMargin + Math.sin(y * .125 + a) * 4;
    const rightEdge = right + Math.sin(y * .09 + b) * 7;
    const sweep = Math.sin(y * .031 + b) * .046 + Math.cos(y * .08 + c) * .017;
    for (let x = Math.max(0, Math.floor(leftEdge - 14)); x < Math.min(width, rightEdge + 14); x += 1) {
      const distance = Math.min(x - leftEdge, rightEdge - x, y - topEdges[x], bottomEdges[x] - y);
      if (distance < -11) continue;
      const index = y * width + x;
      const pixel = index * 4;
      const grain = random();
      const opacity = distance > 7 ? 1 : clamp((distance + 10) / 18 + (grain - .52) * .65 * softness, 0, 1);
      if (grain > opacity * 1.65 && distance < 3) continue;
      const tone = 4 + paper[pixel] * .53 + (grain - .5) * 4;
      ink.data[pixel] = tone;
      ink.data[pixel + 1] = tone;
      ink.data[pixel + 2] = tone + 1;
      ink.data[pixel + 3] = opacity * paper[pixel + 3];
      const progress = (fromRight ? right - x : x - left) / (right - left);
      const pass = .075 + .81 * progress + sweep + (grain - .5) * .17 * softness;
      arrival[index] = clamp(Math.round(pass * 254), 1, 254);
    }
  }
  const mist = [];
  for (let index = 0; index < 1150; index += 1) {
    const x = Math.floor(left + random() * (right - left));
    const y = Math.floor(top + random() * (height - top));
    const deposit = arrival[y * width + x];
    if (deposit) mist.push({ x, y, deposit: deposit / 255, size: .35 + random() * 1.1,
      drift: (random() - .5) * 9, strength: .10 + random() * .23 });
  }
  return { ink, arrival, mist };
}

function reveal(context, layerData, progress) {
  const limit = progress * 255;
  const { ink, arrival, display } = layerData;
  for (let index = 0; index < arrival.length; index += 1) {
    const alpha = index * 4 + 3;
    display.data[alpha] = arrival[index] > 0 && arrival[index] <= limit ? ink.data[alpha] : 0;
  }
  context.putImageData(display, 0, 0);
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

export function paintCatalogTitle(canvas, sheet, title, seed) {
  const { width, cut, height: sheetHeight, borderWidth } = sheet;
  const height = Math.ceil(cut + 31);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  const stencil = layer(width, height);
  const black = makeBlack(sheet, height, paperPixels(width, height, sheetHeight, borderWidth), paperRandom(seed ^ 0x7f6e45));
  const writeLabel = writeCatalogLabel(stencil, sheet, title.toLocaleUpperCase('ru'), paperRandom(seed ^ 0x2d0b93));
  black.display = new ImageData(new Uint8ClampedArray(black.ink.data), width, height);
  let blackProgress = -1;
  let textProgress = -1;
  const backing = layer(width, height);

  return (blackTime, textTime) => {
    if (blackTime !== blackProgress) reveal(backing, black, blackTime);
    if (textTime !== textProgress) writeLabel(textTime);
    blackProgress = blackTime;
    textProgress = textTime;
    context.clearRect(0, 0, width, height);
    context.drawImage(backing.canvas, 0, 0);
    sprayMist(context, black.mist, blackTime);
    context.drawImage(stencil.canvas, 0, 0);
  };
}
