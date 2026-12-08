const items = window.severatCatalog;
const config = window.seweratCatalogConfig;
const categoryNames = { clothing: 'Одежда', shoes: 'Обувь', accessories: 'Аксессуары' };
const categorySizes = {
  clothing: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  shoes: Array.from({ length: 14 }, (_, index) => String(35 + index) + ' EU'),
  accessories: ['Универсальный'],
};
const grid = document.querySelector('#products');
const categories = document.querySelector('#categories');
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

const imagePath = item => 'assets/' + item.photos[0] + '.jpg';

function showCategory(category) {
  for (const button of categories.children) {
    button.setAttribute('aria-pressed', String(button.dataset.category === category));
  }
  const products = items.filter(item => !category || item.category === category).map(item => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'catalog-product';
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
  grid.replaceChildren(...products);
}

for (const category of ['', ...new Set(items.map(item => item.category))]) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.category = category;
  button.textContent = category ? categoryNames[category] || category : 'Все';
  button.addEventListener('click', () => showCategory(category));
  categories.append(button);
}
showCategory('');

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
