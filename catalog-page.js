import { animatePaper, paperGeometry, prepareFold, pastePaperPoster, playPaperPeel, setPaperEdge } from './catalog-peel.js?v=paper-motion';
import { paintCatalogTitle, prepareInk } from './catalog-spray.js?v=paper-motion';

const items = window.severatCatalog;
const config = window.seweratCatalogConfig;
const pantsIds = new Set(['1847-0', '1847-1']);
const sections = {
  headwear: { name: 'Головные уборы', contains: item => item.category === 'headwear' },
  tops: { name: 'Верхняя одежда', contains: item => item.category === 'clothing' && !pantsIds.has(item.photos[0]) },
  accessories: { name: 'Аксессуары', contains: item => item.category === 'accessories' },
  pants: { name: 'Штаны', contains: item => item.category === 'pants' || pantsIds.has(item.photos[0]) },
  shoes: { name: 'Обувь', contains: item => item.category === 'shoes' },
  all: { name: 'Все товары', contains: () => true },
};
const categorySizes = {
  clothing: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  shoes: Array.from({ length: 14 }, (_, index) => String(35 + index) + ' EU'),
  accessories: ['Универсальный'],
};
const grid = document.querySelector('#products');
const categories = document.querySelector('#categories');
const outfitZones = [...document.querySelectorAll('.outfit-zone')];
const poster = document.querySelector('#outfit');
const deck = poster.parentElement;
const productShield = document.querySelector('.catalog-product-shield');
const spray = poster.querySelector('.catalog-spray');
const results = document.querySelector('.catalog-results');
const resultsBody = document.querySelector('.catalog-results-body');
const resultsTitle = document.querySelector('#results-title');
const returnToOutfit = document.querySelector('#return-to-outfit');
const empty = document.querySelector('#products-empty');
const dialog = document.querySelector('#order');
const form = document.querySelector('#order-form');
const fieldset = document.querySelector('#order-fields');
const title = document.querySelector('#order-title');
const image = document.querySelector('#order-image');
const close = document.querySelector('#order-close');
const size = document.querySelector('#order-size');
const customSize = document.querySelector('#custom-size');
const challenge = document.querySelector('#order-challenge');
const send = document.querySelector('#order-submit');
const error = document.querySelector('#order-error');
const status = document.querySelector('#order-status');
let selected;
let token = '';
let widget;
let challengeScript;
let submitting = false;
let lastAttempt;
let movingPaper = false;
let categoryTrigger;
let navigatorScroll;
let paperSeed;
let sheet;
let nextInk;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const imagePath = item => 'assets/' + item.photos[0] + '.jpg';

function highlightCategory(category) {
  for (const button of [...categories.children, ...outfitZones]) {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  }
}

function prepareCategory(category) {
  const section = sections[category];
  const products = items.filter(section.contains).map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'catalog-product';
    button.tabIndex = -1;
    const frame = document.createElement('figure');
    const photo = document.createElement('img');
    photo.src = imagePath(item);
    photo.alt = '';
    photo.loading = 'lazy';
    photo.decoding = 'async';
    frame.append(photo);
    const label = document.createElement('span');
    label.textContent = item.title;
    button.append(frame, label);
    button.addEventListener('click', () => openOrder(item));
    return button;
  });
  resultsTitle.textContent = section.name;
  grid.replaceChildren(...products);
  empty.hidden = products.length > 0;
}

// The black layer is independent of the selected product category. Keep
// just one fresh sheet in reserve, and discard it if dimensions change.
function warmInk() {
  if (!window.requestIdleCallback) return;
  requestIdleCallback(() => {
    if (movingPaper || !results.hidden || document.hidden || nextInk) return;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const geometry = paperGeometry(poster, seed);
    nextInk = { seed, width: innerWidth, geometry, ink: prepareInk(geometry, seed) };
  });
}
window.addEventListener('load', warmInk, { once: true });

function preparePaper(prepared) {
  sheet = prepared?.geometry ?? paperGeometry(poster, paperSeed);
  deck.style.setProperty('--paper-results-top', `${Math.ceil(sheet.cut + 3)}px`);
  deck.style.setProperty('--paper-return-y', `${Math.max(17, Math.round(sheet.cut * .11))}px`);
  deck.style.setProperty('--paper-title-x', `${sheet.titleX}px`);
  return paintCatalogTitle(spray, sheet, resultsTitle.textContent, paperSeed, prepared?.ink);
}

