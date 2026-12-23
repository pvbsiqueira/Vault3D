/**
 * Cores originais de um 3MF no visualizador 3D: a cor do filamento de cada objeto/parte
 * e a pintura feita no fatiador (Bambu Studio, OrcaSlicer, PrusaSlicer e derivados).
 * Não depende do Three.js, para poder ser testado no Node.
 */
import { readProjectSettings, normalizeColor } from './threemf-extras.js';

/**
 * Lê a pintura de um triângulo (atributo paint_color / slic3rpe:mmu_segmentation).
 * O texto é hexadecimal, lido do fim para o começo. Cada dígito é uma folha (número do filamento,
 * 0 = filamento da própria peça) ou uma divisão do triângulo em 2 a 4 pedaços.
 * Retorna um número (triângulo inteiro) ou { sides, special, children }; null se o texto for inválido.
 */
export function decodePaint(text) {
  let pos = text.length;
  const next = () => {
    const n = pos > 0 ? parseInt(text[--pos], 16) : NaN;
    if (Number.isNaN(n)) throw new Error('Pintura inválida');
    return n;
  };
  const read = () => {
    const code = next();
    const sides = code & 3;
    if (sides === 0) {
      if ((code >> 2) < 3) return code >> 2;
      let extra = next();
      let state = 3;
      while (extra === 15) { state += 15; extra = next(); }
      return state + extra;
    }
    const children = new Array(sides + 1);
    // O fatiador grava os pedaços do último para o primeiro
    for (let i = sides; i >= 0; i--) children[i] = read();
    return { sides, special: code >> 2, children };
  };
  try {
    return read();
  } catch (_) {
    return null;
  }
}

/** Quantos triângulos a pintura gera */
export function countPaintLeaves(node) {
  return typeof node === 'number' ? 1 : node.children.reduce((sum, child) => sum + countPaintLeaves(child), 0);
}

const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];

/** Divide o triângulo como o fatiador e chama emit(filamento, p1, p2, p3) para cada pedaço */
export function splitPaintedTriangle(node, p1, p2, p3, emit) {
  if (typeof node === 'number') {
    emit(node, p1, p2, p3);
    return;
  }
  const pts = [p1, p2, p3];
  const a = pts[node.special % 3];
  const b = pts[(node.special + 1) % 3];
  const c = pts[(node.special + 2) % 3];
  let parts;
  if (node.sides === 1) {
    const bc = mid(b, c);
    parts = [[a, b, bc], [bc, c, a]];
  } else if (node.sides === 2) {
    const ab = mid(a, b);
    const ca = mid(c, a);
    parts = [[a, ab, ca], [ab, b, ca], [b, c, ca]];
  } else {
    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    parts = [[a, ab, ca], [ab, b, bc], [bc, c, ca], [ab, bc, ca]];
  }
  parts.forEach((t, i) => splitPaintedTriangle(node.children[i], t[0], t[1], t[2], emit));
}

/** Texto da pintura dentro da tag <triangle>, ou null */
export function paintOfTriangleTag(tag) {
  if (!tag.includes('paint_color') && !tag.includes('mmu_segmentation')) return null;
  const m = tag.match(/(?:paint_color|mmu_segmentation)=["']([0-9a-f]+)["']/i);
  return m ? m[1] : null;
}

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
