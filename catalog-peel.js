const ease = value => value * value * (3 - 2 * value);

export function paperRandom(seed) {
  let state = seed || 0xa53c90;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

export function paperGeometry(poster, seed) {
  const random = paperRandom(seed);
  const [a, b, c, d] = Array.from({ length: 4 }, () => random() * Math.PI * 2);
  // Keep the new profile stable throughout this transition and through resizing.
  const irregularity = distance => 4.7 * Math.sin(distance * .047 + a) * Math.cos(distance * .016 + d)
    + 2.8 * Math.cos(distance * .137 + b) + 1.7 * Math.sin(distance * .388 + c)
    + 1.2 * Math.cos(distance * .72 + d) * Math.sin(distance * .19);
  const width = poster.offsetWidth;
  const height = poster.offsetHeight;
  const heading = poster.querySelector('.catalog-heading');
  const mobile = matchMedia('(max-width: 660px)').matches;
  const titleX = heading.offsetLeft;
  const headingBottom = heading.offsetTop + heading.offsetHeight;
  const cut = mobile ? Math.max(153, headingBottom + 28) : headingBottom;
  const depth = Math.max(130, height - cut);
  const pitch = mobile ? 1.2 + random() * .28 : 1.02 + random() * .36;
  const diagonal = Math.hypot(depth, width * pitch);
  // The loose corner always starts at bottom right. The normal points
  // out of the attached region towards the part pulled up from the page.
  const nx = depth / diagonal;
  const ny = width * pitch / diagonal;
  const first = -ny * width - 18;
  const last = nx * height + 18;
  const length = last - first;
  const samples = Math.ceil(length / 6);
  const edge = Array.from({ length: samples + 1 }, (_, index) => {
    const tangent = first + length * index / samples;
    return { x: -ny * tangent, y: nx * tangent, offset: irregularity(tangent) };
  });
  // A coarse tear determines the slope. Smaller breaks split the two paper
  // layers independently, down to individual threads on the exposed edge.
  const noise = step => {
    const values = Array.from({ length: Math.ceil(width / step) + 2 }, () => random() * 2 - 1);
    return x => {
      const t = x / step;
      const i = Math.floor(t);
      return values[i] + (values[i + 1] - values[i]) * (t - i);
    };
  };
  const major = noise(width / 8);
  const mid = noise(21);
  const fine = noise(5);
  const chip = noise(1.5);
  const strata = noise(28);
  const rise = Math.min(width * .059, cut * (cut < 190 ? .17 : .23));
  const ripY = x => {
    const t = x / width;
    return cut - rise * (.08 + .83 * t + .17 * Math.sin(t * 3.2 * Math.PI))
      + rise * .21 * major(x) + mid(x) * 4 + fine(x) * 2 + chip(x) * 1.65;
  };
  const outline = Array.from({ length: Math.ceil(width / 1.5) + 1 }, (_, index) => {
    const x = Math.min(width, index * 1.5);
    return [x, ripY(x)];
  });
  const borderWidth = Number.parseFloat(getComputedStyle(poster, '::before').borderImageWidth) || Math.min(126, Math.max(48, innerWidth * .095));
  const top = [], bottom = [], ply = [], fuzz = [];
  for (const [x, y] of outline) {
    if (Math.min(x, width - x) < borderWidth * .14) continue;
    const thickness = (mobile ? .62 : 1) * (3 + 6 * Math.max(0, strata(x)) + 2.8 * random());
    const ridge = y - thickness;
    top.push(`${x} ${ridge.toFixed(1)}`);
    bottom.push(`${x} ${(y + .8).toFixed(1)}`);
    ply.push(`${x} ${(ridge + thickness * (.24 + random() * .52)).toFixed(1)}`);
    if (random() < .43) {
      const side = random() > .52 ? -1 : 1;
      const base = side < 0 ? ridge : y;
      const dx = (random() - .5) * 15;
      const dy = (1 + random() ** 3 * 7) * side;
      fuzz.push(`M${x} ${base.toFixed(1)}q${(dx * .24).toFixed(1)} ${(dy * .85).toFixed(1)} ${dx.toFixed(1)} ${dy.toFixed(1)}`);
    }
  }
  const ridgePath = 'M' + top.join(' ') + ' L';
  const corePath = ridgePath + bottom.reverse().join(' ') + 'Z';
  const plyPath = ridgePath + ply.reverse().join(' ') + 'Z';
  const svgOutline = outline.map(([x, y]) => `${x} ${y.toFixed(2)}`).reverse().join(',');
  return { width, height, cut, mobile, titleX, headingBottom, borderWidth, nx, ny, edge, ripY,
    corePath, plyPath, fuzzPath: fuzz.join(''), outline, svgOutline, span: nx * width + ny * height };
}

function attachedPoints({ nx, ny, edge }, crease) {
  const point = ({ x, y }, d) => `${(x + d * nx).toFixed(2)} ${(y + d * ny).toFixed(2)}`;
  const points = [point(edge[0], -24), point(edge.at(-1), -24)];
  for (let i = edge.length - 1; i >= 0; i--) {
    points.push(point(edge[i], crease + edge[i].offset));
  }
  return points.join(',');
}

function copyNavigator(poster) {
  const front = poster.cloneNode(true);
  front.removeAttribute('inert');
  front.style.removeProperty('clip-path');
  front.querySelector('.catalog-spray').remove();
  for (const element of [front, ...front.querySelectorAll('[id]')]) element.removeAttribute('id');
  return front;
}

const material = new Image();
material.src = 'catalog-paper.png';
const grain = new Image();
grain.src = 'crumpled-paper.jpg';

function layer(width, height) {
  const image = document.createElement('canvas');
  image.width = width;
  image.height = height;
  return image.getContext('2d', { willReadFrequently: true });
}

export function paperSurface({ width, height: sheetHeight, borderWidth: edge }, height = sheetHeight) {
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
  return surface;
}

// The flat poster remains interactive HTML. Only the curling strips need a
// texture. Share two surfaces across all chords instead of cloning the DOM,
// filters and SVG paths for every strip.
function drawFace(ctx, poster) {
  const box = poster.getBoundingClientRect();
  const figure = poster.querySelector('.outfit-figure img');
  const rect = figure.getBoundingClientRect();
  if (figure.naturalWidth) {
    ctx.save();
    ctx.globalAlpha = .16;
    ctx.translate(rect.left - box.left, rect.top - box.top);
    ctx.scale(rect.width / 1024, rect.height / 1536);
    ctx.save();
    ctx.clip(new Path2D(document.querySelector('#outfit-cutout path').getAttribute('d')));
    ctx.drawImage(figure, 0, 0, 1024, 1536);
    ctx.restore();
    ctx.lineWidth = 2 * 1024 / rect.width;
    ctx.shadowBlur = 5;
    for (const path of poster.querySelectorAll('.outfit-zone path')) {
      ctx.shadowColor = ctx.strokeStyle = getComputedStyle(path).getPropertyValue('--neon').trim();
      ctx.stroke(new Path2D(path.getAttribute('d')));
    }
    ctx.restore();
  }
  ctx.textBaseline = 'middle';
  for (const button of poster.querySelectorAll('.catalog-categories button')) {
    const style = getComputedStyle(button);
    const { left, top, width, height } = button.getBoundingClientRect();
    const x = left - box.left, y = top - box.top;
    const neon = style.getPropertyValue('--neon').trim();
    ctx.fillStyle = style.backgroundColor;
    ctx.fillRect(x, y, width, height);
    ctx.fillStyle = style.borderBottomColor;
    ctx.fillRect(x, y + height - 1, width, 1);
    ctx.fillStyle = style.color;
    ctx.font = style.fontSize + ' ' + style.fontFamily;
    ctx.fillText(button.textContent, x + 24, y + height / 2);
    ctx.fillStyle = ctx.strokeStyle = neon;
    ctx.beginPath();
    ctx.arc(x + 9, y + height / 2, 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillText('↘', x + width - 22, y + height / 2);
  }
}

function paperBack(sheet, paper) {
  const { width, height } = sheet;
  const back = layer(width, height);
  back.filter = 'grayscale(1) invert(1) sepia(.24) brightness(.93) contrast(1.13)';
  back.drawImage(paper, 0, 0);
  back.filter = 'none';
  if (grain.naturalWidth) {
    const tile = layer(460, Math.round(460 * grain.naturalHeight / grain.naturalWidth));
    tile.drawImage(grain, 0, 0, tile.canvas.width, tile.canvas.height);
    tile.globalCompositeOperation = 'multiply';
    tile.fillStyle = '#e4d7c7';
    tile.fillRect(0, 0, tile.canvas.width, tile.canvas.height);
    back.globalCompositeOperation = 'multiply';
    back.globalAlpha = .9;
    back.fillStyle = back.createPattern(tile.canvas, 'repeat');
    back.fillRect(0, 0, width, height);
    back.globalCompositeOperation = 'destination-in';
    back.globalAlpha = 1;
    back.drawImage(paper, 0, 0);
  }
  return back.canvas;
}

export function prepareFold(poster, sheet) {
  const fold = {};
  // Spread the two textures over the spray pass. Finish synchronously only
  // if the tab was throttled or hidden during the entire transition.
  function prepare() {
    if (fold.ready) return;
    if (!fold.front) fold.front = paperSurface(sheet).canvas;
    else if (!sheet.fibers) sheet.fibers = makeFibers(sheet);
    else if (!fold.back) fold.back = paperBack(sheet, fold.front);
    else {
      drawFace(fold.front.getContext('2d'), poster);
      const upper = new Path2D();
      upper.moveTo(0, 0);
      for (const [x, y] of sheet.outline) upper.lineTo(x, y);
      upper.lineTo(sheet.width, 0);
      for (const face of [fold.front, fold.back]) {
        const context = face.getContext('2d');
        context.globalCompositeOperation = 'destination-out';
        context.fill(upper);
      }
      fold.ready = true;
      return;
    }
  }
  fold.prepare = prepare;
  fold.finish = () => {
    while (!fold.ready) prepare();
  };
  return fold;
}

function curlSurface(deck, tear, fold) {
  fold.finish();
  const { width, height, nx, ny, outline, edge } = tear;
  const ctx = layer(width, height);
  const canvas = ctx.canvas;
  canvas.className = 'paper-curl';
  canvas.setAttribute('aria-hidden', 'true');
  deck.append(canvas);
  const lower = new Path2D();
  for (const [x, y] of outline) lower.lineTo(x, y);
  lower.lineTo(width, height);
  lower.lineTo(0, height);
  lower.closePath();
  ctx.clip(lower);
  const count = tear.mobile || navigator.hardwareConcurrency < 5 ? 6 : 8;
  const offset = (nx * width + ny * height) / 2;
  const centre = (nx * height - ny * width) / 2;
  const first = -ny * width - 18;
  const last = nx * height + 18;

  function draw(crease, arc, length) {
    ctx.clearRect(0, 0, width, height);
    if (length <= 2) return;
    const radius = length / arc;
    const step = length / count;
    const bulge = radius * Math.sin(Math.min(arc, Math.PI / 2));
    const reach = 24 + length * .35;
    const lift = radius * (1 - Math.cos(Math.min(arc, Math.PI / 2)));
    const peak = offset + (crease + bulge - offset) * 1150 / (1150 - lift) - 2;
    const shade = ctx.createLinearGradient(peak * nx, peak * ny, (peak + reach) * nx, (peak + reach) * ny);
    shade.addColorStop(0, '#130d0bca');
    shade.addColorStop(.47, '#21161361');
    shade.addColorStop(1, 'transparent');
    ctx.fillStyle = shade;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(peak * nx - first * ny, peak * ny + first * nx);
    ctx.lineTo(peak * nx - last * ny, peak * ny + last * nx);
    ctx.lineTo((peak + reach) * nx - last * ny, (peak + reach) * ny + last * nx);
    ctx.lineTo((peak + reach) * nx - first * ny, (peak + reach) * ny + first * nx);
    ctx.clip();
    ctx.fillRect(0, 0, width, height);
    ctx.restore();

    // Project the same circular arc as the CSS perspective camera. Points
    // on each crease have identical depth. Interpolate between adjacent
    // projected creases, keeping the texture fixed to the original sheet.
    function project(i) {
      const angle = arc * i / count;
      const scale = 1150 / (1150 - radius * (1 - Math.cos(angle)));
      const d = offset + (crease + radius * Math.sin(angle) - offset) * scale;
      return { angle, scale, d };
    }
    let a = project(0);
    for (let i = 0; i < count; i++) {
      const b = project(i + 1);
      const from = crease + step * i;
      const to = from + step;
      const along = (b.d - a.d) / step;
      const across = (a.scale + b.scale) / 2;
      if (Math.abs(along) > .001 && from < tear.span + 7 && to > -7) {
        const turned = a.angle + b.angle > Math.PI;
        ctx.save();
        ctx.transform(nx, ny, -ny, nx, 0, 0);
        ctx.transform(along, 0, 0, across, a.d - along * from, centre * (1 - across));
        ctx.transform(nx, -ny, ny, nx, 0, 0);
        ctx.beginPath();
        if (i === 0) {
          for (const p of edge) ctx.lineTo(p.x + nx * (from + p.offset - 1), p.y + ny * (from + p.offset - 1));
        } else {
          ctx.moveTo(nx * (from - 1) - ny * first, ny * (from - 1) + nx * first);
          ctx.lineTo(nx * (from - 1) - ny * last, ny * (from - 1) + nx * last);
        }
        if (i === count - 1) {
          for (let j = edge.length - 1; j >= 0; j--) {
            const p = edge[j];
            ctx.lineTo(p.x + nx * (to + p.offset + .2), p.y + ny * (to + p.offset + .2));
          }
        } else {
          ctx.lineTo(nx * (to + 1) - ny * last, ny * (to + 1) + nx * last);
          ctx.lineTo(nx * (to + 1) - ny * first, ny * (to + 1) + nx * first);
        }
        ctx.clip();
        ctx.drawImage(turned ? fold.back : fold.front, 0, 0);
        const light = ctx.createLinearGradient(nx * from, ny * from, nx * to, ny * to);
        const tone = angle => turned
          ? `rgba(46,30,17,${.52 * (1 + Math.cos(angle))})`
          : `rgba(255,244,218,${.16 * Math.sin(angle) ** 3})`;
        light.addColorStop(0, tone(a.angle));
        light.addColorStop(1, tone(b.angle));
        ctx.fillStyle = light;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
      a = b;
    }
  }
  return { canvas, draw };
}

// Rasterize the fine threads and their shadow once in a narrow band.
function makeFibers(tear) {
  const { width, cut, outline, corePath, plyPath, fuzzPath } = tear;
  const top = Math.floor(outline.reduce((min, [, y]) => Math.min(min, y), cut)) - 32;
  const height = Math.ceil(cut - top + 44);
  const ratio = window.devicePixelRatio || 1;
  const ctx = layer(Math.ceil(width * ratio), Math.ceil(height * ratio));
  ctx.scale(ratio, ratio);
  ctx.translate(0, -top);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const core = new Path2D(corePath);
  ctx.shadowColor = '#271c15b5';
  ctx.shadowOffsetY = 4 * ratio;
  ctx.shadowBlur = 8 * ratio;
  ctx.fillStyle = '#918073';
  ctx.fill(core);
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#57463d';
  ctx.lineWidth = 1.4;
  ctx.stroke(core);
  const ply = new Path2D(plyPath);
  ctx.fillStyle = '#d3c4b5';
  ctx.fill(ply);
  ctx.strokeStyle = '#f5e8d9';
  ctx.lineWidth = 1;
  ctx.stroke(ply);
  ctx.strokeStyle = '#fff7eadd';
  ctx.lineWidth = .85;
  ctx.stroke(new Path2D(fuzzPath));
  const visible = layer(ctx.canvas.width, ctx.canvas.height);
  visible.scale(ratio, ratio);
  visible.translate(0, -top);
  function reveal(crease, pivot = width) {
    visible.clearRect(0, top, width, height);
    visible.save();
    if (crease !== undefined) {
      visible.beginPath();
      for (const { x, y, offset } of tear.edge) {
        visible.lineTo(x + tear.nx * (crease + offset), y + tear.ny * (crease + offset));
      }
      visible.lineTo(0, tear.height + width);
      visible.lineTo(width + tear.height, tear.height);
      visible.clip();
    }
    visible.drawImage(ctx.canvas, 0, top, width, height);
    if (pivot < width) {
      const fade = visible.createLinearGradient(pivot, 0, pivot + 20, 0);
      fade.addColorStop(0, 'black');
      fade.addColorStop(1, 'transparent');
      visible.globalCompositeOperation = 'destination-in';
      visible.fillStyle = fade;
      visible.fillRect(0, top, width, height);
    }
    visible.restore();
  }
  return { canvas: visible.canvas, top, height, reveal };
}

export function setPaperEdge(poster, tear, detached) {
  const anchor = document.querySelector('#paper-anchor');
  const attached = document.querySelector('#paper-attached');
  const fibers = poster.parentElement.querySelector('.paper-rip-fibers');
  if (detached) {
    anchor.setAttribute('points', `0 0,${tear.width} 0,${tear.svgOutline}`);
    attached.removeAttribute('points');
    const band = tear.fibers ??= makeFibers(tear);
    if (fibers.firstChild !== band.canvas) fibers.replaceChildren(band.canvas);
    fibers.hidden = false;
    band.reveal();
    band.canvas.style.top = band.top + 'px';
    band.canvas.style.height = band.height + 'px';
    poster.style.clipPath = 'url(#poster-coverage)';
  } else {
    poster.style.removeProperty('clip-path');
    fibers.hidden = true;
    fibers.replaceChildren();
  }
  return attached;
}

export function animatePaper(duration, draw) {
  if (!duration) {
    draw(1);
    return Promise.resolve();
  }
  const started = performance.now();
  draw(0);
  return new Promise((resolve, reject) => {
    function frame(now) {
      const time = Math.max(0, Math.min(1, (now - started) / duration));
      try {
        draw(time);
      } catch (error) {
        reject(error);
        return;
      }
      if (time < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });
}

function pacedTear(random) {
  const catches = [.27, .49, .73].map(centre => ({
    at: centre + (random() - .5) * .105,
    force: .63 + random() * .23,
    release: .85 + random() * .72,
  }));
  const path = [0];
  const samples = 100;
  for (let index = 1; index <= samples; index += 1) {
    const time = (index - .5) / samples;
    const pull = catches.reduce((speed, { at, force, release }) => speed
      * (1 - force * Math.exp(-((time - at) ** 2) / .0011)
        + release * Math.exp(-((time - at - .061) ** 2) / .00066)), 1);
    const effort = Math.min(1, .10 + time * 4.8, .47 + (1 - time) * 4);
    path.push(path.at(-1) + pull * effort);
  }
  return time => {
    const position = time * samples;
    const index = Math.min(samples - 1, Math.floor(position));
    return (path[index] + (path[index + 1] - path[index]) * (position - index)) / path.at(-1);
  };
}

// The last layer of backing lifts from the torn seam. Its hinge follows the
// same paper profile as the header, while the free corner swings outwards.
function cornerFold(deck, tear, random) {
  const { width, cut, ripY, borderWidth } = tear;
  const left = Math.round(width * (.41 + random() * .06));
  const right = Math.round(width - borderWidth * .14);
  const span = right - left;
  const rise = Math.min(span * .21, cut * .34);
  const top = ripY(right) - rise * .78;
  const bottom = ripY(left);
  const height = Math.round(bottom - top + rise * .79);
  const tip = .59 + random() * .06;
  const points = [[0, bottom - top], [span, 0], [.94 * span, .19 * height], [.79 * span, .57 * height], [tip * span, height]];
  for (let x = Math.floor(span * tip) - 2; x > 0; x -= 2) {
    const t = x / (span * tip);
    const y = ripY(left + x) - top + t ** 3 * (height + top - ripY(Math.floor(left + span * tip)));
    points.push([x, y + random() * 4]);
  }

  // Keep the shadow in the bitmap so scaling the corner never re-runs a
  // blur or clips a full-size textured layer at every animation frame.
  const pad = 40;
  const sheet = layer(span, height);
  sheet.beginPath();
  for (const [x, y] of points) sheet.lineTo(x, y);
  sheet.clip();
  if (grain.naturalWidth) {
    const tile = layer(610, Math.round(610 * grain.naturalHeight / grain.naturalWidth));
    tile.drawImage(grain, 0, 0, tile.canvas.width, tile.canvas.height);
    sheet.fillStyle = sheet.createPattern(tile.canvas, 'repeat');
    sheet.fillRect(0, 0, span, height);
    sheet.globalCompositeOperation = 'multiply';
  }
  function gradient(deg, stops) {
    const angle = deg * Math.PI / 180;
    const dx = Math.sin(angle), dy = -Math.cos(angle);
    const length = Math.abs(span * dx) + Math.abs(height * dy);
    const startX = (span - length * dx) / 2, startY = (height - length * dy) / 2;
    const paint = sheet.createLinearGradient(startX, startY, span - startX, height - startY);
    for (const [at, color] of stops) paint.addColorStop(at, color);
    sheet.fillStyle = paint;
    sheet.fillRect(0, 0, span, height);
  }
  gradient(163, [[.08, '#332521'], [.31, '#a69383'], [.47, '#f2eade'], [.62, '#cbbcb0'], [.85, '#584639']]);
  sheet.globalCompositeOperation = 'source-over';
  gradient(137, [[.56, 'transparent'], [.63, '#f6f1e655'], [.64, '#3b2b217a'], [.68, 'transparent']]);
  const ctx = layer(span + pad * 2, height + pad * 2);
  ctx.filter = 'contrast(1.48) drop-shadow(4px 12px 8px #170f09ad)';
  ctx.drawImage(sheet.canvas, pad, pad);
  const flap = ctx.canvas;
  flap.className = 'paper-corner';
  flap.setAttribute('aria-hidden', 'true');
  flap.style.cssText = `left:${left - pad}px;top:${top - pad}px;transform-origin:${span + pad}px ${rise * .78 + pad}px`;
  deck.append(flap);
  const anchor = document.querySelector('#paper-anchor');
  const fixed = tear.outline.filter(([x]) => x < left).reverse().map(([x,y]) => `${x} ${y.toFixed(1)}`).join(',');
  const moving = tear.outline.filter(([x]) => x >= left).reverse();
  return {
    flap,
    draw(crease, progress) {
      const start = tear.nx * right + tear.ny * ripY(right);
      const distance = Math.max(0, start - crease);
      const lifted = ease(Math.min(1, distance / (tear.nx * span + rise)));
      const release = ease(Math.max(0, Math.min(1, (progress - .79) / .20)));
      const amount = lifted * (1 - release);
      flap.hidden = amount < .015;
      if (flap.hidden) {
        if (release > 0) {
          anchor.setAttribute('points', `0 0,${width} 0,${tear.svgOutline}`);
        }
        return;
      }
      // Shorten the black face as the underside turns up. Its outer edge
      // and the light fibers must disappear behind the very same fold.
      const pivot = right - span * amount;
      const hinge = moving.map(([x, y]) => {
        if (x < pivot) return `${x} ${y.toFixed(1)}`;
        const folded = ripY(right) - (right - x) * (top - bottom) / span - rise * .78 * amount;
        return `${x} ${Math.min(y, folded + 3).toFixed(1)}`;
      });
      anchor.setAttribute('points', `0 0,${width} 0,${hinge.join(',')},${fixed}`);
      flap.style.transform = `scale(${amount})`;
      return pivot;
    },
  };
}

export async function playPaperPeel(poster, tear, simplified, seed, fold) {
  if (simplified) {
    setPaperEdge(poster, tear, true);
    return;
  }
  const random = paperRandom(seed ^ 0x9f262a);
  const curl = Math.min(tear.mobile ? 145 : 262, tear.span * .33) * (.88 + random() * .19);
  const arcBase = 3.04 + random() * .18;
  const creaseShift = random() * Math.PI * 2;
  const pace = pacedTear(random);
  const surface = curlSurface(poster.parentElement, tear, fold);
  const attached = setPaperEdge(poster, tear, true);
  const corner = cornerFold(poster.parentElement, tear, random);

  const end = curl + 18;
  function draw(progress, time) {
    const crease = tear.span + 10 - (tear.span + 10 - tear.ny * (tear.cut - 23) + end) * progress;
    attached.setAttribute('points', attachedPoints(tear, crease));
    const length = Math.max(0, Math.min(curl, tear.span - crease + 4));
    const tension = .43 * Math.sin(Math.PI * Math.min(1, time / .24));
    const ripples = .12 * Math.sin(progress * Math.PI * 9 + creaseShift);
    const arc = .12 + tension + (arcBase + ripples) * ease(Math.min(1, length / (curl * .73)));
    surface.draw(crease, arc, length);
    tear.fibers.reveal(crease - 2, corner.draw(crease, progress));
  }

  try {
    await animatePaper(tear.mobile ? 420 : 755 + random() * 80, time => draw(pace(time), time));
  } finally {
    setPaperEdge(poster, tear, true);
    surface.canvas.remove();
    corner.flap.remove();
  }
}

function slapSurface(poster, sheet, random) {
  const plane = document.createElement('div');
  plane.className = 'paper-slap-plane';
  const front = copyNavigator(poster);
  front.classList.add('paper-paste-sheet');
  plane.append(front);

  const { width, height } = sheet;
  const frame = [[0, 0], [width, 0], [width, height], [0, height]];
  const firstCorner = Math.floor(random() * 4);
  const corners = [];
  const face = [];
  const pointList = points => `polygon(${points.map(([x, y]) => `${x}px ${y}px`).join(',')})`;
  frame.forEach((corner, index) => {
    if (index !== firstCorner && index !== (firstCorner + 2) % 4) {
      face.push(corner);
      return;
    }
    const flapSize = Math.min(115, width * .19, height * .21) * (.74 + random() * .28);
    function inset(towards) {
      return corner.map((value, axis) => value + Math.sign(towards[axis] - value) * flapSize);
    }
    const before = inset(frame[(index + 3) % 4]);
    const after = inset(frame[(index + 1) % 4]);
    const flap = copyNavigator(poster);
    flap.classList.add('paper-paste-sheet', 'paper-slap-corner');
    flap.style.clipPath = pointList([before, corner, after]);
    flap.style.transformOrigin = `${(before[0] + after[0]) / 2}px ${(before[1] + after[1]) / 2}px`;
    flap.hidden = true;
    plane.append(flap);
    face.push(before, after);
    corners.push({ flap, axis: [after[0] - before[0], after[1] - before[1]], gain: 1 + random() * .28 });
  });
  return { plane, front, corners, clippedFace: pointList(face) };
}

export async function pastePaperPoster(poster, sheet, simplified, seed) {
  if (simplified) return;
  const random = paperRandom(seed ^ 0x167ca9);
  const overlay = document.createElement('div');
  overlay.className = 'paper-peel paper-paste';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.inert = true;
  const shadow = document.createElement('div');
  shadow.className = 'paper-paste-shadow';
  const { plane, front, corners, clippedFace } = slapSurface(poster, sheet, random);
  overlay.append(shadow, plane);
  poster.parentElement.append(overlay);

  const side = random() < .5 ? -1 : 1;
  const vertical = random() < .62 ? -1 : 1;
  const force = .74 + random() * .42;
  const gentle = navigator.hardwareConcurrency < 5;
  const dx = (gentle ? .048 : .073) * side * sheet.width;
  const dy = (gentle ? .043 : .068) * vertical * sheet.height;
  const contact = .51;
  try {
    await animatePaper(sheet.mobile ? 250 : 345 + random() * 42, time => {
      if (time < contact) {
        const distance = 1 - (time / contact) ** 2.45;
        const depth = (gentle ? 48 : 155) * distance;
        const scale = 1 - (gentle ? .16 : .30) * distance;
        plane.style.transform = `translate3d(${dx * distance}px,${dy * distance}px,${depth}px) rotateX(${vertical * 8 * distance}deg) rotateY(${side * 8 * distance}deg) rotateZ(${side * 2.3 * distance}deg) scale(${scale})`;
        shadow.style.transform = `translate(${dx * distance * .84}px,${(dy * .84 + 24) * distance}px)`;
        shadow.style.opacity = String(.2 + (1 - distance) * .45);
        shadow.style.filter = `blur(${6 + 13 * distance}px)`;
        return;
      }

      const settle = (time - contact) / (1 - contact);
      const energy = Math.exp(-5.3 * settle) * (1 - settle) * force;
      const impact = energy * Math.cos(settle * Math.PI * 3.3);
      plane.style.transform = `translateZ(${-6.4 * impact}px) scale(${1 + .014 * impact},${1 - .022 * impact})`;
      shadow.style.transform = `translate(0,${3 + 7 * energy}px)`;
      shadow.style.opacity = String(.28 + .38 * energy);
      shadow.style.filter = `blur(${3.5 + 6 * energy}px)`;
      if (!gentle) {
        front.style.clipPath = clippedFace;
        corners.forEach(({ flap, axis, gain }, index) => {
          const ripple = 23 * energy * Math.cos((settle * 4.7 - index * .24) * Math.PI) * gain;
          flap.hidden = false;
          flap.style.transform = `rotate3d(${axis[0]},${axis[1]},0,${-ripple}deg)`;
        });
      }
    });
  } finally {
    overlay.remove();
  }
}