function resizeOpenedPaper() {
  if (sheet.width === poster.offsetWidth && sheet.height === poster.offsetHeight) return;
  const paint = preparePaper();
  paint(1, 1);
  setPaperEdge(poster, sheet, true);
}

new ResizeObserver(() => {
  if (!movingPaper && !results.hidden) resizeOpenedPaper();
}).observe(poster);

async function openCategory(trigger) {
  if (movingPaper || !results.hidden) return;
  movingPaper = true;
  categoryTrigger = trigger;
  navigatorScroll = scrollY;
  if (nextInk && (nextInk.width !== innerWidth || nextInk.geometry.width !== poster.offsetWidth
    || nextInk.geometry.height !== poster.offsetHeight)) nextInk = undefined;
  paperSeed = nextInk?.seed ?? crypto.getRandomValues(new Uint32Array(1))[0];
  const category = trigger.dataset.category;
  highlightCategory(category);
  const reduced = reducedMotion.matches;

  try {
    prepareCategory(category);
    const paint = preparePaper(nextInk);
    nextInk = undefined;
    poster.inert = true;
    results.hidden = false;
    resultsBody.scrollTop = 0;
    spray.hidden = false;
    deck.dataset.paperPhase = 'ink';
    if (deck.getBoundingClientRect().top < 0) {
      deck.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' });
    }
    const fold = reduced ? null : prepareFold(poster, sheet);
    await animatePaper(reduced ? 0 : sheet.mobile ? 295 : 540, time => {
      paint(time, 0);
      if (time > .15) fold?.prepare();
    });
    deck.dataset.paperPhase = 'writing';
    await animatePaper(reduced ? 0 : sheet.mobile ? 175 : 310, time => paint(1, time));
    deck.dataset.paperPhase = 'tearing';
    productShield.hidden = false;
    results.inert = false;
    await playPaperPeel(poster, sheet, reduced, paperSeed, fold);
    resizeOpenedPaper();
    deck.dataset.paperPhase = 'open';
    productShield.hidden = true;
    returnToOutfit.hidden = false;
    for (const product of grid.children) product.removeAttribute('tabindex');
    if (!dialog.open) resultsTitle.focus({ preventScroll: true });
  } catch (failure) {
    resetPaper();
    throw failure;
  } finally {
    movingPaper = false;
  }
}

function resetPaper() {
  results.hidden = true;
  results.inert = true;
  productShield.hidden = true;
  returnToOutfit.hidden = true;
  spray.hidden = true;
  grid.replaceChildren();
  setPaperEdge(poster, sheet, false);
  delete deck.dataset.paperPhase;
  highlightCategory();
  poster.inert = false;
  categoryTrigger.focus({ preventScroll: true });
  if (scrollY !== navigatorScroll) window.scrollTo({ top: navigatorScroll, behavior: 'instant' });
  warmInk();
}

async function restoreNavigator() {
  if (movingPaper || results.hidden) return;
  movingPaper = true;
  results.inert = true;
  returnToOutfit.hidden = true;
  deck.dataset.paperPhase = 'pasting';
  highlightCategory();
  const reduced = reducedMotion.matches;
  try {
    await pastePaperPoster(poster, sheet, reduced, paperSeed);
  } finally {
    resetPaper();
    movingPaper = false;
  }
}

for (const [category, section] of Object.entries(sections)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.category = category;
  button.textContent = section.name;
  button.setAttribute('aria-controls', grid.id);
  button.addEventListener('click', () => openCategory(button));
  categories.append(button);
}
for (const zone of outfitZones) {
  zone.addEventListener('click', () => openCategory(zone));
  zone.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    openCategory(zone);
  });
}
highlightCategory();
returnToOutfit.addEventListener('click', restoreNavigator);

