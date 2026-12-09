// Cyrillic paint strokes in a 42-unit cap height, in writing order.
const alphabet = {
  А: [30, [[0, 40, 13, 1, 17, 0, 30, 40], [6, 27, 24, 25]]],
  Б: [28, [[26, 2, 4, 1, 3, 39], [4, 19, 16, 17, 24, 20, 28, 27, 26, 34, 20, 39, 3, 39]]],
  В: [29, [[3, 1, 3, 40], [3, 2, 18, 1, 25, 4, 27, 10, 23, 16, 16, 20, 3, 20, 18, 19, 26, 23, 29, 30, 26, 37, 19, 40, 3, 40]]],
  Г: [25, [[4, 40, 3, 2, 25, 0]]],
  Д: [34, [[4, 38, 10, 27, 13, 3, 26, 2, 28, 39], [1, 46, 1, 39, 34, 38, 34, 45]]],
  Е: [25, [[24, 1, 3, 2, 2, 40, 25, 39], [4, 20, 21, 19]]],
  Ж: [40, [[20, 0, 20, 40], [1, 2, 17, 19, 1, 40], [38, 1, 23, 18, 40, 39]]],
  И: [31, [[2, 2, 2, 40, 29, 1, 30, 39]]],
  К: [29, [[3, 1, 3, 40], [29, 0, 4, 23, 29, 40]]],
  Л: [31, [[0, 40, 8, 29, 16, 1, 26, 2, 30, 40]]],
  Н: [30, [[2, 2, 3, 40], [28, 0, 29, 39], [4, 21, 27, 19]]],
  О: [31, [[26, 5, 20, 1, 12, 1, 5, 7, 2, 17, 2, 29, 7, 37, 15, 41, 24, 38, 30, 28, 31, 16, 27, 6, 21, 1]]],
  Р: [29, [[3, 40, 3, 2, 16, 1, 24, 4, 28, 10, 26, 17, 20, 22, 4, 22]]],
  С: [29, [[28, 6, 22, 2, 13, 1, 6, 6, 2, 15, 1, 25, 5, 34, 13, 40, 21, 39, 29, 34]]],
  Т: [31, [[0, 3, 17, 1, 31, 2], [16, 3, 15, 40]]],
  У: [30, [[1, 2, 7, 14, 17, 24], [29, 1, 23, 17, 14, 34, 7, 41]]],
  Х: [30, [[2, 1, 15, 19, 30, 40], [29, 0, 17, 18, 1, 40]]],
  Ш: [40, [[2, 2, 3, 40, 39, 39, 38, 1], [20, 1, 21, 38]]],
  Ы: [39, [[1, 1, 2, 40, 14, 39, 22, 36, 25, 29, 22, 22, 15, 19, 3, 20], [37, 1, 38, 40]]],
  Ь: [28, [[2, 0, 3, 40, 17, 39, 25, 35, 28, 28, 24, 21, 16, 18, 4, 19]]],
  Я: [31, [[28, 40, 28, 2, 15, 1, 6, 4, 2, 11, 5, 18, 13, 21, 26, 20], [15, 22, 1, 40]]],
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function letterStrokes(paths, random) {
  let length = 0;
  const strokes = paths.map(path => {
    const points = [{ x: path[0], y: path[1], distance: length }];
    for (let index = 2; index < path.length; index += 2) {
      const x = path[index - 2];
      const y = path[index - 1];
      const dx = path[index] - x;
      const dy = path[index + 1] - y;
      const span = Math.hypot(dx, dy);
      const steps = Math.ceil(span / 4);
      for (let step = 1; step <= steps; step += 1) {
        const fraction = step / steps;
        const wobble = (random() - .5) * 1.05;
        points.push({ x: x + dx * fraction - wobble * dy / span,
          y: y + dy * fraction + wobble * dx / span, distance: length + span * fraction });
      }
      length += span;
    }
    length += 8;
    return points;
  });
  return { strokes, length };
}

function flecks(strokes, random) {
  return strokes.flatMap(points => points.slice(1).flatMap(point => Array.from({ length: 3 }, () => ({
    x: point.x + (random() - .5) * 14.5,
    y: point.y + (random() - .5) * 14.5,
    distance: point.distance,
    size: .15 + random() * .38,
  }))));
}

function writeGlyph(context, glyph, progress, scale, baseline) {
  const distance = progress * glyph.length;
  context.save();
  context.translate(glyph.x, baseline + glyph.drop * scale);
  context.rotate(glyph.tilt);
  context.scale(scale, scale * glyph.stretch);
  context.transform(1, 0, -.087, 1, 0, 0);
  context.lineWidth = glyph.width;
  context.beginPath();
  for (const stroke of glyph.strokes) {
    const first = stroke[0];
    if (distance <= first.distance) break;
    context.moveTo(first.x, first.y);
    for (let index = 1; index < stroke.length; index += 1) {
      const point = stroke[index];
      if (point.distance > distance) {
        const previous = stroke[index - 1];
        const fraction = (distance - previous.distance) / (point.distance - previous.distance);
        context.lineTo(previous.x + (point.x - previous.x) * fraction, previous.y + (point.y - previous.y) * fraction);
        break;
      }
      context.lineTo(point.x, point.y);
    }
  }
  context.stroke();
  context.beginPath();
  for (const point of glyph.flecks) {
    if (point.distance > distance) continue;
    context.rect(point.x, point.y, point.size, point.size);
  }
  context.fill();
  context.restore();
}

export function writeCatalogLabel(context, sheet, title, random) {
  const { width, cut, titleX } = sheet;
  const letters = [...title];
  const advances = letters.map(letter => letter === ' ' ? 17 : (alphabet[letter]?.[0] ?? 28) + 11);
  const total = advances.reduce((sum, value) => sum + value, 0);
  const scale = Math.min(1.82, Math.max(.96, width * .00143), (width - titleX * 2 - 12) / total);
  const baseline = cut * .52 - 18 * scale;
  let x = titleX + 8;
  const glyphs = [];
  for (let index = 0; index < letters.length; index += 1) {
    const letter = letters[index];
    const template = alphabet[letter];
    if (template) {
      const { strokes, length } = letterStrokes(template[1], random);
      glyphs.push({ x, strokes, length, flecks: flecks(strokes, random),
        drop: (random() - .5) * 2.8, tilt: (random() - .5) * .077,
        stretch: .98 + random() * .057, width: 8.3 + random() * 1.25 });
    }
    x += advances[index] * scale;
  }

  const underline = Math.min(cut - 18, baseline + 49 * scale + 7);
  const lineWidth = clamp(width * .071, 43, 82) * (.88 + random() * .27);
  const swash = Array.from({ length: 22 }, (_, index) => {
    const fraction = index / 21;
    return { x: titleX + fraction * lineWidth, y: underline - 2.8 * fraction + (random() - .5) * 1.4 };
  });
  const letterEnd = .87;
  let done = false;
  return progress => {
    if (done && progress === 1) return;
    done = progress === 1;
    context.clearRect(0, 0, context.canvas.width, context.canvas.height);
    context.strokeStyle = '#f6f3ebee';
    context.fillStyle = '#efece36b';
    context.lineCap = 'square';
    context.lineJoin = 'bevel';
    const position = progress / letterEnd * glyphs.length;
    glyphs.forEach((glyph, index) => {
      const written = clamp((position - index) * 1.045, 0, 1);
      if (written > 0) writeGlyph(context, glyph, written, scale, baseline);
    });
    if (progress <= letterEnd) return;

    context.strokeStyle = '#f3443e';
    context.lineWidth = width < 610 ? 2.6 : 4.5;
    context.beginPath();
    const points = Math.floor((progress - letterEnd) * swash.length / (1 - letterEnd));
    swash.slice(0, points).forEach(({ x, y }, index) => {
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
  };
}
