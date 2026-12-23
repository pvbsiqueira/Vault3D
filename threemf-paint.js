/**
 * Pintura feita no fatiador dentro de um 3MF: decodifica a pintura de cada triângulo
 * e descobre quais filamentos foram pintados em cada objeto.
 */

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

/** Junta em `found` os filamentos de uma pintura (0, o filamento da própria peça, fica de fora) */
function collectFilaments(node, found) {
  if (typeof node === 'number') {
    if (node > 0) found.add(node);
  } else if (node) {
    node.children.forEach(child => collectFilaments(child, found));
  }
}

const cleanPath = (path) => path.replace(/\\/g, '/').replace(/^\//, '').toLowerCase();

/**
 * Percorre um arquivo .model aos pedaços, sem montar a malha nem guardar o texto inteiro.
 * Retorna Map(objetoId -> { filaments:Set, components:[{ path, id }] }).
 */
function scanModelFile(file) {
  return new Promise((resolve, reject) => {
    const objects = new Map();
    const seen = new Set(); // pinturas já decodificadas do objeto atual: elas se repetem muito
    const decoder = new TextDecoder('utf-8');
    let current = null;
    let rest = '';
    const read = (text) => {
      const re = /<object\b([^>]*)>|<component\b([^>]*)>|(?:paint_color|mmu_segmentation)=["']([0-9a-f]+)["']/gi;
      let m;
      while ((m = re.exec(text))) {
        if (m[1] !== undefined) {
          const id = (m[1].match(/\sid=["'](\d+)["']/i) || [])[1];
          current = { filaments: new Set(), components: [] };
          seen.clear();
          objects.set(id, current);
        } else if (!current) {
          continue;
        } else if (m[2] !== undefined) {
          const id = (m[2].match(/\bobjectid=["'](\d+)["']/i) || [])[1];
          const path = (m[2].match(/\bpath=["']([^"']+)["']/i) || [])[1];
          current.components.push({ path: path ? cleanPath(path) : null, id });
        } else if (!seen.has(m[3])) {
          seen.add(m[3]);
          collectFilaments(decodePaint(m[3]), current.filaments);
        }
      }
    };
    file.internalStream('uint8array')
      .on('data', (chunk) => {
        const text = rest + decoder.decode(chunk, { stream: true });
        // A última tag pode estar cortada: fica para o próximo pedaço
        const cut = text.lastIndexOf('<');
        rest = cut === -1 ? text : text.slice(cut);
        if (cut > 0) read(text.slice(0, cut));
      })
      .on('error', reject)
      .on('end', () => { read(rest); resolve(objects); })
      .resume();
  });
}

/** Filamentos pintados em cada objeto da mesa, somando os componentes: Map(objetoId -> Set) */
export async function readPaintedFilaments(zip) {
  const files = new Map();
  for (const file of zip.file(/\.model$/i)) files.set(cleanPath(file.name), await scanModelFile(file));

  const mainPath = files.has('3d/3dmodel.model') ? '3d/3dmodel.model' : files.keys().next().value;
  const collect = (path, id, found, depth) => {
    const object = files.get(path) && files.get(path).get(id);
    if (!object || depth > 8) return found;
    object.filaments.forEach(f => found.add(f));
    object.components.forEach(comp => collect(comp.path || path, comp.id, found, depth + 1));
    return found;
  };
  const result = new Map();
  for (const id of (files.get(mainPath) || new Map()).keys()) {
    const found = collect(mainPath, id, new Set(), 0);
    if (found.size) result.set(id, found);
  }
  return result;
}
