const categories = { clothing: 'Одежда', shoes: 'Обувь', accessories: 'Аксессуары' };
const stage = document.querySelector('#stage');
const track = document.querySelector('#track');
const wallCursor = document.querySelector('#wall-cursor');
const cameraControls = document.querySelector('#camera-controls');
const dialog = document.querySelector('#details');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const turns = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const catalogColumns = 11;
const depthRatio = 1.38;
const taper = .032;
const bow = .21;
let columnAngle = 0;
let baseRadius = 0;
let depthRadius = 0;
let focalLength = 0;
const photos = [];
const activeTiles = new Map();
const spareTiles = [];
const offset = { x: 0, y: 0, zoom: 1 };
const target = { ...offset };
let pitchX = 0;
let pitchY = 0;
let halfWidth = 0;
let halfHeight = 0;
let animation = 0;
let lastFrame = 0;
let momentum = { x: 0, y: 0 };
let focusedTile;
const glideTime = 225;
const maxGlide = 2.8;
let drag = null;
let suppressClick = false;
let opener;

function mod(value, divisor) {
  return ((value % divisor) + divisor) % divisor;
}

function buildWall() {
  const items = window.severatCatalog;
  const mostPhotos = Math.max(0, ...items.map(item => item.photos.length));
  for (let photoIndex = 0; photoIndex < mostPhotos; photoIndex++) {
    for (const item of items) {
      if (item.photos[photoIndex]) photos.push({ item, photoIndex });
    }
  }
  window.severatArtwork.forEach((item, index) => {
    photos.splice(index * catalogColumns + 8, 0, { item, photoIndex: 0 });
  });
}

function createTile() {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'card';
  element.tabIndex = -1;
  const image = new Image();
  image.alt = '';
  image.decoding = 'async';
  image.draggable = false;
  const picture = document.createElement('span');
  picture.className = 'card-photo';
  picture.append(image);
  const caption = document.createElement('span');
  caption.className = 'card-caption';
  caption.setAttribute('aria-hidden', 'true');
  element.append(picture, caption);
  const tile = { element, image, caption, photo: null };
  element.addEventListener('click', event => {
    if ((!suppressClick || event.detail === 0) && tile.photo) showDetails(tile.photo.item, element, tile.photo.photoIndex);
  });
  track.append(element);
  return tile;
}

