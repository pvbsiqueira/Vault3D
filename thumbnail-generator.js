import * as THREE from './vendor/three.module.js';
import JSZip from './vendor/jszip.js';
import { parseSTL } from './stl-parser.js';
import { readSVGText, parseSVGSize, opaqueBounds, drawingSizeMm } from './svg-parser.js';
import { extract3MFExtras, enrichFromMakerOnline } from './threemf-extras.js';
import { readModelColors, visibleColor } from './threemf-colors.js';
import { paintOfTriangleTag, decodePaint, countPaintLeaves, splitPaintedTriangle } from './threemf-paint.js';

/** Cor de quem não traz cor própria (STL e 3MF sem filamentos) */
export const DEFAULT_MODEL_COLOR = 0x1fb6cc;

let sharedRenderer = null;
let sharedScene = null;
let sharedCamera = null;
let sharedMesh = null;

function initOffscreenRenderer() {
  if (sharedRenderer) return;

  const canvas = document.createElement('canvas');
  canvas.width = 400;
  canvas.height = 300;

  sharedRenderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true
  });
  sharedRenderer.setSize(400, 300);
  sharedRenderer.setPixelRatio(1);
  sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  sharedRenderer.toneMappingExposure = 1.1;

  sharedScene = new THREE.Scene();

  // Iluminação de estúdio para realçar geometria 3D
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
  sharedScene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
  keyLight.position.set(100, 150, 100);
  sharedScene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x7090b0, 0.8);
  fillLight.position.set(-100, -50, -100);
  sharedScene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0x00e5ff, 0.5);
  rimLight.position.set(0, -100, 50);
  sharedScene.add(rimLight);

  sharedCamera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 1000);

  const material = new THREE.MeshStandardMaterial({
    color: DEFAULT_MODEL_COLOR,
    roughness: 0.35,
    metalness: 0.15
  });

  sharedMesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  sharedScene.add(sharedMesh);
}

/**
 * Gera miniatura e metadados para um arquivo STL
 */
export async function generateSTLThumbnail(arrayBuffer) {
  initOffscreenRenderer();

  const parsed = parseSTL(arrayBuffer);
  if (parsed.triangleCount === 0) {
    throw new Error('Nenhum triângulo válido encontrado no STL');
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(parsed.positions, 3));
  if (parsed.normals.length === parsed.positions.length) {
    geometry.setAttribute('normal', new THREE.BufferAttribute(parsed.normals, 3));
  } else {
    geometry.computeVertexNormals();
  }

  geometry.center();
  geometry.computeBoundingSphere();

  if (sharedMesh.geometry) {
    sharedMesh.geometry.dispose();
  }
  sharedMesh.geometry = geometry;

  const sphere = geometry.boundingSphere;
  const radius = sphere ? sphere.radius : 10;

  // Posicionar a câmera em perspectiva isométrica ajustando ao tamanho
  const dist = (radius / Math.sin((45 * Math.PI) / 360)) * 1.15;
  sharedCamera.position.set(dist * 0.7, dist * 0.8, dist * 0.9);
  sharedCamera.lookAt(0, 0, 0);

  sharedRenderer.render(sharedScene, sharedCamera);
  const dataUrl = sharedRenderer.domElement.toDataURL('image/webp', 0.85);

  return {
    thumbnailUrl: dataUrl,
    metadata: {
      dimensions: parsed.bounds.size,
      volumeCm3: parsed.volumeCm3,
      triangleCount: parsed.triangleCount
    },
    geometry
  };
}

/**
 * Carrega o SVG como imagem. Dentro de <img> o navegador não roda scripts nem busca nada de fora,
 * então um SVG com código escondido não tem como agir no app.
 */
export function loadSVGImage(arrayBuffer) {
  const url = URL.createObjectURL(new Blob([arrayBuffer], { type: 'image/svg+xml' }));
  const img = new Image();
  img.src = url;
  return img.decode().then(() => ({ img, url }), (err) => {
    URL.revokeObjectURL(url);
    throw err;
  });
}

/**
 * Mede o contorno do que aparece no desenho: a folha é desenhada numa imagem transparente
 * (2048 px no lado maior, ~0,06 mm num desenho de 120 mm) e contam só os pixels visíveis.
 */
function measureSVGDrawing(img, pageMm) {
  const MAX_SIDE = 2048;
  const ratio = pageMm.x / pageMm.y;
  const width = Math.max(1, Math.round(ratio >= 1 ? MAX_SIDE : MAX_SIDE * ratio));
  const height = Math.max(1, Math.round(ratio >= 1 ? MAX_SIDE / ratio : MAX_SIDE));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, width, height);
  const bounds = opaqueBounds(ctx.getImageData(0, 0, width, height).data, width, height);
  return drawingSizeMm(pageMm, bounds, width, height);
}

/**
 * Gera miniatura e medidas de um SVG: o desenho com as cores originais sobre um fundo claro,
 * como uma folha, para traços pretos não sumirem no fundo escuro do card.
 */
