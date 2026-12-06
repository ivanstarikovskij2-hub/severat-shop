const categories = { clothing: 'Одежда', shoes: 'Обувь', accessories: 'Аксессуары' };
const stage = document.querySelector('#stage');
const track = document.querySelector('#track');
const grid = document.querySelector('#grid');
const controls = document.querySelector('#controls');
const filters = document.querySelector('.filters');
const position = document.querySelector('#position');
const dialog = document.querySelector('#details');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const turns = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const catalogColumns = 11;
const perspective = 1050;
const photos = [];
const activeTiles = new Map();
const spareTiles = [];
const offset = { x: .5, y: .5 };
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
let view = 'ribbon';
let category = 'all';
let opener;

function card(item) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'card';
  const image = new Image();
  image.loading = 'lazy';
  image.src = 'assets/' + item.photos[0] + '.jpg';
  image.decoding = 'async';
  image.alt = '';
  image.draggable = false;
  const label = document.createElement('span');
  label.className = 'card-label';
  const caption = document.createElement('small');
  caption.textContent = categories[item.category];
  const title = document.createElement('strong');
  title.textContent = item.title;
  label.append(caption, title);
  button.append(image, label);
  button.addEventListener('click', () => {
    if (!suppressClick) showDetails(item, button, 0);
  });
  return button;
}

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

  position.textContent = photos.length + ' кадров';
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
  element.append(image);
  const tile = { element, image, photo: null };
  element.addEventListener('click', () => {
    if (!suppressClick && tile.photo) showDetails(tile.photo.item, element, tile.photo.photoIndex);
  });
  track.append(element);
  return tile;
}

function render() {
  if (!pitchX || stage.hidden || !photos.length) return;
  const catalogRows = Math.ceil(photos.length / catalogColumns);
  // Only the catalog repeats. The screen moves over continuous integer coordinates.
  const limitX = (halfWidth / pitchX + .75) / .72;
  const limitY = (halfHeight / pitchY + .75) / .68;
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
    for (let column = firstColumn; column <= lastColumn; column++) {
      const u = column + offset.x;
      const v = row + offset.y;
      const u2 = u * u;
      const v2 = v * v;
      const x = u * pitchX * (.72 + .28 / (1 + .10 * u2));
      const y = v * pitchY * (.82 + .18 / (1 + .15 * v2)) * (.83 + .17 / (1 + .08 * u2));
      const key = row + ',' + column;
      let tile = activeTiles.get(key);
      if (Math.abs(x) > halfWidth + pitchX * .75 || Math.abs(y) > halfHeight + pitchY * .75) {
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
          const label = photo.item.art ? photo.item.title : photo.item.title + ', фото ' + (photo.photoIndex + 1);
          tile.element.setAttribute('aria-label', label);
        }
      }

      const { element } = tile;
      const depth = .50 * u2 / (u2 + 14) + .29 * v2 / (v2 + 7);
      const scale = 1 + depth;
      const yaw = Math.atan(u * .18) * 58;
      const pitch = -Math.atan(v * .22) * 48;
      element.hidden = false;
      element.style.transform = `translate(-50%, -50%) translate3d(${x * scale}px, ${y * scale}px, ${-depth * perspective}px) rotateY(${yaw}deg) rotateX(${pitch}deg)`;
      element.style.zIndex = String(1000 - Math.round(depth * 1000));
      element.style.setProperty('--brightness', Math.max(.54, 1 - depth * .9).toFixed(3));
      const distance = u2 + v2;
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
  if (stage.hidden) return;
  halfWidth = stage.clientWidth / 2;
  halfHeight = stage.clientHeight / 2;
  pitchX = Math.max(98, halfWidth / 4);
  pitchY = Math.min(halfHeight / 1.68, pitchX * 1.32);
  stage.style.setProperty('--photo-width', (pitchX * .85) + 'px');
  stage.style.setProperty('--photo-height', (pitchY * .84) + 'px');
  stage.style.setProperty('--perspective', perspective + 'px');
  render();
}

function stopMotion() {
  cancelAnimationFrame(animation);
  animation = 0;
  lastFrame = 0;
  momentum = { x: 0, y: 0 };
}

function drawFrame(now) {
  const elapsed = Math.min(50, Math.max(0, now - lastFrame));
  lastFrame = now;
  const decay = Math.exp(-elapsed / glideTime);
  const travel = glideTime * (1 - decay);
  offset.x += momentum.x * travel;
  offset.y += momentum.y * travel;
  momentum.x *= decay;
  momentum.y *= decay;
  render();
  if (Math.hypot(momentum.x, momentum.y) * glideTime > .015) animation = requestAnimationFrame(drawFrame);
  else stopMotion();
}

function queueFrame() {
  if (!animation) {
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

function showCatalog() {
  const isWall = view === 'ribbon';
  stage.hidden = controls.hidden = position.hidden = !isWall;
  grid.hidden = filters.hidden = isWall;
  stopMotion();
  if (isWall) resizeWall();
  else {
    const items = window.severatCatalog.filter(item => category === 'all' || item.category === category);
    grid.replaceChildren(...items.map(item => card(item)));
  }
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

for (const attribute of ['category', 'view']) {
  const buttons = document.querySelectorAll(`[data-${attribute}]`);
  buttons.forEach(button => button.addEventListener('click', () => {
    if (button.getAttribute('aria-pressed') === 'true') return;
    if (attribute === 'category') category = button.dataset.category;
    else view = button.dataset.view;
    buttons.forEach(candidate => candidate.setAttribute('aria-pressed', String(candidate === button)));
    showCatalog();
  }));
}

stage.addEventListener('keydown', event => {
  if (!Object.hasOwn(turns, event.key)) return;
  const [x, y] = turns[event.key];
  event.preventDefault();
  if (event.target !== stage) stage.focus({ preventScroll: true });
  if (reducedMotion.matches) {
    offset.x += x * .75;
    offset.y += y * .75;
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
  const dx = horizontal ? -event.deltaX * unit / pitchX : 0;
  const dy = horizontal ? 0 : -event.deltaY * unit / pitchY;
  offset.x += dx;
  offset.y += dy;
  if (reducedMotion.matches) queueFrame();
  else addMomentum(dx / 105, dy / 105, maxGlide);
}, { passive: false });

stage.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0 || !pitchX) return;
  stopMotion();
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, vx: 0, vy: 0, moved: false };
});
stage.addEventListener('pointermove', event => {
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
  const weight = firstMove ? 1 : 1 - Math.exp(-elapsed / 30);
  drag.vx += (dx / elapsed - drag.vx) * weight;
  drag.vy += (dy / elapsed - drag.vy) * weight;
  drag.x = event.clientX;
  drag.y = event.clientY;
  drag.time = event.timeStamp;
  offset.x += dx / pitchX;
  offset.y += dy / pitchY;
  queueFrame();
});

function endDrag(event) {
  if (drag?.id !== event.pointerId) return;
  if (drag.moved) {
    const pause = Math.max(0, event.timeStamp - drag.time);
    if (!reducedMotion.matches && event.type === 'pointerup' && pause < 210) {
      const vx = drag.vx / pitchX;
      const vy = drag.vy / pitchY;
      const speed = Math.hypot(vx, vy);
      if (speed > .00012) {
        const weight = .90 * Math.exp(-pause / 150);
        addMomentum(vx * weight, vy * weight, maxGlide);
      }
    }
    stage.classList.remove('dragging');
    setTimeout(() => { suppressClick = false; }, 0);
  }
  drag = null;
}

window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
new ResizeObserver(resizeWall).observe(stage);
buildWall();
showCatalog();
