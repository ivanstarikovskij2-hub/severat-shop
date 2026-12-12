// Cyrillic paint strokes in a 42-unit cap height, in writing order.
const alphabet = {
  А: [30, [[0, 40, 13, 1, 17, 0, 30, 40], [6, 27, 24, 25]]],
  Б: [28, [[26, 2, 4, 1, 3, 39], [4, 19, 16, 17, 24, 20, 28, 27, 26, 34, 20, 39, 3, 39]]],
  В: [29, [[3, 1, 3, 40], [3, 2, 18, 1, 25, 4, 27, 10, 23, 16, 16, 20, 3, 20, 18, 19, 26, 23, 29, 30, 26, 37, 19, 40, 3, 40]]],
  Г: [25, [[4, 40, 3, 2, 25, 0]]],
  Д: [34, [[4, 38, 10, 26, 17, 1, 20, 1, 29, 38], [1, 46, 1, 39, 34, 38, 34, 45]]],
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

// The baseline rises fastest at the beginning of a pass. Keep the letters
// narrow and close together, as if painted with a single round nozzle.
export function writeCatalogLabel(context, sheet, title, random) {
  const { width, cut, titleX, mobile } = sheet;
  const letters = [...title];
  const advances = letters.map(letter => letter === ' ' ? 16 : (alphabet[letter]?.[0] ?? 28) + 5.6);
  const total = advances.reduce((sum, value) => sum + value, 0);
  const heightScale = Math.min(mobile ? 1.09 : 2.45, (cut - 54) / 90, width / 415);
  const scale = Math.min(heightScale * .89, (width * (mobile ? .94 : .75) - titleX - 10) / total);
  const stretch = Math.min(heightScale, scale * 1.28);
  const rise = Math.min(total * scale * .11, cut * (mobile ? .17 : .225));
  const centerY = cut * .46 + (mobile ? 14 : 10);
  let x = titleX + 8;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.strokeStyle = '#fff';
  const drips = [];
  for (const [index, letter] of letters.entries()) {
    const template = alphabet[letter];
    if (template) {
      const t = (x - titleX) / (total * scale);
      const y = centerY + rise * (.56 - t * (1.42 - .42 * t)) + (random() - .5) * 3 * stretch;
      const lean = -.075 + (random() - .5) * .145;
      context.save();
      context.translate(x, y - 20 * stretch);
      context.scale(scale, stretch * (.96 + random() * .08));
      context.transform(1, -.14 + (random() - .5) * .105, lean, 1, 0, 0);
      context.lineWidth = 7 + random() * 1.3;
      for (const path of template[1]) {
        context.beginPath();
        context.moveTo(path[0], path[1]);
        for (let i = 2; i < path.length; i += 2) {
          const dx = path[i] - path[i - 2];
          const dy = path[i + 1] - path[i - 1];
          const steps = Math.ceil(Math.hypot(dx, dy) / 3);
          for (let step = 1; step <= steps; step++) {
            const px = path[i - 2] + dx * step / steps;
            const py = path[i - 1] + dy * step / steps;
            const kick = letter === 'Е' || letter === 'В' || letter === 'Н' ? .19 * (px - 14) : 0;
            context.lineTo(px + random() - .5, py - kick + random() - .5);
          }
        }
        context.stroke();
      }
      // Start each run of paint at a real low point on the stroke.
      if (index === 0 || letter === 'Д' || random() < .38) {
        const feet = [];
        for (const path of template[1]) {
          for (let i = 0; i < path.length; i += 2) {
            if (path[i + 1] >= 37) feet.push(context.getTransform().transformPoint({ x: path[i], y: path[i + 1] }));
          }
        }
        if (feet.length) drips.push(feet[Math.floor(random() * feet.length)]);
      }
      context.restore();
    }
    x += advances[index] * scale;
  }

  for (const point of drips) {
    const length = Math.min(sheet.ripY(Math.round(point.x)) - point.y - 14,
      stretch * (10 + random() ** 2 * 24));
    if (length < 5) continue;
    const thickness = Math.max(.54, stretch * .42);
    context.fillStyle = '#ffffffc9';
    context.beginPath();
    context.moveTo(point.x - 1.6 * scale, point.y);
    context.lineTo(point.x - thickness * .5, point.y + length * .35);
    context.lineTo(point.x - thickness * .4, point.y + length);
    context.lineTo(point.x + thickness * .46, point.y + length);
    context.lineTo(point.x + thickness * .64, point.y + length * .3);
    context.lineTo(point.x + 1.8 * scale, point.y);
    context.fill();
    context.beginPath();
    context.ellipse(point.x, point.y + length, thickness, thickness * 1.6, 0, 0, 2 * Math.PI);
    context.fill();
  }
  return { end: x, scale };
}