function render() {
  if (!pitchX || !photos.length) return;
  const catalogRows = Math.ceil(photos.length / catalogColumns);
  const cameraDistance = focalLength / offset.zoom;
  const cameraShift = focalLength - cameraDistance;
  const limitX = Math.PI / (2 * columnAngle);
  const visibleHeight = halfHeight + pitchY * .75;
  const limitY = visibleHeight * (cameraDistance + depthRadius) / (focalLength * pitchY);
  const firstColumn = Math.ceil(-offset.x - limitX);
  const lastColumn = Math.floor(-offset.x + limitX);
  const firstRow = Math.ceil(-offset.y - limitY);
  const lastRow = Math.floor(-offset.y + limitY);
  for (const [key, tile] of activeTiles) {
    if (tile.column >= firstColumn && tile.column <= lastColumn && tile.row >= firstRow && tile.row <= lastRow) continue;
    tile.element.hidden = true;
    tile.element.tabIndex = -1;
    if (focusedTile === tile.element) focusedTile = undefined;
    activeTiles.delete(key);
    spareTiles.push(tile);
  }

  let nearest;
  let nearestDistance = Infinity;
  for (let row = firstRow; row <= lastRow; row++) {
    const v = row + offset.y;
    const y = v * pitchY;
    // Ease the profile toward its ends so the continuous rows keep a positive radius.
    const height = y / halfHeight;
    const falloff = 1 / Math.hypot(1, height);
    const t = height * falloff;
    const rowRadius = baseRadius * (1 + t * (taper - bow * t));
    const slope = baseRadius * (taper - 2 * bow * t) * falloff ** 3 / halfHeight;
    const horizon = depthRatio * (rowRadius - slope * y) / (cameraDistance + depthRadius);
    for (let column = firstColumn; column <= lastColumn; column++) {
      const u = column + offset.x;
      const angle = u * columnAngle;
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      const x = rowRadius * sine;
      const z = depthRatio * rowRadius * cosine - depthRadius;
      const projectedScale = focalLength / (cameraDistance - z);
      const key = row + ',' + column;
      let tile = activeTiles.get(key);
      if (cosine <= horizon
        || Math.abs(x) > halfWidth / projectedScale + pitchX * .75
        || Math.abs(y) > halfHeight / projectedScale + pitchY * .75) {
        if (tile) tile.element.hidden = true;
        continue;
      }

      if (!tile) {
        tile = spareTiles.pop() ?? createTile();
        tile.row = row;
        tile.column = column;
        activeTiles.set(key, tile);
        const catalogRow = mod(row + 1, catalogRows);
        const catalogColumn = mod(column + 1 + catalogRow * 3, catalogColumns);
        const photo = photos[(catalogRow * catalogColumns + catalogColumn) % photos.length];
        if (tile.photo !== photo) {
          tile.photo = photo;
          tile.image.src = 'assets/' + photo.item.photos[photo.photoIndex] + '.jpg';
          tile.caption.textContent = photo.item.title;
          const label = photo.item.art ? photo.item.title : photo.item.title + ', фото ' + (photo.photoIndex + 1);
          tile.element.setAttribute('aria-label', label);
        }
      }

      const { element } = tile;
      if (element.hidden) element.hidden = false;
      // Align the panel with the normal of the oval section and its vertical profile.
      const normalX = depthRatio * sine;
      const yaw = Math.atan2(normalX, cosine);
      const tilt = Math.atan2(depthRatio * slope, Math.hypot(normalX, cosine));
      element.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${y}px, ${z + cameraShift}px) rotateY(${yaw}rad) rotateX(${tilt}rad)`;
      const layer = 100 + Math.round(z / depthRadius * 100);
      if (layer !== tile.layer) {
        element.style.zIndex = String(layer);
        tile.layer = layer;
      }
      const opacity = Math.max(.54, 1 - (1 - cosine) * .9).toFixed(2);
      if (opacity !== tile.opacity) {
        element.style.setProperty('--tile-opacity', opacity);
        tile.opacity = opacity;
      }
      const distance = u * u + v * v;
      if (distance < nearestDistance) {
        nearest = element;
        nearestDistance = distance;
      }
    }
  }
  if (nearest !== focusedTile) {
    if (focusedTile) focusedTile.tabIndex = -1;
    if (nearest) nearest.tabIndex = 0;
    focusedTile = nearest;
  }
}

function resizeWall() {
  const { clientWidth, clientHeight } = stage;
  halfWidth = clientWidth / 2;
  halfHeight = clientHeight / 2;
  if (!clientWidth || !clientHeight || !photos.length) return;
  const captionHeight = 14;
  const photoWidthRatio = .81;
  const portraitRatio = 1.32;
  const rowPitchRatio = photoWidthRatio * portraitRatio + .22;
  const targetPhotos = Math.ceil(photos.length * .64);
  // Narrow windows clip a larger share of the outer columns.
  const portraitDensity = Math.max(1, Math.min(1.35, .52 * clientHeight / clientWidth));
  const areaPerPhoto = clientWidth * clientHeight / (targetPhotos * portraitDensity);
  // Solve pitchX * (pitchX * rowPitchRatio + captionHeight) = areaPerPhoto.
  pitchX = (Math.sqrt(captionHeight ** 2 + 4 * rowPitchRatio * areaPerPhoto) - captionHeight) / (2 * rowPitchRatio);
  pitchY = pitchX * rowPitchRatio + captionHeight;
  baseRadius = halfWidth * 1.69 + pitchX * .4;
  depthRadius = baseRadius * depthRatio;
  columnAngle = pitchX / baseRadius;
  focalLength = depthRadius * 1.33;
  const photoWidth = pitchX * photoWidthRatio;
  const photoHeight = photoWidth * portraitRatio;
  stage.style.setProperty('--photo-width', photoWidth + 'px');
  stage.style.setProperty('--photo-height', photoHeight + 'px');
  stage.style.setProperty('--caption-height', captionHeight + 'px');
  stage.style.setProperty('--perspective', focalLength + 'px');
  render();
}

function stopMotion() {
  cancelAnimationFrame(animation);
  animation = 0;
  lastFrame = 0;
  momentum = { x: 0, y: 0 };
  target.x = offset.x;
  target.y = offset.y;
  target.zoom = offset.zoom;
  stage.classList.remove('moving');
}

function drawFrame(now) {
  const elapsed = Math.min(50, Math.max(0, now - lastFrame));
  lastFrame = now;
  const decay = Math.exp(-elapsed / glideTime);
  const travel = glideTime * (1 - decay);
  target.x += momentum.x * travel;
  target.y += momentum.y * travel;
  momentum.x *= decay;
  momentum.y *= decay;
  const smoothing = drag?.moved ? 27 : 46;
  const follow = reducedMotion.matches ? 1 : 1 - Math.exp(-elapsed / smoothing);
  offset.x += (target.x - offset.x) * follow;
  offset.y += (target.y - offset.y) * follow;
  offset.zoom += (target.zoom - offset.zoom) * follow;

  const remaining = Math.hypot(target.x - offset.x, target.y - offset.y, (target.zoom - offset.zoom) * 4)
    + Math.hypot(momentum.x, momentum.y) * glideTime;
  if (remaining > .005) {
    render();
    animation = requestAnimationFrame(drawFrame);
  } else {
    offset.x = target.x;
    offset.y = target.y;
    offset.zoom = target.zoom;
    render();
    stopMotion();
  }
}

function queueFrame() {
  if (!animation) {
    stage.classList.add('moving');
    lastFrame = performance.now();
    animation = requestAnimationFrame(drawFrame);
  }
}

function addMomentum(x, y, limit) {
  momentum.x += x;
  momentum.y += y;
  const speed = Math.hypot(momentum.x, momentum.y);
  const cap = limit / glideTime;
  if (speed > cap) {
    momentum.x *= cap / speed;
    momentum.y *= cap / speed;
  }
  queueFrame();
}

function showDetails(item, button, photoIndex) {
  stopMotion();
  opener = button;
  document.querySelector('#detail-title').textContent = item.title;
  document.querySelector('#detail-category').textContent = item.art ? 'Арт из @modegenerat' : categories[item.category];
  document.querySelector('#detail-availability').hidden = Boolean(item.art);
  const source = `https://t.me/modegenerat/${item.post}`;
  document.querySelector('#detail-source').href = source;
  const message = `Привет! Интересует «${item.title}» из витрины SEVERAT SHOP: ${source}. Подскажи, пожалуйста, цену и наличие.`;
  const contact = document.querySelector('#detail-contact');
  contact.hidden = Boolean(item.art);
  contact.href = 'https://t.me/modegenerate?text=' + encodeURIComponent(message);
  const image = document.querySelector('#detail-image');
  const photos = document.querySelector('#detail-photos');
  const selectors = item.photos.map((_, index) => {
    const selector = document.createElement('button');
    selector.type = 'button';
    selector.textContent = index + 1;
    selector.setAttribute('aria-label', `Фото ${index + 1}`);
    selector.addEventListener('click', () => showPhoto(index));
    return selector;
  });
  function showPhoto(index) {
    image.src = 'assets/' + item.photos[index] + '.jpg';
    image.alt = item.title;
    selectors.forEach((selector, i) => selector.setAttribute('aria-pressed', String(i === index)));
  }
  photos.replaceChildren(...(selectors.length > 1 ? selectors : []));
  showPhoto(photoIndex);
  dialog.showModal();
  document.querySelector('#close').focus();
}

document.querySelector('#close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
dialog.addEventListener('close', () => opener?.focus({ preventScroll: true }));

cameraControls.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || !pitchX) return;
  const step = Number(button.dataset.zoom);
  if (step) {
    target.zoom = Math.max(.76, Math.min(1.55, target.zoom * 1.18 ** step));
  } else {
    const rows = Math.ceil(photos.length / catalogColumns);
    momentum.x = 0;
    momentum.y = 0;
    // Return to the closest repeat of the starting view.
    target.x = Math.round(offset.x / catalogColumns) * catalogColumns;
    target.y = Math.round(offset.y / rows) * rows;
    target.zoom = 1;
  }
  queueFrame();
});

