const categories = { clothing: 'Одежда', shoes: 'Обувь', accessories: 'Аксессуары' };
const stage = document.querySelector('#stage');
const track = document.querySelector('#track');
const wallCursor = document.querySelector('#wall-cursor');
const cameraControls = document.querySelector('#camera-controls');
const dialog = document.querySelector('#details');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const turns = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const inset = .08;
const photoWidth = 1 - 2 * inset;
const photoHeight = photoWidth * 1.33;
const captionGap = .04;
const captionHeight = photoWidth * 70 / 1024;
const rowHeight = inset + photoHeight + captionGap + captionHeight + inset * .85;
const rowStride = 6;
const lensStrength = .16;
const home = { x: .5, y: .2, zoom: 1 };
const photos = [];
const activeTiles = new Map();
const spareTiles = [];
const offset = { ...home };
const target = { ...offset };
let halfWidth = 0;
let halfHeight = 0;
let baseScale = 1.85;
let restingZoom = 1;
let layoutUnit = 0;
let animation = 0;
let lastFrame = 0;
let momentum = { x: 0, y: 0 };
let focusedTile;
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
    photos.splice(index * 11 + 8, 0, { item, photoIndex: 0 });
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

function project(x, y, scale) {
  const u = (x - offset.x) / scale;
  const v = (y - offset.y) / scale;
  const curvature = lensStrength * (u * u + v * v);
  // Invert the radial sampling equation p * (1 + k * |p|²).
  let factor = 1 / Math.cbrt(1 + curvature);
  for (let iteration = 0; iteration < 4; iteration++) {
    const term = curvature * factor * factor;
    factor -= (factor * (1 + term) - 1) / (1 + 3 * term);
  }
  return { x: u * factor * halfHeight, y: v * factor * halfHeight };
}

function panelTransform(topLeft, topRight, bottomRight, bottomLeft, element) {
  // A homography maps the four photo corners onto the same radial projection.
  const rightX = topRight.x - topLeft.x;
  const rightY = topRight.y - topLeft.y;
  const downX = bottomLeft.x - topLeft.x;
  const downY = bottomLeft.y - topLeft.y;
  const edgeX = topRight.x - bottomRight.x;
  const edgeY = topRight.y - bottomRight.y;
  const baseX = bottomLeft.x - bottomRight.x;
  const baseY = bottomLeft.y - bottomRight.y;
  const remainderX = -edgeX - downX;
  const remainderY = -edgeY - downY;
  const determinant = edgeX * baseY - baseX * edgeY;
  const g = (remainderX * baseY - baseX * remainderY) / determinant;
  const h = (edgeX * remainderY - remainderX * edgeY) / determinant;
  const width = photoWidth * layoutUnit;
  const height = photoHeight * layoutUnit;
  const matrix = [
    rightX * (1 + g) / width, rightY * (1 + g) / width, 0, g / width,
    downX * (1 + h) / height, downY * (1 + h) / height, 0, h / height,
    0, 0, 1, 0,
    0, 0, 0, 1
  ];
  // Keep the numeric projection for the backdrop instead of parsing CSS
  // again for every tile in every frame.
  const tx = halfWidth + topLeft.x;
  const ty = halfHeight + topLeft.y;
  element.galleryProjection = { tx, ty, matrix };
  return `translate(${tx}px, ${ty}px) matrix3d(${matrix.join(',')})`;
}

