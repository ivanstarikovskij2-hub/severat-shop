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
  const angle = Math.atan2(nx, -ny) * 180 / Math.PI;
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
  const svgOutline = outline.map(([x, y]) => `${x} ${y.toFixed(2)}`).join(',');
  const lowerClip = `polygon(${outline.map(([x, y]) => `${x}px ${y.toFixed(2)}px`).join(',')},100% 100%,0 100%)`;
  return { width, height, cut, mobile, titleX, headingBottom, borderWidth, nx, ny, edge, ripY,
    corePath, plyPath, fuzzPath: fuzz.join(''), lowerClip, outline, svgOutline, angle, span: nx * width + ny * height };
}

function strip(tear, start, end, lowerRagged = true, upperRagged = true, unit = 'px') {
  const { nx, ny, edge } = tear;
  function side(distance, ragged, reverse) {
    if (!ragged) {
      const endpoints = reverse ? [edge.at(-1), edge[0]] : [edge[0], edge.at(-1)];
      return endpoints.map(({ x, y }) => `${(x + distance * nx).toFixed(2)}${unit} ${(y + distance * ny).toFixed(2)}${unit}`);
    }
    return edge.map((_, index) => {
      const { x, y, offset } = edge[reverse ? edge.length - index - 1 : index];
      return `${(x + (distance + offset) * nx).toFixed(2)}${unit} ${(y + (distance + offset) * ny).toFixed(2)}${unit}`;
    });
  }
  const points = side(start, lowerRagged, false).concat(side(end, upperRagged, true)).join(',');
  return unit ? `polygon(${points})` : points;
}

function copyNavigator(poster) {
  const front = poster.cloneNode(true);
  front.removeAttribute('inert');
  front.style.removeProperty('clip-path');
  front.querySelector('.catalog-spray').remove();
  for (const element of [front, ...front.querySelectorAll('[id]')]) element.removeAttribute('id');
  return front;
}

function createFacet(poster, overlay, clip) {
  const facet = document.createElement('div');
  facet.className = 'paper-facet';
  const fold = document.createElement('div');
  fold.className = 'paper-fold';
  if (clip) fold.style.clipPath = clip;
  const front = copyNavigator(poster);
  const back = document.createElement('div');
  back.className = 'paper-verso';
  fold.append(front, back);
  facet.append(fold);
  overlay.append(facet);
  return { facet, front, back, fold };
}

function bendFacet(parts, tear, crease, index, count, arc, length) {
  const { facet, front, back } = parts;
  const step = length / count;
  const from = step * index;
  const to = from + step;
  const { nx, ny, span } = tear;
  const visible = length > 2 && crease + from < span + 7 && crease + to > -7;
  facet.hidden = !visible;
  if (!visible) return;

  // Map this strip to a chord of the curled paper. Adjacent chords share
  // endpoints in camera space, while the sheet still attached stays flat.
  const angle0 = arc * index / count;
  const angle1 = arc * (index + 1) / count;
  const radius = length / arc;
  const along = radius * (Math.sin(angle1) - Math.sin(angle0)) / step;
  const up = radius * (Math.cos(angle0) - Math.cos(angle1)) / step;
  const origin = crease + radius * Math.sin(angle0) - along * (crease + from);
  const lifted = radius * (1 - Math.cos(angle0)) - up * (crease + from);
  const across = (along - 1) * nx * ny;
  facet.style.clipPath = strip(tear, crease + from - .2, crease + to + .2, index === 0, index === count - 1);
  facet.style.transform = `matrix3d(${[
    1 + (along - 1) * nx * nx, across, up * nx, 0,
    across, 1 + (along - 1) * ny * ny, up * ny, 0,
    -up * nx, -up * ny, along, 0,
    origin * nx, origin * ny, lifted, 1,
  ].map(value => value.toFixed(5)).join(',')})`;
  facet.style.zIndex = String(index + 1);
  const midpoint = (angle0 + angle1) / 2;
  const turned = midpoint > Math.PI / 2;
  front.hidden = turned;
  back.hidden = !turned;
  // Sample the same lighting curve at the shared ends of adjacent strips.
  const shade = angle => turned
    ? `rgba(46,30,17,${.52 * (1 + Math.cos(angle))})`
    : `rgba(255,244,218,${.16 * Math.sin(angle) ** 3})`;
  parts.fold.style.setProperty('--crease-light', `linear-gradient(${tear.angle}deg,
    ${shade(angle0)} ${100 * (crease + from) / span}%,
    ${shade(angle1)} ${100 * (crease + to) / span}%)`);
}