stage.addEventListener('keydown', event => {
  if (!Object.hasOwn(turns, event.key)) return;
  const [x, y] = turns[event.key];
  event.preventDefault();
  if (event.target !== stage) stage.focus({ preventScroll: true });
  if (reducedMotion.matches) {
    target.x += x * .75;
    target.y += y * .75;
    queueFrame();
  } else {
    addMomentum(x * .75 / glideTime, y * .75 / glideTime, maxGlide);
  }
});

stage.addEventListener('wheel', event => {
  if (drag || !pitchX || event.ctrlKey) return;
  const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
  const vertical = event.shiftKey || stage.contains(document.activeElement);
  if (!horizontal && !vertical) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
  const dx = horizontal ? -event.deltaX * unit / (pitchX * offset.zoom) : 0;
  const dy = horizontal ? 0 : -event.deltaY * unit / (pitchY * offset.zoom);
  target.x += dx;
  target.y += dy;
  if (reducedMotion.matches) queueFrame();
  else addMomentum(dx / 105, dy / 105, maxGlide);
}, { passive: false });

function hideWallCursor() {
  stage.classList.remove('cursor-ready');
}

function followWallCursor(event) {
  if (event.pointerType !== 'mouse' || cameraControls.contains(event.target)) {
    hideWallCursor();
    return;
  }
  const bounds = stage.getBoundingClientRect();
  const x = event.clientX - bounds.left - stage.clientLeft;
  const y = event.clientY - bounds.top - stage.clientTop;
  if (x < 0 || y < 0 || x >= halfWidth * 2 || y >= halfHeight * 2) {
    hideWallCursor();
    return;
  }
  wallCursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  stage.classList.add('cursor-ready');
}

