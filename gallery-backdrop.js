const layer = document.querySelector('[data-gallery-backdrop]');
if (layer) {
  // Match the gallery breakpoint and keep the black stage on rotated phones.
  const mobile = matchMedia('(max-width: 767px), (pointer: coarse) and (orientation: landscape) and (max-height: 767px)');
  let stopBackdrop;
  function syncBackdrop() {
    if (mobile.matches) {
      stopBackdrop?.();
      stopBackdrop = undefined;
    } else {
      stopBackdrop ??= startGalleryBackdrop(layer);
    }
  }
  mobile.addEventListener('change', syncBackdrop);
  syncBackdrop();
}

function startGalleryBackdrop(layer) {
  const stage = layer.parentElement;
  const track = stage.querySelector('#track');
  const context = layer.getContext('2d');
  if (!track || !context) return;

  const phrases = ['SEWERAT SHOP', 'STREETWEAR', 'LOW PRICE', 'POIZON', 'UNDERGROUND', 'FASHION CULTURE'];
  const strength = Math.min(.7, Math.max(.6, Number(layer.dataset.strength) || .65));
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const lettering = document.createElement('canvas');
  const warped = document.createElement('canvas');
  const font = '900 360px Impact, Haettenschweiler, "Arial Black", sans-serif';
  const cycle = 3600;
  const fade = 170;
  let width = 0;
  let height = 0;
  let cardWidth = 0;
  let cardHeight = 0;
  let stencil = new Path2D();
  let phrase = 0;
  let opacity = 1;
  let timer = 0;
  let animation = 0;

  function drawLettering() {
    const source = lettering.getContext('2d');
    source.font = font;
    source.letterSpacing = '-7px';
    const metrics = source.measureText(phrases[phrase]);
    lettering.width = Math.ceil(metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight) + 4;
    lettering.height = Math.ceil(metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent) + 4;
    source.font = font;
    source.letterSpacing = '-7px';
    source.fillStyle = '#e00000';
    source.fillText(phrases[phrase], metrics.actualBoundingBoxLeft + 2, metrics.actualBoundingBoxAscent + 2);

    warped.width = width;
    warped.height = height;
    const target = warped.getContext('2d');
    const maxHeight = Math.min(height * 1.1, width * .94);
    const curve = Math.sqrt(strength / (1 - strength));
    const normalizer = 2 * Math.atan(curve);

    // Sample one continuous strip of the phrase. The inverse mapping increases
    // its width and height towards the sides, without laying out separate glyphs.
    const sample = x => (.5 + Math.atan(curve * x) / normalizer) * lettering.width;
    let sourceLeft = 0;
    for (let column = 0; column < width; column++) {
      const sourceRight = sample(2 * (column + 1) / width - 1);
      const x = 2 * (column + .5) / width - 1;
      const projectedHeight = maxHeight * (1 - strength * (1 - x * x));
      target.drawImage(lettering, sourceLeft, 0, sourceRight - sourceLeft, lettering.height,
        column, (height - projectedHeight) / 2, 1, projectedHeight);
      sourceLeft = sourceRight;
    }
  }

  function buildStencil() {
    const path = new Path2D();
    for (const card of track.children) {
      if (card.hidden || !card.galleryProjection) continue;
      const { tx, ty, matrix: m } = card.galleryProjection;
      const rx = m[0] * cardWidth, ry = m[1] * cardWidth, rw = m[3] * cardWidth;
      const dx = m[4] * cardHeight, dy = m[5] * cardHeight, dw = m[7] * cardHeight;
      path.moveTo(tx, ty);
      path.lineTo(tx + rx / (1 + rw), ty + ry / (1 + rw));
      path.lineTo(tx + (rx + dx) / (1 + rw + dw), ty + (ry + dy) / (1 + rw + dw));
      path.lineTo(tx + dx / (1 + dw), ty + dy / (1 + dw));
      path.closePath();
    }
    return path;
  }

  function paint() {
    if (!width || !height || document.hidden) return;
    context.globalCompositeOperation = 'source-over';
    context.globalAlpha = 1;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.globalAlpha = opacity;
    context.drawImage(warped, 0, 0);
    context.globalAlpha = 1;
    // Uncover the original black stage under each translucent gallery card.
    context.globalCompositeOperation = 'destination-out';
    context.fill(stencil);
  }

  function updateStencil() {
    if (!width || !height || document.hidden) return;
    stencil = buildStencil();
    paint();
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    if (!width || !height) return;
    const style = getComputedStyle(stage);
    const size = name => parseFloat(style.getPropertyValue(name));
    cardWidth = size('--photo-width');
    cardHeight = size('--photo-height') + size('--caption-gap') + size('--caption-height');
    if (!cardWidth || !cardHeight) return;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    layer.width = Math.ceil(width * dpr);
    layer.height = Math.ceil(height * dpr);
    context.setTransform(layer.width / width, 0, 0, layer.height / height, 0, 0);
    drawLettering();
    updateStencil();
    layer.hidden = false;
  }

  function schedule() {
    if (!document.hidden && !reducedMotion.matches) timer = setTimeout(changePhrase, cycle - fade);
  }

  function changePhrase() {
    let start;
    let advanced = false;
    function transition(now) {
      start ??= now;
      const phase = Math.min(2, (now - start) / fade);
      if (phase >= 1 && !advanced) {
        phrase = (phrase + 1) % phrases.length;
        drawLettering();
        advanced = true;
      }
      opacity = Math.abs(phase - 1);
      paint();
      if (phase < 2) animation = requestAnimationFrame(transition);
      else timer = setTimeout(changePhrase, cycle - 2 * fade);
    }
    animation = requestAnimationFrame(transition);
  }

  function syncMotion() {
    clearTimeout(timer);
    cancelAnimationFrame(animation);
    opacity = 1;
    updateStencil();
    schedule();
  }

  const observer = new ResizeObserver(resize);
  observer.observe(stage);
  track.addEventListener('galleryframe', updateStencil);
  document.addEventListener('visibilitychange', syncMotion);
  reducedMotion.addEventListener('change', syncMotion);
  schedule();

  return () => {
    observer.disconnect();
    track.removeEventListener('galleryframe', updateStencil);
    document.removeEventListener('visibilitychange', syncMotion);
    reducedMotion.removeEventListener('change', syncMotion);
    clearTimeout(timer);
    cancelAnimationFrame(animation);
    layer.hidden = true;
    layer.width = layer.height = 0;
  };
}
