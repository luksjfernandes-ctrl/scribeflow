// safeUrl: o link do marcador (Inspector) so pode ser http, https ou mailto,
// mas endereco digitado sem esquema nao pode sumir sem aviso.
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { linkDaReferencia, safeUrl } from '../src/utils/sanitize'

test('endereco com porta ou com ":" no caminho nao perde o link', () => {
  assert.equal(safeUrl('localhost:3000'), 'https://localhost:3000')
  assert.equal(safeUrl('exemplo.com:8080/notas'), 'https://exemplo.com:8080/notas')
  assert.equal(safeUrl('youtube.com/watch?v=abc&t=1:30'), 'https://youtube.com/watch?v=abc&t=1:30')
  assert.equal(safeUrl('www.ex.com/a?hora=10:00'), 'https://www.ex.com/a?hora=10:00')
})

test('o que ja funcionava continua igual', () => {
  assert.equal(safeUrl('https://exemplo.com/a'), 'https://exemplo.com/a')
  assert.equal(safeUrl('http://exemplo.com:8080'), 'http://exemplo.com:8080')
  assert.equal(safeUrl('mailto:autora@exemplo.com'), 'mailto:autora@exemplo.com')
  assert.equal(safeUrl('exemplo.com'), 'https://exemplo.com')
  assert.equal(safeUrl('  exemplo.com/x  '), 'https://exemplo.com/x')
  assert.equal(safeUrl(''), null)
  assert.equal(safeUrl('   '), null)
  assert.equal(safeUrl(undefined), null)
})

test('esquema perigoso continua barrado, em qualquer grafia', () => {
  for (const ruim of [
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'javascript:alert(1)//exemplo.com:80',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'blob:https://exemplo.com/uuid',
  ]) {
    const r = safeUrl(ruim)
    assert.ok(r === null || r.startsWith('https://'), `${JSON.stringify(ruim)} -> ${r}`)
    assert.ok(!/^\s*(javascript|data|vbscript|file|blob):/i.test(r ?? ''), ruim)
  }
})

test('endereco quebrado com esquema e usuario no lugar do host sao recusados', () => {
  for (const ruim of ['https://exemplo.com:99999', 'http://exemplo .com/x', 'https://[::1', 'http://', 'user.name:123@evil.com']) {
    assert.equal(safeUrl(ruim), null, ruim)
  }
})

test('host de um nome so com porta nao perde o link', () => {
  assert.equal(safeUrl('meusite:8080'), 'https://meusite:8080')
  assert.equal(safeUrl('intranet:80/x'), 'https://intranet:80/x')
})

test('esquema que nao e host continua recusado, mesmo parecendo nome:porta', () => {
  for (const t of ['tel:190', 'sms:190', 'javascript:1', 'TEL:190', 'skype:123', 'geo:12', 'urn:123', 'news:1', 'whatsapp:5511', 'facetime:123']) {
    assert.equal(safeUrl(t), null, t)
  }
})

test('nenhum resultado tem dois esquemas', () => {
  for (const t of ['localhost:3000', 'exemplo.com', 'https://exemplo.com:99999', 'http://', 'meusite:8080', 'javascript:1']) {
    const r = safeUrl(t) ?? ''
    assert.ok((r.match(/:\/\//g) ?? []).length <= 1, `${t} -> ${r}`)
  }
})

test('usuario e senha num link com esquema sao recusados (o host de verdade vem depois do @)', () => {
  for (const ruim of ['https://google.com@evil.com', 'http://user:senha@exemplo.com/x', 'https://:senha@exemplo.com']) {
    assert.equal(safeUrl(ruim), null, ruim)
  }
  assert.equal(safeUrl('mailto:autora@exemplo.com'), 'mailto:autora@exemplo.com')
  assert.equal(safeUrl('https://exemplo.com/@autora'), 'https://exemplo.com/@autora')
})

test('referencia nova: vazio fica sem link, recusado nao grava calado', () => {
  assert.deepEqual(linkDaReferencia(''), {})
  assert.deepEqual(linkDaReferencia('   '), {})
  assert.deepEqual(linkDaReferencia('exemplo.com'), { url: 'https://exemplo.com' })
  for (const ruim of ['https://exemplo.com:99999', 'fulano@exemplo.com', 'javascript:alert(1)', 'skype:123']) {
    assert.equal(linkDaReferencia(ruim), null, ruim)
  }
})
