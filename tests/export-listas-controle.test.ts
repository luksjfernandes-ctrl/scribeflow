// Exportação: caracteres de controle não podem corromper o DOCX, e listas
// mantêm o número inicial, o aninhamento e a formatação em todos os formatos.
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import JSZip from 'jszip'
import { Packer } from 'docx'
import { parseHtml } from '../src/export/html.ts'
import type { Manuscript } from '../src/export/compile.ts'
import { buildDocx } from '../src/export/docx.ts'
import { buildPdfDefinition } from '../src/export/pdf.ts'
import { renderRtf, renderTxt } from '../src/export/text.ts'

const manuscrito = (html: string, title = 'Capítulo'): Manuscript =>
  ({ title: 'Livro', items: [{ id: '1', kind: 'chapter', title, depth: 0, startsPage: true, epigraph: null, blocks: parseHtml(html) }] }) as unknown as Manuscript

const docxParte = async (ms: Manuscript, parte = 'word/document.xml') =>
  (await JSZip.loadAsync(await Packer.toBuffer(buildDocx(ms)))).file(parte)!.async('string')

// Proibidos pelo XML 1.0: qualquer um deles faz o Word recusar o arquivo.
const PROIBIDO = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/

test('caracteres de controle no texto e no título não chegam ao XML do DOCX', async () => {
  const ms = manuscrito('<p>linha um\u000Blinha dois &#1; fim &#xD800;</p><pre>a\u0007b</pre>', 'Título\u0002')
  const xml = await docxParte(ms)
  assert.doesNotMatch(xml, PROIBIDO)
  assert.match(xml, /linha um linha dois/)
  assert.match(xml, />Título</)
})

test('parseHtml: quebra manual do Word (U+000B) vira espaço; outros controles somem', () => {
  assert.deepEqual(parseHtml('<p>a\u000Bb\u0001c</p>'), [{ type: 'paragraph', runs: [{ text: 'a bc' }] }])
})

/** Formato (decimal, lowerLetter…) do nível 0 da numeração que o numId usa. */
const formatoDe = (numbering: string, numId: string) => {
  const abs = numbering.match(new RegExp(`<w:num w:numId="${numId}"[^>]*><w:abstractNumId w:val="(\\d+)"`))![1]
  const abstrato = numbering.match(new RegExp(`<w:abstractNum [^>]*w:abstractNumId="${abs}"[\\s\\S]*?</w:abstractNum>`))![0]
  return abstrato.match(/<w:lvl w:ilvl="0"[\s\S]*?<w:numFmt w:val="(\w+)"/)![1]
}

const LISTA_EM_3 = '<ol start="3"><li><p>três</p></li><li><p>quatro</p></li></ol>'

test('<ol start> mantém a numeração no TXT, RTF e PDF', () => {
  const ms = manuscrito(LISTA_EM_3)
  assert.match(renderTxt(ms), /3\. três\n4\. quatro/)
  const rtf = renderRtf(ms)
  assert.match(rtf, / 3\.\\tab tr/)
  assert.match(rtf, / 4\.\\tab quatro/)
  const ol = JSON.stringify(buildPdfDefinition(ms).content)
  assert.match(ol, /"ol":\[.*?\],"start":3/)
})

test('<ol start> mantém a numeração no DOCX', async () => {
  const numbering = await docxParte(manuscrito(LISTA_EM_3), 'word/numbering.xml')
  assert.match(numbering, /<w:start w:val="3"\/>/)
  // A lista comum continua começando em 1.
  const comum = await docxParte(manuscrito('<ol><li><p>um</p></li></ol>'), 'word/numbering.xml')
  assert.doesNotMatch(comum, /<w:start w:val="3"\/>/)
})

const ANINHADA = '<ol><li><p>um</p><ol><li><p>aninhado</p></li></ol><p>segundo parágrafo</p></li><li><p>dois</p></li></ol>'

test('DOCX: lista dentro de item desce um nível; parágrafo extra do item fica recuado', async () => {
  const xml = await docxParte(manuscrito(ANINHADA))
  const paragrafo = (texto: string) => xml.match(new RegExp(`<w:p>(?:(?!</w:p>).)*?${texto}(?:(?!</w:p>).)*?</w:p>`))![0]
  assert.match(paragrafo('>um<'), /<w:ilvl w:val="0"\/>/)
  // A aninhada usa o nível 0 de uma numeração própria, com letra e recuo maior.
  const numId = (texto: string) => paragrafo(texto).match(/<w:numId w:val="(\d+)"\/>/)![1]
  assert.notEqual(numId('aninhado'), numId('>um<'))
  assert.match(paragrafo('aninhado'), /<w:ilvl w:val="0"\/>/)
  const numbering = await docxParte(manuscrito(ANINHADA), 'word/numbering.xml')
  assert.equal(formatoDe(numbering, numId('aninhado')), 'lowerLetter')
  assert.equal(formatoDe(numbering, numId('>um<')), 'decimal')
  assert.match(paragrafo('segundo parágrafo'), /<w:ind w:left="\d+"/)
  assert.match(paragrafo('>dois<'), /<w:ilvl w:val="0"\/>/)
})

