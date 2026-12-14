import * as THREE from 'three';

const CARD_PALETTES = [
  { border: '#38bdf8', glow: 'rgba(56, 189, 248, 0.38)', bgTop: '#0f233f', bgBottom: '#081326' },
  { border: '#818cf8', glow: 'rgba(129, 140, 248, 0.38)', bgTop: '#1a1f45', bgBottom: '#0b1026' },
  { border: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.36)', bgTop: '#0d2b36', bgBottom: '#071720' },
  { border: '#c084fc', glow: 'rgba(192, 132, 252, 0.36)', bgTop: '#261742', bgBottom: '#110b24' },
];

function drawRoundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth, initialSize, minSize) {
  let fontSize = initialSize;
  while (fontSize > minSize) {
    ctx.font = `700 ${fontSize}px "Inter", "Segoe UI", system-ui, -apple-system, sans-serif`;
    if (ctx.measureText(text).width <= maxWidth) {
      return fontSize;
    }
    fontSize -= 2;
  }
  return minSize;
}

/**
 * Cria uma textura CanvasTexture em alta nitidez para um card de nome 3D.
 * @param {string} name Nome exibido no card.
 * @param {number} index Índice do participante para variar sutilmente a paleta.
 * @param {{ winner?: boolean }} [options]
 * @returns {THREE.CanvasTexture}
 */
export function createNameCardTexture(name, index, options = {}) {
  const isWinner = Boolean(options.winner);
  const width = 640;
  const height = 200;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, width, height);

  const palette = isWinner
    ? {
        border: '#fbbf24',
        glow: 'rgba(251, 191, 36, 0.72)',
        bgTop: '#3b2608',
        bgBottom: '#191005',
      }
    : CARD_PALETTES[index % CARD_PALETTES.length];

  const pad = 14;
  const rectW = width - pad * 2;
  const rectH = height - pad * 2;
  const radius = 26;

  // Fundo com gradiente espacial
  const grad = ctx.createLinearGradient(0, pad, width, height - pad);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(1, palette.bgBottom);

  ctx.save();
  ctx.shadowColor = palette.glow;
  ctx.shadowBlur = isWinner ? 24 : 14;
  drawRoundedRect(ctx, pad, pad, rectW, rectH, radius);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  // Reflexo vítreo superior
  ctx.save();
  drawRoundedRect(ctx, pad, pad, rectW, rectH, radius);
  ctx.clip();
  const shine = ctx.createLinearGradient(0, pad, 0, pad + rectH * 0.55);
  shine.addColorStop(0, isWinner ? 'rgba(254, 240, 138, 0.22)' : 'rgba(255, 255, 255, 0.12)');
  shine.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = shine;
  ctx.fillRect(pad, pad, rectW, rectH * 0.55);
  ctx.restore();

  // Borda luminosa
  drawRoundedRect(ctx, pad, pad, rectW, rectH, radius);
  ctx.lineWidth = isWinner ? 4.5 : 2.5;
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  // Número ou selo superior
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (isWinner) {
    ctx.font = '700 18px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('★  NOME SORTEADO  ★', width / 2, 54);

    const fontSize = fitText(ctx, name, rectW - 64, 52, 24);
    ctx.font = `800 ${fontSize}px "Inter", "Segoe UI", system-ui, sans-serif`;
    ctx.shadowColor = 'rgba(251, 191, 36, 0.5)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(name, width / 2, 118);
  } else {
    const fontSize = fitText(ctx, name, rectW - 64, 46, 22);
    ctx.font = `700 ${fontSize}px "Inter", "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(name, width / 2, height / 2 + 2);

    // Pequeno marcador de índice discreto no canto esquerdo
    ctx.textAlign = 'left';
    ctx.font = '600 15px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(203, 213, 225, 0.55)';
    ctx.fillText(`#${String(index + 1).padStart(2, '0')}`, pad + 20, pad + 24);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