function render() {
  if (!layoutUnit || !photos.length) return;
  const scale = baseScale * offset.zoom;
  const aspect = halfWidth / halfHeight;
  const cornerScale = scale * (1 + lensStrength * (aspect * aspect + 1));
  const firstColumn = Math.floor(offset.x - cornerScale * aspect);
  const lastColumn = Math.floor(offset.x + cornerScale * aspect);
  const firstRow = Math.floor((offset.y - cornerScale) / rowHeight);
  const lastRow = Math.floor((offset.y + cornerScale) / rowHeight);
  const cardExtent = Math.hypot(photoWidth / 2, photoHeight / 2 + captionGap + captionHeight) * halfHeight / scale;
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
    const y = row * rowHeight + inset;
    for (let column = firstColumn; column <= lastColumn; column++) {
      const x = column + inset;
      const key = row + ',' + column;
      let tile = activeTiles.get(key);
      const center = project(x + photoWidth / 2, y + photoHeight / 2, scale);
      // The inverse lens contracts distances, so this bounds the entire card and its caption.
      if (Math.abs(center.x) > halfWidth + cardExtent || Math.abs(center.y) > halfHeight + cardExtent) {
        if (tile && !tile.element.hidden) tile.element.hidden = true;
        continue;
      }

      if (!tile) {
        tile = spareTiles.pop() ?? createTile();
        tile.row = row;
        tile.column = column;
        activeTiles.set(key, tile);
        const photo = photos[mod(column + row * rowStride, photos.length)];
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
      element.style.transform = panelTransform(
        project(x, y, scale),
        project(x + photoWidth, y, scale),
        project(x + photoWidth, y + photoHeight, scale),
        project(x, y + photoHeight, scale),
        element
      );
      const distance = center.x * center.x + center.y * center.y;
      const opacity = Math.max(.32, 1 - .32 ** 2 * distance / (halfHeight * halfHeight)).toFixed(2);
      if (opacity !== tile.opacity) {
        element.style.opacity = opacity;
        tile.opacity = opacity;
      }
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
  track.dispatchEvent(new Event('galleryframe'));
}

function resizeWall() {
  const { clientWidth, clientHeight } = stage;
  halfWidth = clientWidth / 2;
  halfHeight = clientHeight / 2;
  if (!clientWidth || !clientHeight || !photos.length) return;
  baseScale = window.innerWidth < 768 ? 2.3 : 1.85;
  layoutUnit = halfHeight / baseScale;
  stage.style.setProperty('--photo-width', photoWidth * layoutUnit + 'px');
  stage.style.setProperty('--photo-height', photoHeight * layoutUnit + 'px');
  stage.style.setProperty('--caption-gap', captionGap * layoutUnit + 'px');
  stage.style.setProperty('--caption-height', captionHeight * layoutUnit + 'px');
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
  const frames = Math.min(32, Math.max(0, now - lastFrame)) / 16;
  lastFrame = now;
  const decay = .94 ** frames;
  const travel = (1 - decay) * (16 / .06);
  target.x += momentum.x * travel;
  target.y += momentum.y * travel;
  momentum.x *= decay;
  momentum.y *= decay;
  const follow = reducedMotion.matches ? 1 : 1 - .85 ** frames;
  const zoomFollow = reducedMotion.matches ? 1 : 1 - .88 ** frames;
  offset.x += (target.x - offset.x) * follow;
  offset.y += (target.y - offset.y) * follow;
  offset.zoom += (target.zoom - offset.zoom) * zoomFollow;

  const remaining = Math.hypot(target.x - offset.x, target.y - offset.y, target.zoom - offset.zoom)
    + Math.hypot(momentum.x, momentum.y) * (16 / .06);
  if (remaining > .001) {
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

function worldUnitsPerPixel() {
  return baseScale * offset.zoom / halfHeight;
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
  if (!button || !layoutUnit) return;
  const step = Number(button.dataset.zoom);
  if (step) {
    const multiplier = step > 0 ? .85 : 1.18;
    restingZoom = Math.max(1.2, Math.min(3.8, restingZoom * baseScale * multiplier)) / baseScale;
  } else {
    momentum.x = 0;
    momentum.y = 0;
    // Choose equivalent cells near the current position when the grid has wrapped.
    const repeatsY = photos.length * rowHeight;
    target.x = home.x + Math.round((offset.x - home.x) / photos.length) * photos.length;
    target.y = home.y + Math.round((offset.y - home.y) / repeatsY) * repeatsY;
    restingZoom = home.zoom;
  }
  target.zoom = restingZoom;
  queueFrame();
});

stage.addEventListener('keydown', event => {
  if (!Object.hasOwn(turns, event.key)) return;
  const [x, y] = turns[event.key];
  event.preventDefault();
  if (event.target !== stage) stage.focus({ preventScroll: true });
  target.x -= x * .75;
  target.y -= y * .75 * rowHeight;
  queueFrame();
});

stage.addEventListener('wheel', event => {
  if (drag || !layoutUnit || event.ctrlKey || cameraControls.contains(event.target)) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1;
  const distance = .7 * unit * worldUnitsPerPixel();
  target.x += (event.shiftKey ? event.deltaY : event.deltaX) * distance;
  target.y += (event.shiftKey ? 0 : event.deltaY) * distance;
  momentum.x = 0;
  momentum.y = 0;
  queueFrame();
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
  if (!event.isPrimary || event.button !== 0 || !layoutUnit || cameraControls.contains(event.target)) return;
  stopMotion();
  suppressClick = false;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, vx: 0, vy: 0, moved: false };
});
window.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 6) return;
  if (!drag.moved) {
    drag.moved = true;
    suppressClick = true;
    stage.setPointerCapture(event.pointerId);
    stage.classList.add('dragging');
    if (!reducedMotion.matches) target.zoom = restingZoom * 1.08;
  }
  const elapsed = Math.max(event.timeStamp - drag.time, 1);
  const distance = worldUnitsPerPixel();
  const moveX = -dx * distance;
  const moveY = -dy * distance;
  drag.vx = moveX / elapsed;
  drag.vy = moveY / elapsed;
  drag.x = event.clientX;
  drag.y = event.clientY;
  drag.time = event.timeStamp;
  target.x += moveX;
  target.y += moveY;
  queueFrame();
});

function endDrag(event) {
  if (drag?.id !== event.pointerId) return;
  if (drag.moved) {
    const pause = Math.max(0, event.timeStamp - drag.time);
    if (!reducedMotion.matches && event.type === 'pointerup' && pause <= 65) {
      momentum.x = drag.vx;
      momentum.y = drag.vy;
    }
    target.zoom = restingZoom;
    stage.classList.remove('dragging');
    queueFrame();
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
  offset.zoom = target.zoom = restingZoom;
  render();
});
new ResizeObserver(resizeWall).observe(stage);
buildWall();
resizeWall();