export function setPaperEdge(poster, tear, detached) {
  const anchor = document.querySelector('#paper-anchor');
  const attached = document.querySelector('#paper-attached');
  const fibers = poster.parentElement.querySelector('.paper-rip-fibers');
  if (detached) {
    anchor.setAttribute('points', `0 0,${tear.width} 0,${tear.svgOutline.split(',').reverse().join(',')}`);
    attached.removeAttribute('points');
    fibers.setAttribute('viewBox', `0 0 ${tear.width} ${tear.height}`);
    fibers.querySelector('.rip-core').setAttribute('d', tear.corePath);
    fibers.querySelector('.rip-ply').setAttribute('d', tear.plyPath);
    fibers.querySelector('.rip-fuzz').setAttribute('d', tear.fuzzPath);
    fibers.removeAttribute('hidden');
    fibers.style.removeProperty('clip-path');
    fibers.style.removeProperty('mask-image');
    poster.style.clipPath = 'url(#poster-coverage)';
  } else {
    poster.style.removeProperty('clip-path');
    fibers.setAttribute('hidden', '');
  }
  return { attached, fibers };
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
function cornerFold(deck, tear, fibers, random) {
  const { width, cut, ripY, borderWidth } = tear;
  const left = Math.round(width * (.41 + random() * .06));
  const right = Math.round(width - borderWidth * .14);
  const span = right - left;
  const rise = Math.min(span * .21, cut * .34);
  const top = ripY(right) - rise * .78;
  const bottom = ripY(left);
  const height = Math.round(bottom - top + rise * .79);
  const flap = document.createElement('div');
  flap.className = 'paper-corner';
  flap.setAttribute('aria-hidden', 'true');
  const sheet = document.createElement('div');
  const tip = .59 + random() * .06;
  const points = ['0 ' + (bottom - top) + 'px', '100% 0', '94% 19%', '79% 57%', `${tip * 100}% 100%`];
  for (let x = Math.floor(span * tip) - 2; x > 0; x -= 2) {
    const t = x / (span * tip);
    const y = ripY(left + x) - top + t ** 3 * (height + top - ripY(Math.floor(left + span * tip)));
    points.push(`${x}px ${(y + random() * 4).toFixed(1)}px`);
  }
  sheet.style.clipPath = `polygon(${points.join(',')})`;
  flap.style.cssText = `left:${left}px;top:${top}px;width:${span}px;height:${height}px;transform-origin:100% ${rise * .78}px`;
  flap.append(sheet);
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
          anchor.setAttribute('points', `0 0,${width} 0,${tear.svgOutline.split(',').reverse().join(',')}`);
          fibers.style.removeProperty('mask-image');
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
      fibers.style.maskImage = `linear-gradient(90deg, black ${pivot}px, transparent ${pivot + 20}px)`;
      flap.style.transform = `scale(${amount})`;
    },
  };
}

export async function playPaperPeel(poster, tear, simplified, seed) {
  if (simplified) {
    setPaperEdge(poster, tear, true);
    return;
  }
  const random = paperRandom(seed ^ 0x9f262a);
  const curl = Math.min(tear.mobile ? 145 : 262, tear.span * .33) * (.88 + random() * .19);
  const arcBase = 3.04 + random() * .18;
  const creaseShift = random() * Math.PI * 2;
  const pace = pacedTear(random);
  const overlay = document.createElement('div');
  overlay.className = 'paper-peel';
  overlay.style.clipPath = tear.lowerClip;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.inert = true;
  const shadow = document.createElement('div');
  shadow.className = 'paper-shadow';
  shadow.style.clipPath = tear.lowerClip;
  const count = tear.mobile || navigator.hardwareConcurrency < 5 ? 6 : 8;
  const facets = Array.from({ length: count }, () => createFacet(poster, overlay, tear.lowerClip));
  poster.parentElement.append(shadow, overlay);
  const { attached, fibers } = setPaperEdge(poster, tear, true);
  const corner = cornerFold(poster.parentElement, tear, fibers, random);

  const end = curl + 18;
  function draw(progress, time) {
    const crease = tear.span + 10 - (tear.span + 10 - tear.ny * (tear.cut - 23) + end) * progress;
    attached.setAttribute('points', strip(tear, -24, crease, false, true, ''));
    fibers.style.clipPath = strip(tear, crease - 2, tear.span + 25);
    const length = Math.max(0, Math.min(curl, tear.span - crease + 4));
    const tension = .43 * Math.sin(Math.PI * Math.min(1, time / .24));
    const ripples = .12 * Math.sin(progress * Math.PI * 9 + creaseShift);
    const arc = .12 + tension + (arcBase + ripples) * ease(Math.min(1, length / (curl * .73)));
    const bulge = length / arc * Math.sin(Math.min(arc, Math.PI / 2));
    const position = (crease + bulge) / tear.span * 100;
    const reach = (24 + length * .35) / tear.span * 100;
    shadow.style.background = `linear-gradient(${tear.angle}deg, transparent ${position - 8}%, #130d0bca ${position}%, #21161361 ${position + reach * .47}%, transparent ${position + reach}%)`;
    facets.forEach((facet, index) => bendFacet(facet, tear, crease, index, count, arc, length));
    corner.draw(crease, progress);
  }

  try {
    await animatePaper(tear.mobile ? 420 : 755 + random() * 80, time => draw(pace(time), time));
  } finally {
    setPaperEdge(poster, tear, true);
    overlay.remove();
    corner.flap.remove();
    shadow.remove();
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