test('RTF: item de lista mantém negrito/itálico e a lista aninhada vai para a linha de baixo', () => {
  const rtf = renderRtf(manuscrito('<ul><li><p><strong>Negrito</strong> e <em>itálico</em></p><ul><li><p>filho</p></li></ul></li></ul>'))
  const linhas = rtf.split('\n').filter((l) => l.includes('\\fi-354'))
  assert.equal(linhas.length, 2)
  assert.match(linhas[0], /\\li709\\fi-354 \\u8226\?\\tab \{\\b Negrito\} e \{\\i it/)
  assert.match(linhas[1], /\\li1418\\fi-354 \\u8226\?\\tab filho/)
})

test('título do livro com caractere de controle não chega ao docProps/core.xml', async () => {
  const ms = { ...manuscrito('<p>x</p>'), title: 'Meu\u000BLivro\u0002' } as Manuscript
  const core = await docxParte(ms, 'docProps/core.xml')
  assert.doesNotMatch(core, PROIBIDO)
  assert.match(core, /Meu/)
})

test('<ol start>: só o atributo start de verdade, sem negativo e com teto', () => {
  const inicio = (html: string) => (parseHtml(html)[0] as { start?: number }).start ?? 1
  assert.equal(inicio('<ol data-start="7"><li><p>a</p></li></ol>'), 1)
  assert.equal(inicio('<ol x-start=3><li><p>a</p></li></ol>'), 1)
  assert.equal(inicio('<ol class="a" start="5"><li><p>a</p></li></ol>'), 5)
  assert.equal(inicio('<ol start="-2"><li><p>a</p></li></ol>'), 1)
  assert.equal(inicio('<ol start="99999999999"><li><p>a</p></li></ol>'), 1)
  assert.equal(inicio('<ol start="40000"><li><p>a</p></li></ol>'), 32767)
})

// Achados do /code-review do ramo de integração (22/11).
const docxXml = async (html: string) => ({
  doc: await docxParte(manuscrito(html)),
  numbering: await docxParte(manuscrito(html), 'word/numbering.xml'),
})

test('DOCX: <ol start> aninhado mantém o número inicial', async () => {
  const { doc, numbering } = await docxXml('<ol><li><p>A</p><ol start="5"><li><p>x</p></li><li><p>y</p></li></ol></li></ol>')
  const numX = doc.match(/<w:p>(?:(?!<\/w:p>).)*?>x<(?:(?!<\/w:p>).)*?<\/w:p>/)![0].match(/<w:numId w:val="(\d+)"\/>/)![1]
  // A instância concreta da lista aninhada reinicia o nível 0 em 5.
  const num = numbering.match(new RegExp(`<w:num w:numId="${numX}"[^>]*>(?:(?!</w:num>).)*</w:num>`))![0]
  assert.match(num, /<w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"\/>/)
  // e o parágrafo está nesse nível 0 (a lib só reinicia o nível 0).
  assert.match(doc.match(/<w:p>(?:(?!<\/w:p>).)*?>x<(?:(?!<\/w:p>).)*?<\/w:p>/)![0], /<w:ilvl w:val="0"\/>/)
})

test('DOCX: duas listas aninhadas seguidas começam cada uma do início', async () => {
  const { doc, numbering } = await docxXml('<ol><li><p>A</p><ol><li><p>x1</p></li><li><p>x2</p></li></ol></li><li><p>B</p><ol><li><p>y1</p></li></ol></li></ol>')
  const numDe = (t: string) => doc.match(new RegExp(`<w:p>(?:(?!</w:p>).)*?>${t}<(?:(?!</w:p>).)*?</w:p>`))![0].match(/<w:numId w:val="(\d+)"\/>/)![1]
  assert.notEqual(numDe('x1'), numDe('y1'))
  const num = numbering.match(new RegExp(`<w:num w:numId="${numDe('y1')}"[^>]*>(?:(?!</w:num>).)*</w:num>`))![0]
  assert.match(num, /<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"\/>/)
  assert.match(doc.match(/<w:p>(?:(?!<\/w:p>).)*?>y1<(?:(?!<\/w:p>).)*?<\/w:p>/)![0], /<w:ilvl w:val="0"\/>/)
})

test('DOCX: citação dentro de item fica recuada no item, e a lista dela desce um nível', async () => {
  const { doc, numbering } = await docxXml('<ol><li><p>A</p><blockquote><p>cit</p><ol><li><p>x</p></li></ol></blockquote></li></ol>')
  const par = (t: string) => doc.match(new RegExp(`<w:p>(?:(?!</w:p>).)*?>${t}<(?:(?!</w:p>).)*?</w:p>`))![0]
  const esquerda = (t: string) => Number(par(t).match(/<w:ind w:left="(\d+)"/)?.[1] ?? NaN)
  // Recuo do item (0,9 cm) mais o da citação (1,5 cm), em twips.
  assert.equal(esquerda('cit'), Math.round(2.4 * 567))
  // A lista da citação usa uma numeração de nível 1 (letra), não a de topo.
  const numX = par('x').match(/<w:numId w:val="(\d+)"\/>/)![1]
  const numA = par('A').match(/<w:numId w:val="(\d+)"\/>/)![1]
  assert.notEqual(numX, numA)
  // numId diferente toda lista já tem; o que prova o nível é o formato (letra, não algarismo).
  assert.equal(formatoDe(numbering, numX), 'lowerLetter')
  assert.equal(formatoDe(numbering, numA), 'decimal')
})