stage.addEventListener('pointerenter', followWallCursor);
stage.addEventListener('pointerleave', hideWallCursor);
stage.addEventListener('pointermove', followWallCursor);
stage.addEventListener('dragstart', event => event.preventDefault());
stage.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || !pitchX || cameraControls.contains(event.target)) return;
  stopMotion();
  suppressClick = false;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, vx: 0, vy: 0, moved: false };
});
window.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 6) return;
  const firstMove = !drag.moved;
  if (firstMove) {
    drag.moved = true;
    suppressClick = true;
    stage.setPointerCapture(event.pointerId);
    stage.classList.add('dragging');
  }
  const elapsed = Math.max(event.timeStamp - drag.time, 8);
  const weight = firstMove ? 1 : 1 - Math.exp(-elapsed / 52);
  drag.vx += (dx / elapsed - drag.vx) * weight;
  drag.vy += (dy / elapsed - drag.vy) * weight;
  drag.x = event.clientX;
  drag.y = event.clientY;
  drag.time = event.timeStamp;
  target.x += dx / (pitchX * offset.zoom);
  target.y += dy / (pitchY * offset.zoom);
  queueFrame();
});

function endDrag(event) {
  if (drag?.id !== event.pointerId) return;
  if (drag.moved) {
    const pause = Math.max(0, event.timeStamp - drag.time);
    if (!reducedMotion.matches && event.type === 'pointerup' && pause < 210) {
      const vx = drag.vx / (pitchX * offset.zoom);
      const vy = drag.vy / (pitchY * offset.zoom);
      const speed = Math.hypot(vx, vy);
      if (speed > .00012) {
        const weight = .72 * Math.exp(-pause / 150);
        addMomentum(vx * weight, vy * weight, maxGlide);
      }
    }
    stage.classList.remove('dragging');
  }
  drag = null;
}

window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
stage.addEventListener('lostpointercapture', event => {
  if (event.target === stage) endDrag(event);
});
window.addEventListener('blur', () => {
  hideWallCursor();
  stage.classList.remove('dragging');
  drag = null;
  stopMotion();
});
new ResizeObserver(resizeWall).observe(stage);
buildWall();
resizeWall();
