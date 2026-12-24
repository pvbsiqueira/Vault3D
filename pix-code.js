/**
 * Monta o código "PIX copia e cola" (BR Code estático, sem valor definido) a partir de uma chave PIX.
 * O mesmo texto vira o QR Code. Formato: Manual de Padrões para Iniciação do Pix (Banco Central).
 */

/** Cada campo é: identificador + tamanho com 2 dígitos + valor */
function field(id, value) {
  return `${id}${String(value.length).padStart(2, '0')}${value}`;
}

/** Nome e cidade só aceitam caracteres simples: tira acentos e corta no limite */
function plain(text, max) {
  return String(text).normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim().slice(0, max).trim();
}

/** CRC-16/CCITT-FALSE: os 4 últimos caracteres, que o banco usa para conferir o código */
export function crc16(text) {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Devolve o copia e cola, ou '' quando ainda não há chave */
export function buildPixCode({ key, name, city }) {
  const pixKey = String(key || '').trim();
  if (!pixKey) return '';
  const body = [
    field('00', '01'),
    field('26', field('00', 'br.gov.bcb.pix') + field('01', pixKey)),
    field('52', '0000'),
    field('53', '986'),
    field('58', 'BR'),
    field('59', plain(name, 25)),
    field('60', plain(city, 15)),
    field('62', field('05', '***')),
    '6304'
  ].join('');
  return body + crc16(body);
}
