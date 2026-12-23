import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { visibleColor, parseObjectFilaments, readModelColors } from '../threemf-colors.js';
import { decodePaint, countPaintLeaves, splitPaintedTriangle, paintOfTriangleTag } from '../threemf-paint.js';
import { extract3MFExtras } from '../threemf-extras.js';

test('Triângulo pintado inteiro: o texto vira o número do filamento', () => {
  assert.equal(decodePaint('4'), 1);
  assert.equal(decodePaint('8'), 2);
  assert.equal(decodePaint('0C'), 3);
  assert.equal(decodePaint('1C'), 4);
  assert.equal(decodePaint('0FC'), 18);
});

test('Pintura cortada ou inválida é ignorada', () => {
  assert.equal(decodePaint('C'), null);
  assert.equal(decodePaint('43'), null);
  assert.equal(decodePaint('zz'), null);
});

test('Triângulo dividido: os pedaços cobrem a área toda, sem inverter', () => {
  const area = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  // Último dígito: lados divididos (1 a 3) + lado especial; o primeiro pedaço é o primeiro dígito
  for (const text of ['481', '485', '489', '4802', '4806', '480A', '48043']) {
    const node = decodePaint(text);
    const areas = [];
    splitPaintedTriangle(node, [0, 0, 0], [4, 0, 0], [0, 4, 0], (_, a, b, c) => areas.push(area(a, b, c)));
    assert.equal(areas.length, countPaintLeaves(node), text);
    assert.ok(areas.every(v => v > 0), text);
    assert.equal(areas.reduce((s, v) => s + v, 0), 8, text);
  }
});

test('Os pedaços são lidos do último para o primeiro', () => {
  assert.deepEqual(decodePaint('481'), { sides: 1, special: 0, children: [1, 2] });
});

test('Acha a pintura na tag do triângulo', () => {
  assert.equal(paintOfTriangleTag('<triangle v1="0" v2="1" v3="2" paint_color="0C"/>'), '0C');
  assert.equal(paintOfTriangleTag('<triangle v1="0" v2="1" v3="2" slic3rpe:mmu_segmentation="8"/>'), '8');
  assert.equal(paintOfTriangleTag('<triangle v1="0" v2="1" v3="2" paint_supports="4"/>'), null);
});

test('Filamento por objeto, por parte (Bambu/Orca) e por faixa (Prusa)', () => {
  const bambu = parseObjectFilaments('<object id="2"><metadata key="extruder" value="2"/><part id="1"><metadata key="name" value="a"/></part><part id="3"><metadata key="extruder" value="4"/></part></object>');
  assert.equal(bambu.get('2').filament, 2);
  assert.equal(bambu.get('2').parts.get('3'), 4);
  assert.equal(bambu.get('2').parts.has('1'), false);
  const prusa = parseObjectFilaments('<object id="1"><metadata type="object" key="extruder" value="1"/><volume firstid="0" lastid="9"><metadata type="volume" key="extruder" value="3"/></volume></object>');
  assert.deepEqual(prusa.get('1').ranges, [{ first: 0, last: 9, filament: 3 }]);
});

test('Cores do pacote; sem cores de filamento, devolve null', async () => {
  const zip = new JSZip();
  assert.equal(await readModelColors(zip), null);
  zip.file('Metadata/project_settings.config', JSON.stringify({ filament_colour: ['#FFFFFF', '#DE4343FF'] }));
  zip.file('Metadata/model_settings.config', '<object id="2"><metadata key="extruder" value="2"/></object>');
  const colors = await readModelColors(zip);
  assert.deepEqual(colors.palette, ['#ffffff', '#de4343']);
  assert.equal(colors.filamentOf('2', '1', 0), 2);
  assert.equal(colors.filamentOf('9', '1', 0), 1);
});

test('Só o quase preto é clareado; as outras cores ficam iguais', () => {
  assert.equal(visibleColor('#000000'), '#2c2c2c');
  assert.equal(visibleColor('#de4343'), '#de4343');
  assert.equal(visibleColor('#ffffff'), '#ffffff');
});

test('A lista de Filamentos e as cores da Mesa incluem a pintura, só da Mesa certa', async () => {
  const zip = new JSZip();
  const tri = (paint) => `<triangle v1="0" v2="1" v3="2"${paint ? ` paint_color="${paint}"` : ''}/>`;
  zip.file('3D/3dmodel.model', '<model><resources><object id="2"><components><component p:path="/3D/Objects/a.model" objectid="1"/></components></object><object id="4"><components><component p:path="/3D/Objects/a.model" objectid="3"/></components></object></resources></model>');
  // Malha grande o bastante para ser lida em vários pedaços
  zip.file('3D/Objects/a.model', `<model><resources><object id="1"><mesh>${tri().repeat(5000)}${tri('0C')}</mesh></object><object id="3"><mesh>${tri().repeat(5000)}${tri('481')}</mesh></object></resources></model>`, { compression: 'DEFLATE' });
  zip.file('Metadata/project_settings.config', JSON.stringify({ filament_colour: ['#FFFFFF', '#000000', '#DE4343', '#00FF00'], filament_type: ['PLA', 'PLA', 'PLA', 'PLA'] }));
  const plate = (id, obj) => `<plate><metadata key="plater_id" value="${id}"/><model_instance><metadata key="object_id" value="${obj}"/></model_instance></plate>`;
  zip.file('Metadata/model_settings.config', `<object id="2"><metadata key="extruder" value="2"/></object><object id="4"><metadata key="extruder" value="2"/></object>${plate(1, 2)}${plate(2, 4)}`);
  const packed = await JSZip.loadAsync(await zip.generateAsync({ type: 'uint8array' }));

  const plates = [{ id: 1 }, { id: 2 }];
  const extras = await extract3MFExtras(packed, plates);
  assert.deepEqual(plates[0].colors, ['#000000', '#de4343']);
  assert.deepEqual(plates[1].colors, ['#ffffff', '#000000']);
  assert.deepEqual(extras.filaments.map(f => f.color), ['#ffffff', '#000000', '#de4343']);
});
