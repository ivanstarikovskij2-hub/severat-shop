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
const trackColumns = 14;
const trackRows = 8;
const perspective = 1050;
const photos = [];
const tiles = [];
const offset = { x: .5, y: .5 };
let pitchX = 0;
let pitchY = 0;
let halfWidth = 0;
let halfHeight = 0;
let animation = 0;
let lastFrame = 0;
let momentum = { x: 0, y: 0 };
let focusedTile;
const glideTime = 52;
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

  for (let row = 0; row < trackRows; row++) {
    for (let column = 0; column < trackColumns; column++) {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = 'card';
      element.hidden = true;
      element.tabIndex = -1;
      const image = new Image();
      image.alt = '';
      image.decoding = 'async';
      image.draggable = false;
      element.append(image);
      const tile = { column, row, element, image, photo: null };
      element.addEventListener('click', () => {
        if (!suppressClick && tile.photo) showDetails(tile.photo.item, element, tile.photo.photoIndex);
      });
      tiles.push(tile);
    }
  }
  track.append(...tiles.map(tile => tile.element));
  position.textContent = photos.length + ' кадров';
}

function render() {
  if (!pitchX || stage.hidden || !photos.length) return;
  const catalogRows = Math.ceil(photos.length / catalogColumns);
  let nearest;
  let nearestDistance = Infinity;
  for (const tile of tiles) {
    const { element } = tile;
    // The tile pool wraps beyond the viewport in both directions.
    const u = mod(tile.column + offset.x + trackColumns / 2, trackColumns) - trackColumns / 2;
    const v = mod(tile.row + offset.y + trackRows / 2, trackRows) - trackRows / 2;
    const x = Math.sin(u * .145) * pitchX / .145;
    const y = v * pitchY * (1 - u * u * .005);
    const depth = u * u * .008 + v * v * .018;
    const scale = 1 / (1 + depth);
    const hidden = Math.abs(x * scale) > halfWidth + pitchX * .55
      || Math.abs(y * scale) > halfHeight + pitchY * .55;
    if (element.hidden !== hidden) element.hidden = hidden;
    if (hidden) continue;

    const row = mod(Math.round(v - offset.y) + 1, catalogRows);
    const column = mod(Math.round(u - offset.x) + 1 + row * 3, catalogColumns);
    const photo = photos[(row * catalogColumns + column) % photos.length];
    if (tile.photo !== photo) {
      tile.photo = photo;
      tile.image.src = 'assets/' + photo.item.photos[photo.photoIndex] + '.jpg';
      const label = photo.item.art ? photo.item.title : photo.item.title + ', фото ' + (photo.photoIndex + 1);
      element.setAttribute('aria-label', label);
    }

    element.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${y}px, ${-depth * perspective}px) rotateY(${u * 8.5}deg) rotateX(${-v * 8}deg)`;
    element.style.zIndex = String(1000 - Math.round(depth * 1000));
    element.style.setProperty('--brightness', Math.max(.54, 1 - depth * 1.15).toFixed(3));
    const distance = u * u + v * v;
    if (distance < nearestDistance) {
      nearest = element;
      nearestDistance = distance;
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
  const elapsed = Math.min(now - lastFrame, 32);
  lastFrame = now;
  const decay = Math.exp(-elapsed / glideTime);
  const travel = glideTime * (1 - decay);
  offset.x += momentum.x * travel;
  offset.y += momentum.y * travel;
  momentum.x *= decay;
  momentum.y *= decay;
  render();
  if (Math.hypot(momentum.x, momentum.y) > .00014) animation = requestAnimationFrame(drawFrame);
  else stopMotion();
}

function queueFrame() {
  if (!animation) {
    lastFrame = performance.now();
    animation = requestAnimationFrame(drawFrame);
  }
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
  } else {
    momentum.x = x * .75 / glideTime;
    momentum.y = y * .75 / glideTime;
  }
  queueFrame();
});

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
    if (!reducedMotion.matches && event.type === 'pointerup' && pause < 85) {
      const vx = drag.vx / pitchX;
      const vy = drag.vy / pitchY;
      const speed = Math.hypot(vx, vy);
      if (speed > 0) {
        const weight = Math.min(.38 * Math.exp(-pause / 45), .32 / (glideTime * speed));
        momentum = { x: vx * weight, y: vy * weight };
        queueFrame();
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
