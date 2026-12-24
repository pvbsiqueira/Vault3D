import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPixCode, crc16 } from '../pix-code.js';

const KEY = '123e4567-e12b-12d1-a456-426655440000';

test('CRC bate com o valor de referência do CRC-16/CCITT-FALSE', () => {
  assert.equal(crc16('123456789'), '29B1');
});

test('Gera o mesmo código do exemplo do manual do Banco Central', () => {
  assert.equal(
    buildPixCode({ key: KEY, name: 'Fulano de Tal', city: 'BRASILIA' }),
    '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D'
  );
});

test('Tira acentos e respeita o limite de nome e cidade', () => {
  const code = buildPixCode({ key: KEY, name: 'João da Conceição de Albuquerque', city: 'São José do Rio Preto' });
  assert.match(code, /5925Joao da Conceicao de Albu6015Sao Jose do Rio62/);
});

test('Sem chave não gera código', () => {
  assert.equal(buildPixCode({ key: ' ', name: 'A', city: 'B' }), '');
});
