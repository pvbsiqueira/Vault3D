/**
 * Cores originais de um 3MF no visualizador 3D: a cor do filamento de cada objeto/parte
 * e a pintura feita no fatiador (Bambu Studio, OrcaSlicer, PrusaSlicer e derivados).
 * Não depende do Three.js, para poder ser testado no Node.
 */
import { readProjectSettings, normalizeColor } from './threemf-extras.js';

/** Clareia só o quase preto, que sumiria no fundo escuro do visualizador (o fatiador faz parecido) */
export function visibleColor(hex) {
  const MIN = 0x2c;
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const lift = Math.max(0, MIN - Math.max(...rgb));
  return '#' + rgb.map(v => (v + lift).toString(16).padStart(2, '0')).join('');
}

const attr = (tag, name) => (tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, 'i')) || [])[1];

function extruderIn(xml) {
  for (const tag of xml.match(/<metadata\b[^>]*>/gi) || []) {
    if (attr(tag, 'key') === 'extruder') return parseInt(attr(tag, 'value'), 10) || 0;
  }
  return 0;
}

/**
 * Filamento de cada objeto e de cada parte. Bambu/Orca separam as partes por id;
 * o PrusaSlicer, por faixa de triângulos (firstid a lastid) da mesma malha.
 */
export function parseObjectFilaments(xml) {
  const objects = new Map();
  const objectRe = /<object\b([^>]*)>([\s\S]*?)<\/object>/gi;
  let m;
  while ((m = objectRe.exec(xml || ''))) {
    const info = { filament: 1, parts: new Map(), ranges: [] };
    info.filament = extruderIn(m[2].replace(/<(part|volume)\b[\s\S]*?<\/\1>/gi, '')) || 1;
    const partRe = /<(part|volume)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let p;
    while ((p = partRe.exec(m[2]))) {
      const filament = extruderIn(p[3]);
      if (!filament) continue;
      if (p[1].toLowerCase() === 'part') {
        info.parts.set(attr(p[2], 'id'), filament);
      } else {
        info.ranges.push({ first: Number(attr(p[2], 'firstid')), last: Number(attr(p[2], 'lastid')), filament });
      }
    }
    objects.set(attr(m[1], 'id'), info);
  }
  return objects;
}

/**
 * Prepara as cores do pacote. Retorna null quando o 3MF não traz cores de filamento;
 * senão { palette, filamentOf(objetoId, parteId, triângulo) }, com filamentos a partir de 1.
 */
export async function readModelColors(zip) {
  const settings = await readProjectSettings(zip);
  const raw = settings && settings.filament_colour;
  const palette = (Array.isArray(raw) ? raw : [raw]).map(normalizeColor);
  if (!palette.some(Boolean)) return null;

  const file = zip.file(/^Metadata[\\/](model_settings|Slic3r_PE_model)\.config$/i)[0];
  const objects = parseObjectFilaments(file ? await file.async('string') : '');

  return {
    palette,
    filamentOf(objectId, partId, triangle) {
      const info = objects.get(String(objectId));
      if (!info) return 1;
      const range = info.ranges.length ? info.ranges.find(r => triangle >= r.first && triangle <= r.last) : null;
      return (range && range.filament) || info.parts.get(String(partId)) || info.filament;
    }
  };
}