function loadTurnstile() {
  challengeScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onload = () => resolve(window.turnstile);
    script.onerror = () => {
      script.remove();
      reject(new Error('Не удалось загрузить проверку Cloudflare'));
    };
    document.head.append(script);
  }).catch(failure => {
    challengeScript = undefined;
    throw failure;
  });
  return challengeScript;
}

function clearChallenge() {
  token = '';
  send.disabled = true;
  if (widget !== undefined) window.turnstile.remove(widget);
  widget = undefined;
}

async function openOrder(item) {
  selected = item;
  title.textContent = item.title;
  image.src = imagePath(item);
  image.alt = item.title;
  form.reset();
  form.hidden = false;
  status.textContent = '';
  error.textContent = '';
  size.replaceChildren(new Option('Выбери размер', ''));
  const listed = Array.isArray(item.sizes) && item.sizes.length > 0;
  for (const value of listed ? item.sizes : categorySizes[item.category] || []) size.add(new Option(value, value));
  if (!listed) size.add(new Option('Другой / уточнить', 'custom'));
  updateSize();
  clearChallenge();
  dialog.showModal();
  if (!/^https:\/\/[^/]+$/i.test(config.workerOrigin) || !config.turnstileSiteKey) {
    error.textContent = 'Отправка заявок пока недоступна.';
    return;
  }
  try {
    const turnstile = await loadTurnstile();
    if (!dialog.open || selected !== item || widget !== undefined) return;
    widget = turnstile.render(challenge, {
      sitekey: config.turnstileSiteKey,
      action: 'catalog_order',
      size: 'flexible',
      callback(value) {
        token = value;
        send.disabled = submitting;
      },
      'expired-callback'() {
        token = '';
        send.disabled = true;
      },
      'error-callback'() {
        token = '';
        send.disabled = true;
        error.textContent = 'Проверка Cloudflare недоступна. Попробуй открыть форму ещё раз.';
        return true;
      },
    });
  } catch {
    if (dialog.open && selected === item) error.textContent = 'Не удалось загрузить проверку Cloudflare. Попробуй открыть форму ещё раз.';
  }
}

function updateSize() {
  const custom = size.value === 'custom';
  customSize.parentElement.hidden = !custom;
  customSize.required = custom;
}
size.addEventListener('change', updateSize);
close.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', event => { if (submitting) event.preventDefault(); });
dialog.addEventListener('close', clearChallenge);

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitting || !token || !selected || !form.reportValidity()) return;
  const values = new FormData(form);
  const contact = values.get('contact').trim().replace(/^@?/, '@');
  const payload = {
    productId: selected.photos[0],
    size: (size.value === 'custom' ? customSize.value : size.value).trim(),
    name: values.get('name').trim(),
    city: values.get('city').trim(),
    contact,
    comment: values.get('comment').trim(),
  };
  if (!payload.name || !payload.city || !payload.size) {
    error.textContent = 'Проверь имя, город и размер.';
    return;
  }
  const serialized = JSON.stringify(payload);
  if (lastAttempt?.payload !== serialized) lastAttempt = { payload: serialized, key: crypto.randomUUID() };
  submitting = true;
  close.disabled = fieldset.disabled = send.disabled = true;
  error.textContent = '';
  status.textContent = 'Отправляем заявку…';
  try {
    const response = await fetch(config.workerOrigin + '/api/catalog/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': lastAttempt.key },
      body: JSON.stringify({ ...payload, turnstileToken: token }),
      signal: AbortSignal.timeout(15_000),
    });
    const result = await response.json();
    if (!response.ok || !result.id || !['queued', 'sent'].includes(result.status)) {
      error.textContent = !response.ok && typeof result.error === 'string'
        ? result.error : 'Получен неожиданный ответ. Повтори отправку.';
      status.textContent = '';
      return;
    }
    form.reset();
    form.hidden = true;
    status.textContent = 'Заявка отправлена. Мы свяжемся с тобой в Telegram для уточнения деталей';
    status.focus();
  } catch {
    error.textContent = 'Не удалось подтвердить отправку. Повтори попытку.';
    status.textContent = '';
  } finally {
    submitting = false;
    close.disabled = fieldset.disabled = false;
    token = '';
    if (form.hidden) clearChallenge();
    else if (widget !== undefined) window.turnstile.reset(widget);
  }
});