export async function generateSVGThumbnail(arrayBuffer) {
  const size = parseSVGSize(readSVGText(arrayBuffer));
  const { img, url } = await loadSVGImage(arrayBuffer);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 400;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#eef1f5';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Proporção pelo tamanho do arquivo; sem ele, pela imagem (SVG sem tamanho vira 300×150 no navegador)
    const ratio = size ? size.x / size.y : (img.naturalWidth || 4) / (img.naturalHeight || 3);
    const boxW = canvas.width * 0.84;
    const boxH = canvas.height * 0.84;
    const w = ratio > boxW / boxH ? boxW : boxH * ratio;
    const h = ratio > boxW / boxH ? boxW / ratio : boxH;
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);

    const drawing = size ? measureSVGDrawing(img, size) : null;
    return {
      thumbnailUrl: canvas.toDataURL('image/webp', 0.9),
      metadata: drawing ? { dimensions: { x: drawing.x, y: drawing.y } } : {}
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Extrai miniatura embutida em arquivos 3MF (geradas por Bambu Studio, OrcaSlicer, Prusa, Anycubic, etc.)
 */
export async function extract3MFThumbnail(arrayBuffer, fileName = '') {
  try {
    const zip = await JSZip.loadAsync(arrayBuffer);
    
    // Buscar a foto oficialmente configurada como thumbnail no 3MF (via _rels/.rels ou thumbnail.png / pick.png)
    const thumbFile = await getConfigured3MFThumbnailFile(zip);

    // Se encontrou a thumbnail oficial configurada, retorna o Data URL instantaneamente
    const slicerData = await extract3MFSlicerData(zip);
    const plates = await extract3MFPlates(zip);
    let extras = null;
    try {
      extras = await extract3MFExtras(zip, plates, await readSliceInfoPlates(zip));
      if (extras && extras.moFileId) {
        await enrichFromMakerOnline(extras, plates, slicerData, fileName);
      }
    } catch (errExtras) {
      console.warn('Erro ao ler informações extras do 3MF:', errExtras);
    }

    if (thumbFile) {
      const base64 = await thumbFile.async('base64');
      const ext = thumbFile.name.split('.').pop().toLowerCase();
      const mimeType = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      return {
        thumbnailUrl: `data:${mimeType};base64,${base64}`,
        hasEmbeddedThumbnail: true,
        metadata: {
          embedded: true,
          thumbnailSource: thumbFile.name
        },
        slicerData,
        plates,
        extras
      };
    }

    // Fallback: tentar ler geometria 3D do 3MF se não houver thumbnail PNG
    const parsed3MF = await parse3MFGeometry(zip, 1);
    initOffscreenRenderer();

    if (sharedMesh.geometry) sharedMesh.geometry.dispose();
    sharedMesh.geometry = parsed3MF.geometry;

    const sphere = parsed3MF.geometry.boundingSphere;
    const radius = sphere ? sphere.radius : 10;
    const dist = (radius / Math.sin((45 * Math.PI) / 360)) * 1.15;
    sharedCamera.position.set(dist * 0.7, dist * 0.8, dist * 0.9);
    sharedCamera.lookAt(0, 0, 0);

    sharedRenderer.render(sharedScene, sharedCamera);
    const dataUrl = sharedRenderer.domElement.toDataURL('image/webp', 0.85);

    return {
      thumbnailUrl: dataUrl,
      hasEmbeddedThumbnail: false,
      metadata: {
        dimensions: parsed3MF.dimensions,
        volumeCm3: parsed3MF.volumeCm3,
        triangleCount: parsed3MF.triangleCount
      },
      geometry: parsed3MF.geometry,
      slicerData,
      plates,
      extras
    };
  } catch (err) {
    console.warn('Erro ao processar pacote 3MF:', err);
    throw err;
  }
}

/**
 * Funções auxiliares para matrizes de transformação 4x3 do padrão 3MF
 */
function parse3MFMatrix(str) {
  if (!str) return [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  const parts = str.trim().split(/\s+/).map(Number);
  if (parts.length < 12) return [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  return parts.slice(0, 12);
}

function multiply3MFMatrices(mParent, mChild) {
  const res = new Float64Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      res[i*3 + j] = mChild[i*3 + 0]*mParent[0*3 + j] + mChild[i*3 + 1]*mParent[1*3 + j] + mChild[i*3 + 2]*mParent[2*3 + j];
    }
    res[9 + i] = mChild[9]*mParent[0*3 + i] + mChild[10]*mParent[1*3 + i] + mChild[11]*mParent[2*3 + i] + mParent[9 + i];
  }
  return res;
}

function extractObjectSnippet(xmlText, objId) {
  const needle1 = `id="${objId}"`;
  const needle2 = `id='${objId}'`;
  let idx = xmlText.indexOf(needle1);
  if (idx === -1) idx = xmlText.indexOf(needle2);
  if (idx === -1) return null;

  const start = xmlText.lastIndexOf('<object', idx);
  if (start === -1) return null;
  const end = xmlText.indexOf('</object>', idx);
  if (end === -1) {
    // Pode ser tag auto-fechada <object ... />
    const selfClose = xmlText.indexOf('/>', idx);
    if (selfClose !== -1 && selfClose < idx + 200) {
      return xmlText.substring(start, selfClose + 2);
    }
    return null;
  }
  return xmlText.substring(start, end + 9);
}

/**
 * Lê malha geométrica 3D contida em arquivos 3MF de forma exata, rápida e com suporte à mesa selecionada.
 * - Isola cada objeto/malha em seu próprio escopo de índices de vértices (eliminando distorções de "rocha").
 * - Aplica matrizes afins 4x3 de posicionamento, rotação e escala nos componentes da mesa.
 * - Filtra os modelos pertencentes exclusivamente à mesa (plate) selecionada.
 * - Quando o 3MF traz as cores dos filamentos, a geometria sai com o atributo `color` (cores originais e pintura).
 */
export async function parse3MFGeometry(input, targetPlateId = null) {
  const zip = (input && input.file) ? input : await JSZip.loadAsync(input);
  const modelFile = zip.file('3D/3dmodel.model') || 
                    zip.file(/^3D[\\\/].*\.model$/i)[0] ||
                    zip.file(/\.model$/i)[0];

  if (!modelFile) {
    throw new Error('Nenhum modelo 3D encontrado dentro do arquivo 3MF');
  }

  // 1. Verificar se há mapeamento de mesas em Metadata/model_settings.config ou plate_N.json
  const targetItemIds = new Set();
  if (targetPlateId !== null && targetPlateId !== undefined) {
    const settingsFile = zip.file('Metadata/model_settings.config') || 
                         zip.file(/^Metadata[\\\/]model_settings\.config$/i)[0];
    if (settingsFile) {
      try {
        const settingsXml = await settingsFile.async('string');
        // Buscar blocos <plate>...</plate> com regex compatível e seguro em JavaScript
        const plateBlocks = settingsXml.match(/<plate\b[\s\S]*?<\/plate>/gi) || [];
        for (const plateBlock of plateBlocks) {
          const idMatch = plateBlock.match(/<metadata\s+[^>]*?key=["']plater_id["']\s+[^>]*?value=["'](\d+)["']/i) ||
                          plateBlock.match(/<metadata\s+[^>]*?value=["'](\d+)["']\s+[^>]*?key=["']plater_id["']/i);
          if (idMatch && parseInt(idMatch[1], 10) === parseInt(targetPlateId, 10)) {
            const itemRegex = /<metadata\s+[^>]*?key=["']object_id["']\s+[^>]*?value=["'](\d+)["']/gi;
            let m;
            while ((m = itemRegex.exec(plateBlock)) !== null) {
              targetItemIds.add(m[1]);
            }
            const itemRegexRev = /<metadata\s+[^>]*?value=["'](\d+)["']\s+[^>]*?key=["']object_id["']/gi;
            while ((m = itemRegexRev.exec(plateBlock)) !== null) {
              targetItemIds.add(m[1]);
            }
            break;
          }
        }
      } catch (e) {
        console.warn('Erro ao ler model_settings.config para a mesa:', e);
      }
    }

    // Fallback para Metadata/plate_N.json
    if (targetItemIds.size === 0) {
      const plateJsonFile = zip.file(`Metadata/plate_${targetPlateId}.json`) ||
                            zip.file(new RegExp(`Metadata[\\\\\\/]plate_${targetPlateId}\\.json$`, 'i'))?.[0];
      if (plateJsonFile) {
        try {
          const jsonText = await plateJsonFile.async('string');
          const pJson = JSON.parse(jsonText);
          if (Array.isArray(pJson.bbox_objects)) {
            pJson.bbox_objects.forEach(o => {
              if (o && o.id !== undefined) targetItemIds.add(String(o.id));
            });
          }
        } catch (e) {
          console.warn(`Erro ao ler plate_${targetPlateId}.json:`, e);
        }
      }
    }
  }

  const xmlText = await modelFile.async('string');

  // 2. Extrair os itens da seção <build>
  const buildItems = [];
  const buildStart = xmlText.indexOf('<build');
  const buildEnd = xmlText.indexOf('</build>', buildStart);

  if (buildStart !== -1 && buildEnd !== -1) {
    const buildXml = xmlText.substring(buildStart, buildEnd + 8);
    const itemRegex = /<item\s+[^>]*?objectid=["'](\d+)["'](?:\s+[^>]*?transform=["']([^"']+)["'])?[^>]*?>/gi;
    let bMatch;
    while ((bMatch = itemRegex.exec(buildXml)) !== null) {
      const objId = bMatch[1];
      const transformStr = bMatch[2] || '';
      
      // Se tivermos filtro de mesa e este item não estiver nela, ignorar
      if (targetItemIds.size > 0 && !targetItemIds.has(objId)) {
        continue;
      }

      buildItems.push({
        objId,
        matrix: parse3MFMatrix(transformStr)
      });
    }
  }

  // Se nenhum item foi encontrado em <build> (ou formato diferente), pegar objetos com malha direta
  if (buildItems.length === 0) {
    const objRegex = /<object\s+[^>]*?id=["'](\d+)["'][^>]*?>/gi;
    let oMatch;
    while ((oMatch = objRegex.exec(xmlText)) !== null) {
      buildItems.push({
        objId: oMatch[1],
        matrix: parse3MFMatrix('')
      });
    }
  }

  // 3. Resolver componentes e montar lista de instâncias com matriz combinada
  const instances = []; // Array de { filePath, meshId, matrix }
  for (const item of buildItems) {
    const snippet = extractObjectSnippet(xmlText, item.objId);
    if (!snippet) continue;

    if (snippet.includes('<component')) {
      const compRegex = /<component\b([^>]*?)\/?>/gi;
      let cMatch;
      let foundComp = false;
      while ((cMatch = compRegex.exec(snippet)) !== null) {
        foundComp = true;
        const attrs = cMatch[1];
        const objIdMatch = attrs.match(/objectid=["'](\d+)["']/i);
        if (!objIdMatch) continue;
        const compObjId = objIdMatch[1];

        // Suporte a arquivos externos de modelo (Extensão de Produção 3MF: p:path="/3D/Objects/object_X.model")
        const pathMatch = attrs.match(/(?:p:)?path=["']([^"']+)["']/i);
        const compFilePath = pathMatch ? pathMatch[1].replace(/^\//, '') : '3D/3dmodel.model';

        const transformMatch = attrs.match(/transform=["']([^"']+)["']/i);
        const compMatrix = parse3MFMatrix(transformMatch ? transformMatch[1] : '');
        const combined = multiply3MFMatrices(item.matrix, compMatrix);

        instances.push({
          filePath: compFilePath,
          objId: item.objId,
          meshId: compObjId,
          matrix: combined
        });
      }
      if (!foundComp) {
        instances.push({ filePath: '3D/3dmodel.model', objId: item.objId, meshId: item.objId, matrix: item.matrix });
      }
    } else {
      // Objeto contém malha direta
      instances.push({
        filePath: '3D/3dmodel.model',
        objId: item.objId,
        meshId: item.objId,
        matrix: item.matrix
      });
    }
  }

  if (instances.length === 0) {
    throw new Error('Nenhum elemento geométrico encontrado para esta mesa');
  }

  // 4. Carregar e fazer cache das malhas brutas requisitadas (suporta múltiplos arquivos .model)
  const fileTextCache = new Map();
  fileTextCache.set('3D/3dmodel.model', xmlText);

  async function getZipFileText(path) {
    const clean = (path || '3D/3dmodel.model').replace(/^\//, '');
    if (fileTextCache.has(clean)) return fileTextCache.get(clean);

    let f = zip.file(clean) || zip.file(clean.replace(/\//g, '\\'));

    if (!f) {
      const baseName = clean.split(/[\\\/]/).pop().toLowerCase();
      const suffixMatch = baseName.match(/_(\d+\.model)$/i);
      const suffix = suffixMatch ? suffixMatch[0].toLowerCase() : null;

      const fileNames = Object.keys(zip.files);
      const matchedKey = fileNames.find(k => {
        const kLower = k.toLowerCase();
        if (kLower.endsWith(baseName)) return true;
        if (suffix && kLower.endsWith(suffix)) return true;
        return false;
      });

      if (matchedKey) {
        f = zip.file(matchedKey);
      }
    }

    if (!f) return null;
    const txt = await f.async('string');
    fileTextCache.set(clean, txt);
    return txt;
  }

  let modelColors = null;
  try {
    modelColors = await readModelColors(zip);
  } catch (e) {
    console.warn('Erro ao ler as cores do 3MF:', e);
  }

  const meshCache = new Map(); // chave: `${filePath}#${meshId}`

  for (const inst of instances) {
    const cacheKey = `${inst.filePath}#${inst.meshId}`;
    if (meshCache.has(cacheKey)) continue;

    const targetXml = await getZipFileText(inst.filePath);
    if (!targetXml) {
      console.warn(`Arquivo de malha 3D ${inst.filePath} não encontrado no 3MF`);
      continue;
    }

    const snippet = extractObjectSnippet(targetXml, inst.meshId);
    if (!snippet) {
      console.warn(`Objeto ${inst.meshId} não encontrado no arquivo ${inst.filePath}`);
      continue;
    }

    const vX = [];
    const vY = [];
    const vZ = [];

    const vertexRegex = /<(?:\w+:)?vertex\s+[^>]*?x=["']([+-]?\d*(?:\.\d+)?(?:[eE][+-]?\d+)?)["'][^>]*?y=["']([+-]?\d*(?:\.\d+)?(?:[eE][+-]?\d+)?)["'][^>]*?z=["']([+-]?\d*(?:\.\d+)?(?:[eE][+-]?\d+)?)["'][^>]*?>/gi;
    let vMatch;
    while ((vMatch = vertexRegex.exec(snippet)) !== null) {
      vX.push(parseFloat(vMatch[1]));
      vY.push(parseFloat(vMatch[2]));
      vZ.push(parseFloat(vMatch[3]));
    }

    // Fallback de atributos fora de ordem
    if (vX.length === 0) {
      const genericVRegex = /<(?:\w+:)?vertex\b([^>]*?)\/?>/gi;
      while ((vMatch = genericVRegex.exec(snippet)) !== null) {
        const attrs = vMatch[1];
        const xm = attrs.match(/x=["']([+-]?\d*(?:\.\d+)?(?:[eE][+-]?\d+)?)["']/i);
        const ym = attrs.match(/y=["']([+-]?\d*(?:\.\d+)?(?:[eE][+-]?\d+)?)["']/i);
        const zm = attrs.match(/z=["']([+-]?\d*(?:\.\d+)?(?:[eE][+-]?\d+)?)["']/i);
        if (xm && ym && zm) {
          vX.push(parseFloat(xm[1]));
          vY.push(parseFloat(ym[1]));
          vZ.push(parseFloat(zm[1]));
        }
      }
    }

    const t1 = [];
    const t2 = [];
    const t3 = [];
    // Só os triângulos pintados no fatiador: índice -> pintura decodificada
    const paints = new Map();
    let extraTriangles = 0;
    const readPaint = (tag) => {
      const text = modelColors && paintOfTriangleTag(tag);
      const paint = text ? decodePaint(text) : null;
      if (paint === null) return;
      paints.set(t1.length - 1, paint);
      extraTriangles += countPaintLeaves(paint) - 1;
    };

    const triRegex = /<(?:\w+:)?triangle\s+[^>]*?v1=["'](\d+)["'][^>]*?v2=["'](\d+)["'][^>]*?v3=["'](\d+)["'][^>]*?>/gi;
    let tMatch;
    while ((tMatch = triRegex.exec(snippet)) !== null) {
      t1.push(parseInt(tMatch[1], 10));
      t2.push(parseInt(tMatch[2], 10));
      t3.push(parseInt(tMatch[3], 10));
      readPaint(tMatch[0]);
    }

    if (t1.length === 0) {
      const genericTriRegex = /<(?:\w+:)?triangle\b([^>]*?)\/?>/gi;
      while ((tMatch = genericTriRegex.exec(snippet)) !== null) {
        const attrs = tMatch[1];
        const m1 = attrs.match(/v1=["'](\d+)["']/i);
        const m2 = attrs.match(/v2=["'](\d+)["']/i);
        const m3 = attrs.match(/v3=["'](\d+)["']/i);
        if (m1 && m2 && m3) {
          t1.push(parseInt(m1[1], 10));
          t2.push(parseInt(m2[1], 10));
          t3.push(parseInt(m3[1], 10));
          readPaint(attrs);
        }
      }
    }

    meshCache.set(cacheKey, { vX, vY, vZ, t1, t2, t3, paints, extraTriangles });
  }

  // 5. Construir o buffer Three.js com todas as instâncias transformadas
  let totalTriangles = 0;
  let drawnTriangles = 0; // a pintura pode dividir um triângulo em vários
  for (const inst of instances) {
    const cacheKey = `${inst.filePath}#${inst.meshId}`;
    const meshData = meshCache.get(cacheKey);
    if (meshData) {
      totalTriangles += meshData.t1.length;
      drawnTriangles += meshData.t1.length + meshData.extraTriangles;
    }
  }

  if (totalTriangles === 0) {
    throw new Error('Nenhum triângulo 3D encontrado nos objetos desta mesa');
  }

  const positions = new Float32Array(drawnTriangles * 9);
  const colors = modelColors ? new Float32Array(drawnTriangles * 9) : null;
  const palette = modelColors ? modelColors.palette.map(hex => new THREE.Color(hex ? visibleColor(hex) : DEFAULT_MODEL_COLOR)) : [];
  let pIdx = 0;
  const pushTriangle = (filament, p1, p2, p3) => {
    if (colors) {
      const color = palette[filament - 1] || palette[0];
      for (let k = 0; k < 9; k += 3) color.toArray(colors, pIdx + k);
    }
    // No Three.js: X = tx, Y = tz (altura acima da mesa), Z = -ty (profundidade)
    for (const p of [p1, p2, p3]) {
      positions[pIdx++] = p[0]; positions[pIdx++] = p[2]; positions[pIdx++] = -p[1];
    }
  };
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  let volumeTotal = 0;

  for (const inst of instances) {
    const cacheKey = `${inst.filePath}#${inst.meshId}`;
    const meshData = meshCache.get(cacheKey);
    if (!meshData) continue;

    const { vX, vY, vZ, t1, t2, t3, paints } = meshData;
    const M = inst.matrix;
    const numTris = t1.length;

    for (let i = 0; i < numTris; i++) {
      const idx1 = t1[i];
      const idx2 = t2[i];
      const idx3 = t3[i];

      // Ponto 1
      const x1 = vX[idx1] || 0, y1 = vY[idx1] || 0, z1 = vZ[idx1] || 0;
      const tx1 = M[0]*x1 + M[3]*y1 + M[6]*z1 + M[9];
      const ty1 = M[1]*x1 + M[4]*y1 + M[7]*z1 + M[10];
      const tz1 = M[2]*x1 + M[5]*y1 + M[8]*z1 + M[11];

      // Ponto 2
      const x2 = vX[idx2] || 0, y2 = vY[idx2] || 0, z2 = vZ[idx2] || 0;
      const tx2 = M[0]*x2 + M[3]*y2 + M[6]*z2 + M[9];
      const ty2 = M[1]*x2 + M[4]*y2 + M[7]*z2 + M[10];
      const tz2 = M[2]*x2 + M[5]*y2 + M[8]*z2 + M[11];

      // Ponto 3
      const x3 = vX[idx3] || 0, y3 = vY[idx3] || 0, z3 = vZ[idx3] || 0;
      const tx3 = M[0]*x3 + M[3]*y3 + M[6]*z3 + M[9];
      const ty3 = M[1]*x3 + M[4]*y3 + M[7]*z3 + M[10];
      const tz3 = M[2]*x3 + M[5]*y3 + M[8]*z3 + M[11];

      const p1 = [tx1, ty1, tz1], p2 = [tx2, ty2, tz2], p3 = [tx3, ty3, tz3];
      const ownFilament = modelColors ? modelColors.filamentOf(inst.objId, inst.meshId, i) : 1;
      const paint = paints.get(i);
      if (paint === undefined) {
        pushTriangle(ownFilament, p1, p2, p3);
      } else {
        splitPaintedTriangle(paint, p1, p2, p3, (filament, a, b, c) => pushTriangle(filament || ownFilament, a, b, c));
      }

      // Limites em coordenadas da impressora
      if (tx1 < minX) minX = tx1; if (tx1 > maxX) maxX = tx1;
      if (tx2 < minX) minX = tx2; if (tx2 > maxX) maxX = tx2;
      if (tx3 < minX) minX = tx3; if (tx3 > maxX) maxX = tx3;

      if (ty1 < minY) minY = ty1; if (ty1 > maxY) maxY = ty1;
      if (ty2 < minY) minY = ty2; if (ty2 > maxY) maxY = ty2;
      if (ty3 < minY) minY = ty3; if (ty3 > maxY) maxY = ty3;

      if (tz1 < minZ) minZ = tz1; if (tz1 > maxZ) maxZ = tz1;
      if (tz2 < minZ) minZ = tz2; if (tz2 > maxZ) maxZ = tz2;
      if (tz3 < minZ) minZ = tz3; if (tz3 > maxZ) maxZ = tz3;

      // Volume aproximado
      const v = (tx1 * (ty2 * tz3 - ty3 * tz2) +
                 ty1 * (tz2 * tx3 - tx2 * tz3) +
                 tz1 * (tx2 * ty3 - ty2 * tx3)) / 6.0;
      volumeTotal += v;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (colors) geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.center();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();

  const dimensions = {
    x: isFinite(maxX - minX) ? Math.max(0, maxX - minX) : 0,
    y: isFinite(maxY - minY) ? Math.max(0, maxY - minY) : 0,
    z: isFinite(maxZ - minZ) ? Math.max(0, maxZ - minZ) : 0
  };

  const volumeCm3 = Math.abs(volumeTotal) / 1000.0;

  return {
    geometry,
    dimensions,
    volumeCm3,
    triangleCount: totalTriangles
  };
}

/**
 * Lê Metadata/slice_info.config (Bambu Studio / OrcaSlicer), que guarda por mesa
 * o tempo previsto (prediction, em segundos), o peso (weight, em gramas) e os
 * filamentos usados. Só existe com números quando o arquivo foi fatiado antes de salvar.
 * Retorna um Map: índice da mesa -> { prediction, weight, filamentTypes, filaments }
 */
export async function readSliceInfoPlates(zip) {
  const result = new Map();
  const file = zip.file('Metadata/slice_info.config') ||
               zip.file(/^Metadata[\\\/]slice_info\.config$/i)?.[0];
  if (!file) return result;
  try {
    const text = await file.async('string');
    const metaValue = (block, key) => {
      const m = block.match(new RegExp(`<metadata\\s+[^>]*?key=["']${key}["'][^>]*?value=["']([^"']*)["']`, 'i')) ||
                block.match(new RegExp(`<metadata\\s+[^>]*?value=["']([^"']*)["'][^>]*?key=["']${key}["']`, 'i'));
      return m ? m[1] : null;
    };
    const blocks = text.match(/<plate\b[\s\S]*?<\/plate>/gi) || [];
    blocks.forEach((block, i) => {
      const index = parseInt(metaValue(block, 'index'), 10) || (i + 1);
      const prediction = parseFloat(metaValue(block, 'prediction')) || 0;
      let weight = parseFloat(metaValue(block, 'weight')) || 0;
      const filamentTypes = [];
      const filaments = [];
      let usedSum = 0;
      for (const f of block.match(/<filament\b[^>]*>/gi) || []) {
        const type = (f.match(/\btype=["']([^"']+)["']/i) || [])[1];
        const used = parseFloat((f.match(/\bused_g=["']([\d.]+)["']/i) || [])[1]) || 0;
        const id = parseInt((f.match(/\bid=["'](\d+)["']/i) || [])[1], 10) || null;
        const color = (f.match(/\bcolor=["'](#[0-9a-f]{6,8})["']/i) || [])[1] || null;
        if (type && !filamentTypes.includes(type)) filamentTypes.push(type);
        filaments.push({ id, type: type || null, color, usedG: used });
        usedSum += used;
      }
      if (!weight && usedSum) weight = usedSum;
      if (prediction > 0 || weight > 0) {
        result.set(index, { prediction, weight, filamentTypes, filaments });
      }
    });
  } catch (e) {
    console.warn('Erro ao ler Metadata/slice_info.config:', e);
  }
  return result;
}

/**
 * Extrai todas as mesas de impressão (plates) contidas no arquivo 3MF
 */
export async function extract3MFPlates(zip) {
  const plates = [];
  
  // Buscar todas as imagens de mesa Metadata/plate_*.png ou arquivos de configuração
  const plateImages = zip.file(/^Metadata[\\\/]plate_\d+\.png$/i);
  const plateJsons = zip.file(/^Metadata[\\\/]plate_\d+\.json$/i);

  const plateIndices = new Set();
  for (const f of plateImages) {
    const match = f.name.match(/plate_(\d+)\.png$/i);
    if (match) plateIndices.add(parseInt(match[1], 10));
  }
  for (const f of plateJsons) {
    const match = f.name.match(/plate_(\d+)\.json$/i);
    if (match) plateIndices.add(parseInt(match[1], 10));
  }

  // Verificar se há plates listados em Metadata/model_settings.config
  const settingsFile = zip.file('Metadata/model_settings.config') ||
                       zip.file(/^Metadata[\\\/]model_settings\.config$/i)?.[0];
  if (settingsFile) {
    try {
      const configText = await settingsFile.async('string');
      const plateMatches = configText.match(/<metadata\s+[^>]*?key=["']plater_id["']\s+[^>]*?value=["'](\d+)["']/gi) ||
                           configText.match(/<metadata\s+[^>]*?value=["'](\d+)["']\s+[^>]*?key=["']plater_id["']/gi) || [];
      for (const pm of plateMatches) {
        const vm = pm.match(/value=["'](\d+)["']/i);
        if (vm) plateIndices.add(parseInt(vm[1], 10));
      }
    } catch (_) {}
  }

  const sliceInfo = await readSliceInfoPlates(zip);
  for (const idx of sliceInfo.keys()) plateIndices.add(idx);

  const sortedIndices = Array.from(plateIndices).sort((a, b) => a - b);

  for (const index of sortedIndices) {
    let name = `Mesa ${index}`;
    let printTimeFormatted = null;
    let printTimeSeconds = null;
    let filamentGrams = null;
    let filamentType = null;
    let imageUrl = null;

    // 1. Imagem da mesa de impressão com múltiplas tentativas de nome
    let imgFile = zip.file(`Metadata/plate_${index}.png`) ||
                  zip.file(new RegExp(`(^|[\\\/])Metadata[\\\/]plate_${index}\\.png$`, 'i'))?.[0];

    if (!imgFile) {
      imgFile = zip.file(`Metadata/top_${index}.png`) ||
                zip.file(new RegExp(`(^|[\\\/])Metadata[\\\/]top_${index}\\.png$`, 'i'))?.[0];
    }
    if (!imgFile) {
      imgFile = zip.file(`Metadata/pick_${index}.png`) ||
                zip.file(new RegExp(`(^|[\\\/])Metadata[\\\/]pick_${index}\\.png$`, 'i'))?.[0];
    }
    if (!imgFile) {
      imgFile = zip.file(`Metadata/plate_no_light_${index}.png`) ||
                zip.file(new RegExp(`(^|[\\\/])Metadata[\\\/]plate_no_light_${index}\\.png$`, 'i'))?.[0];
    }

    if (imgFile) {
      try {
        const b64 = await imgFile.async('base64');
        imageUrl = `data:image/png;base64,${b64}`;
      } catch (errImg) {
        console.warn(`Erro ao converter imagem da mesa ${index} para base64:`, errImg);
      }
    }

    // 2. Metadados específicos desta mesa (JSON do Bambu/Orca)
    const jsonFile = zip.file(`Metadata/plate_${index}.json`) ||
                     zip.file(new RegExp(`(^|[\\\/])Metadata[\\\/]plate_${index}\\.json$`, 'i'))?.[0];
    if (jsonFile) {
      try {
        const text = await jsonFile.async('string');
        const data = JSON.parse(text);
        if (data.name && data.name.trim()) name = data.name.trim();
        if (data.prediction > 0) {
          printTimeSeconds = Math.round(data.prediction);
          printTimeFormatted = formatSecondsToTime(printTimeSeconds);
        }
        if (data.weight > 0) {
          filamentGrams = parseFloat(data.weight.toFixed(1));
        }
        if (data.filament_type) {
          filamentType = Array.isArray(data.filament_type) ? data.filament_type[0] : data.filament_type;
        }
      } catch (e) {
        console.warn(`Erro ao ler Metadata/plate_${index}.json:`, e);
      }
    }

    // 3. Tempo e filamento gravados pelo fatiador em slice_info.config
    const sliced = sliceInfo.get(index);
    if (sliced) {
      if (!printTimeSeconds && sliced.prediction > 0) {
        printTimeSeconds = Math.round(sliced.prediction);
        printTimeFormatted = formatSecondsToTime(printTimeSeconds);
      }
      if (!filamentGrams && sliced.weight > 0) {
        filamentGrams = parseFloat(sliced.weight.toFixed(1));
      }
      if (!filamentType && sliced.filamentTypes.length) {
        filamentType = sliced.filamentTypes.join(' + ');
      }
    }

    plates.push({
      id: index,
      name,
      printTimeFormatted,
      printTimeSeconds,
      filamentGrams,
      filamentType: filamentType || 'PLA',
      imageUrl
    });
  }

  return plates;
}

/**
 * Extrai dados de fatiamento salvos no 3MF (tempo estimado, gramas de filamento, tipo de material)
 * Suporta Bambu Studio, OrcaSlicer, PrusaSlicer, SuperSlicer, Anycubic, etc.
 */
export async function extract3MFSlicerData(zip) {
  let printTimeSeconds = null;
  let printTimeFormatted = null;
  let filamentGrams = null;
  let filamentType = null;
  let filamentColor = null;
  let isSliced = false;

  // 1. Verificar arquivos JSON de fatiamento (Bambu Studio / OrcaSlicer)
  const plateJsonFiles = zip.file(/^Metadata[\\\/]plate_.*\.json$/i);
  if (plateJsonFiles.length > 0) {
    // Soma tempo e peso de todas as mesas (cada plate_N.json traz só a sua)
    let totalSeconds = 0, totalGrams = 0;
    const types = [];
    for (const file of plateJsonFiles) {
      try {
        const text = await file.async('string');
        const json = JSON.parse(text);

        // Tempo estimado (em segundos)
        const seconds = json.prediction > 0 ? json.prediction : (json.print_time > 0 ? json.print_time : 0);
        totalSeconds += seconds;

        // Peso do filamento (em gramas)
        const grams = json.weight > 0 ? json.weight : (json.filament_weight > 0 ? json.filament_weight : 0);
        totalGrams += grams;

        // Tipo de filamento
        const ft = json.filament_type;
        (Array.isArray(ft) ? ft : (ft ? [ft] : [])).forEach(t => { if (t && !types.includes(t)) types.push(t); });
        if (!filamentColor && json.filament_colors && json.filament_colors.length > 0) {
          filamentColor = json.filament_colors[0];
        }
      } catch (e) {
        console.warn('Erro ao ler JSON de fatiamento do 3MF:', e);
      }
    }
    if (totalSeconds > 0) printTimeSeconds = Math.round(totalSeconds);
    if (totalGrams > 0) filamentGrams = parseFloat(totalGrams.toFixed(1));
    if (types.length) filamentType = types.join(' + ');
    isSliced = totalSeconds > 0 || totalGrams > 0;
  }

  // 2. Bambu Studio / OrcaSlicer: slice_info.config traz tempo e peso por mesa (soma de todas)
  if (!isSliced) {
    const sliceInfo = await readSliceInfoPlates(zip);
    if (sliceInfo.size > 0) {
      let totalSeconds = 0, totalGrams = 0;
      const types = [];
      for (const info of sliceInfo.values()) {
        totalSeconds += info.prediction || 0;
        totalGrams += info.weight || 0;
        info.filamentTypes.forEach(t => { if (!types.includes(t)) types.push(t); });
      }
      if (totalSeconds > 0) printTimeSeconds = Math.round(totalSeconds);
      if (totalGrams > 0) filamentGrams = parseFloat(totalGrams.toFixed(1));
      if (types.length) filamentType = types.join(' + ');
      isSliced = totalSeconds > 0 || totalGrams > 0;
    }
  }

  // 3. Verificar arquivos de configuração ou gcode embutido (PrusaSlicer, SuperSlicer, Anycubic, etc.)
  if (!isSliced) {
    const configOrGcodeFiles = [
      ...zip.file(/^Metadata[\\\/].*\.gcode$/i),
      ...zip.file(/^Metadata[\\\/].*\.config$/i),
      ...zip.file(/^Metadata[\\\/].*\.ini$/i),
      ...zip.file(/^Metadata[\\\/]slice_info.*$/i)
    ];

    for (const file of configOrGcodeFiles) {
      try {
        const text = await file.async('string');

        // Procurar comentários de tempo estimado
        const timeMatch = text.match(/estimated[\s_]printing[\s_]time(?:\s*\(.*?\))?\s*=\s*([^\r\n;]+)/i) ||
                          text.match(/estimated_time\s*=\s*([^\r\n;]+)/i) ||
                          text.match(/print_time\s*=\s*([^\r\n;]+)/i);
        if (timeMatch) {
          const rawTime = timeMatch[1].trim();
          if (/^\d+$/.test(rawTime)) {
            printTimeSeconds = parseInt(rawTime, 10);
            isSliced = true;
          } else {
            printTimeFormatted = cleanTimeString(rawTime);
            isSliced = true;
          }
        }

        // Procurar consumo de filamento
        const weightMatch = text.match(/(?:total\s+)?filament[\s_]used\s*\[g\]\s*=\s*([\d.]+)/i) ||
                            text.match(/filament_weight\s*=\s*([\d.]+)/i) ||
                            text.match(/total_filament_weight\s*=\s*([\d.]+)/i);
        if (weightMatch) {
          filamentGrams = parseFloat(parseFloat(weightMatch[1]).toFixed(1));
          isSliced = true;
        }

        // Procurar tipo de material
        const matMatch = text.match(/filament_type\s*=\s*([^\r\n;,]+)/i);
        if (matMatch) {
          filamentType = matMatch[1].trim();
        }

        if (isSliced) break;
      } catch (e) {
        console.warn('Erro ao analisar arquivo de configuração do 3MF:', e);
      }
    }
  }

  if (printTimeSeconds && !printTimeFormatted) {
    printTimeFormatted = formatSecondsToTime(printTimeSeconds);
  }

  return {
    isSliced,
    printTimeFormatted,
    printTimeSeconds,
    filamentGrams,
    filamentType: filamentType || (isSliced ? 'PLA' : null),
    filamentColor
  };
}

function formatSecondsToTime(totalSeconds) {
  if (!totalSeconds || totalSeconds <= 0) return null;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);

  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${Math.max(1, minutes)} min`;
}

function cleanTimeString(timeStr) {
  if (!timeStr) return null;
  // Converte strings do Prusa ex: "1h 23m 45s" para "1h 23m"
  const hMatch = timeStr.match(/(\d+)\s*h/i);
  const mMatch = timeStr.match(/(\d+)\s*m/i);
  const sMatch = timeStr.match(/(\d+)\s*s/i);

  if (hMatch && mMatch) {
    return `${hMatch[1]}h ${mMatch[1]}m`;
  } else if (hMatch) {
    return `${hMatch[1]}h`;
  } else if (mMatch) {
    return `${mMatch[1]} min`;
  } else if (sMatch) {
    return `${sMatch[1]}s`;
  }
  return timeStr.trim();
}

/**
 * Localiza a foto oficialmente configurada como thumbnail do pacote 3MF.
 * 1. Prioriza o relacionamento oficial do 3MF (_rels/.rels -> http://.../relationships/metadata/thumbnail)
 * 2. Em seguida, busca por thumbnail.png ou pick.png (foto de capa selecionada no Bambu Studio)
 * NUNCA seleciona fotos de mesa de impressão (plate_*.png).
 */
async function getConfigured3MFThumbnailFile(zip) {
  // 1. Verificar relacionamento oficial de thumbnail no OPC (_rels/.rels ou */_rels/*.rels)
  const relsCandidates = [
    zip.file('_rels/.rels'),
    ...zip.file(/^.*_rels\/.*\.rels$/i)
  ].filter(Boolean);

  for (const relsFile of relsCandidates) {
    try {
      const relsXml = await relsFile.async('string');
      // Procura Relationship com Type=".../relationships/metadata/thumbnail"
      const match = relsXml.match(/Type=["'][^"']*\/relationships\/metadata\/thumbnail["'][^>]*Target=["']([^"']+)["']/i) ||
                    relsXml.match(/Target=["']([^"']+)["'][^>]*Type=["'][^"']*\/relationships\/metadata\/thumbnail["']/i);

      if (match && match[1]) {
        let target = match[1].trim().replace(/^\/+/, ''); // remove barras iniciais
        // Tentar encontrar o arquivo direto
        let file = zip.file(target);
        if (!file) {
          // Tentar case-insensitive
          const regex = new RegExp(`^${escapeRegex(target)}$`, 'i');
          const found = zip.file(regex);
          if (found && found.length > 0) file = found[0];
        }
        if (file) {
          return file;
        }
      }
    } catch (e) {
      console.warn('Erro ao ler arquivo .rels do 3MF:', e);
    }
  }

  // 2. Ordem de prioridade estrita para thumbnails reais do modelo/projeto
  // (NUNCA plate_*.png ou imagens soltas de fatiamento de mesa)
  const priorityPatterns = [
    /^Metadata\/thumbnail\.(png|jpg|jpeg|webp)$/i,
    /^thumbnail\.(png|jpg|jpeg|webp)$/i,
    /^Metadata\/pick\.(png|jpg|jpeg|webp)$/i,           // Foto de capa selecionada pelo usuário no Bambu Studio
    /^Metadata\/cover\.(png|jpg|jpeg|webp)$/i,          // Imagem de capa
    /^Metadata\/project_preview\.(png|jpg|jpeg|webp)$/i,
    /^Metadata\/preview\.(png|jpg|jpeg|webp)$/i
  ];

  for (const pattern of priorityPatterns) {
    const matched = zip.file(pattern);
    if (matched && matched.length > 0) {
      return matched[0];
    }
  }

  return null;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Extrai todas as opções de foto de capa disponíveis dentro de um arquivo 3MF:
 * - Capa padrão configurada no pacote (_rels / Metadata/thumbnail.png)
 * - Miniaturas de cada mesa de impressão (Metadata/plate_1.png, plate_2.png, ...)
 * - Fotos do modelo/autor em Auxiliaries/ (Model Pictures, Profile Pictures, etc.)
 * Remove imagens duplicadas byte a byte e ignora máscaras técnicas do fatiador (pick_N, plate_no_light_N).
 */
export async function extract3MFCoverOptions(arrayBuffer, model = null) {
  const zip = (arrayBuffer && arrayBuffer.file) ? arrayBuffer : await JSZip.loadAsync(arrayBuffer);
  const options = [];
  const seenFingerprints = new Set();
  const seenPaths = new Set();

  const entryToData = async (entry) => {
    if (!entry) return null;
    try {
      const b64 = await entry.async('base64');
      if (!b64 || b64.length < 32) return null;
      const ext = (entry.name.split('.').pop() || '').toLowerCase();
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      const fp = `${b64.length}:${b64.slice(0, 64)}:${b64.slice(-64)}`;
      return {
        imageUrl: `data:${mime};base64,${b64}`,
        fp,
        normPath: entry.name.replace(/\\/g, '/')
      };
    } catch (_) {
      return null;
    }
  };

  // 1. Capa padrão oficial do 3MF
  const defaultThumb = await getConfigured3MFThumbnailFile(zip);
  if (defaultThumb) {
    const d = await entryToData(defaultThumb);
    if (d) {
      seenFingerprints.add(d.fp);
      seenPaths.add(d.normPath.toLowerCase());
      options.push({
        id: 'auto',
        kind: 'default',
        label: 'Capa padrão',
        sublabel: 'Miniatura do 3MF',
        title: 'Capa padrão do arquivo 3MF',
        dataUrl: d.imageUrl,
        imageUrl: d.imageUrl
      });
    }
  }

  // 2. Fotos do autor / anexos (Auxiliaries/ e capas extras em Metadata/, sem as mesas de impressão)
  const primaryPhotos = [];
  const fallbackThumbPhotos = [];

  zip.forEach((relPath, entry) => {
    if (entry.dir) return;
    const norm = relPath.replace(/\\/g, '/');
    const lower = norm.toLowerCase();
    if (seenPaths.has(lower)) return;
    if (!/\.(png|jpg|jpeg|webp)$/i.test(norm)) return;

    // Ignorar miniaturas de mesas e máscaras técnicas do fatiador
    if (/^metadata\/(plate_\d+|top_\d+|pick_\d+|plate_no_light_\d+|plate_\d+_small|top_\d+_small)\./i.test(norm)) {
      return;
    }

    const parts = norm.split('/');
    const fileName = parts[parts.length - 1] || '';
    if (!fileName || fileName.startsWith('.')) return;

    const isHiddenDir = parts.some(p => p.startsWith('.'));
    if (isHiddenDir) {
      fallbackThumbPhotos.push({ norm, fileName, entry });
    } else {
      const rank = /^auxiliaries\/model pictures\//i.test(norm) ? 0
        : /^auxiliaries\/profile pictures\//i.test(norm) ? 1
        : /^auxiliaries\//i.test(norm) ? 2
        : 3;
      primaryPhotos.push({ norm, fileName, entry, rank });
    }
  });

  primaryPhotos.sort((a, b) => a.rank - b.rank || a.norm.localeCompare(b.norm, undefined, { numeric: true }));
  fallbackThumbPhotos.sort((a, b) => a.norm.localeCompare(b.norm, undefined, { numeric: true }));

  const loadedBaseNames = new Set();
  const baseKey = (name) => name.replace(/\.[^.]+$/, '').toLowerCase();

  let photoCounter = 1;
  for (const item of primaryPhotos) {
    if (options.length >= 24) break;
    const d = await entryToData(item.entry);
    if (!d || seenFingerprints.has(d.fp)) continue;
    seenFingerprints.add(d.fp);
    loadedBaseNames.add(baseKey(item.fileName));

    options.push({
      id: `zip:${item.norm}`,
      kind: 'photo',
      label: `Foto ${photoCounter++}`,
      sublabel: item.fileName,
      title: item.fileName,
      dataUrl: d.imageUrl,
      imageUrl: d.imageUrl
    });
  }

  for (const item of fallbackThumbPhotos) {
    if (options.length >= 24) break;
    if (loadedBaseNames.has(baseKey(item.fileName))) continue;
    const d = await entryToData(item.entry);
    if (!d || seenFingerprints.has(d.fp)) continue;
    seenFingerprints.add(d.fp);

    options.push({
      id: `zip:${item.norm}`,
      kind: 'photo',
      label: `Foto ${photoCounter++}`,
      sublabel: item.fileName,
      title: item.fileName,
      dataUrl: d.imageUrl,
      imageUrl: d.imageUrl
    });
  }

  // 3. Fotos remotas do autor (MakerOnline) quando não há Auxiliaries embutidos no 3MF
  if (model && model.extras && Array.isArray(model.extras.attachments)) {
    for (const att of model.extras.attachments) {
      if (options.length >= 24) break;
      if (!att || att.kind !== 'image') continue;
      const remoteUrl = att.remoteUrl || (/^https?:\/\//i.test(att.path) ? att.path : null);
      if (!remoteUrl || seenPaths.has(remoteUrl)) continue;
      seenPaths.add(remoteUrl);
      options.push({
        id: `mo:${remoteUrl}`,
        kind: 'photo',
        label: `Foto ${photoCounter++}`,
        sublabel: 'MakerOnline',
        title: att.name || 'Foto do modelo (MakerOnline)',
        dataUrl: remoteUrl,
        imageUrl: remoteUrl
      });
    }
  }

  return options;
}


