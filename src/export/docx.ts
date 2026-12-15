/**
 * DOCX do manuscrito com a lib `docx`, na mesma estrutura do PDF: folha de
 * rosto, Livro/Parte em página própria, capítulo em página nova com epígrafe,
 * corpo com a formatação do editor. Tudo por estilos nomeados, para quem abrir
 * no Word poder ajustar o livro inteiro mudando um estilo.
 *
 * O DOCX sai em A4 por padrão (para editar), com margens de livro: mancha de
 * ~13,4 cm, que dá ~70 caracteres por linha em Palatino 12. Pelo diálogo de
 * exportação dá para pedir 14 × 21 cm, com as margens do PDF.
 */
import {
  AlignmentType,
  Document,
  Footer,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  SectionType,
  TextRun,
  type ISectionOptions,
} from 'docx';
import JSZip from 'jszip';
import { blockText, stripControlChars, type Align, type Block, type Run } from './html';
import type { CompileItem, Epigraph, Manuscript } from './compile';

/**
 * Palatino, a mesma fonte do editor. A EB Garamond do PDF não vai no DOCX
 * porque quase ninguém a tem instalada (no Mac do Lucas o Pages caiu em Times).
 * Sem Palatino (Windows), o fontTable aponta Palatino Linotype e o panose de
 * uma romana, para o Word achar Palatino Linotype ou Book Antiqua.
 */
export const DOCX_FONT = 'Palatino';
export const DOCX_FONT_ALT = 'Palatino Linotype';

const CM = 567; // twips por centímetro
/** Centímetros em twips inteiros: o OOXML rejeita medida fracionária e o leitor descarta o parágrafo (alinhamento incluso). */
const cm = (n: number): number => Math.round(n * CM);
const PT = 2; // meios-pontos por ponto
const BODY_PT = 12;
/** Entrelinha 1,35 (em 240 avos de linha). */
const LINE = Math.round(240 * 1.35);
/** Recuo de primeira linha: 1,25em = 15 pt = 300 twips (≈ 0,53 cm). */
export const BOOK_INDENT = 1.25 * BODY_PT * 20;

export const STYLE = {
  body: 'Corpo',
  bodyFirst: 'CorpoPrimeiro',
  bookTitle: 'TituloLivro',
  partLabel: 'ParteRotulo',
  partTitle: 'ParteTitulo',
  chapter: 'Heading1',
  section: 'Heading2',
  epigraph: 'Epigrafe',
  attribution: 'EpigrafeAutor',
  quote: 'Citacao',
  rule: 'Separador',
} as const;

const ALIGN: Record<Align, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

/** Texto avulso (título, epígrafe) sem os caracteres de controle que corrompem o XML. */
const plainRun = (text: string) => new TextRun(stripControlChars(text));

const textRuns = (runs: Run[]): TextRun[] =>
  runs.flatMap((r) =>
    r.text.split('\n').map((part, i) =>
      new TextRun({
        text: part,
        ...(i > 0 ? { break: 1 } : {}),
        ...(r.bold ? { bold: true } : {}),
        ...(r.italic ? { italics: true } : {}),
        ...(r.underline ? { underline: {} } : {}),
        ...(r.strike ? { strike: true } : {}),
      }),
    ),
  );

interface BodyCtx {
  listCounter: { n: number };
  /** Numerações usadas, por referência: número inicial e nível de cada lista numerada. */
  numberings: Map<string, { start: number; level: number }>;
}

/** Recuo do texto de um item de lista no nível dado (igual ao da numeração). */
const listIndent = (level: number) => cm(0.9 + level * 0.7);
/**
 * Uma numeração por (número inicial, nível), e a lista usa sempre o nível 0
 * dela. A lib `docx` só reinicia e aplica o `start` no nível 0 de cada
 * instância (`createConcreteNumberingInstance`, docx 9.6.1): com a lista
 * aninhada no nível 1 de uma numeração comum, `<ol start="5">` dentro de um
 * item saía a., b., e uma lista aninhada podia continuar a contagem da anterior.
 * O formato (1., a., i.) e o recuo seguem o nível, então o visual é o mesmo.
 */
const numberRef = (start: number, level: number) => (start === 1 && level === 0 ? 'sf-numero' : `sf-numero-${start}-n${level}`);
const NUMBER_FORMAT = [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN] as const;

const HEADING_BY_LEVEL = [HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4] as const;

/**
 * `list`: parágrafo que leva o marcador. `inItem`: resto de um item de lista
 * (segundo parágrafo, lista aninhada), recuado no nível do item.
 */
const blocksToParagraphs = (blocks: Block[], ctx: BodyCtx, opts: { style: string; list?: { ref: string; instance: number; level: number }; inItem?: number }): Paragraph[] => {
  const out: Paragraph[] = [];
  let afterHeading = true;
  for (const b of blocks) {
    switch (b.type) {
      case 'paragraph': {
        // Centralizado e à direita não levam recuo de primeira linha (sairiam tortos).
        const centered = b.align === 'center' || b.align === 'right';
        const style = opts.list || opts.style !== STYLE.body ? opts.style : afterHeading || centered ? STYLE.bodyFirst : STYLE.body;
        out.push(new Paragraph({
          style,
          children: textRuns(b.runs),
          ...(b.align && !opts.list ? { alignment: ALIGN[b.align] } : {}),
          ...(opts.list ? { numbering: { reference: opts.list.ref, instance: opts.list.instance, level: opts.list.level } } : {}),
          // Citação dentro de item: o recuo da citação soma ao do item.
          ...(!opts.list && opts.inItem !== undefined
            ? { indent: opts.style === STYLE.quote ? { left: listIndent(opts.inItem) + cm(1.5), right: cm(1), firstLine: 0 } : { left: listIndent(opts.inItem), firstLine: 0 } }
            : {}),
        }));
        afterHeading = b.runs.length === 0;
        break;
      }
      case 'heading':
        out.push(new Paragraph({ heading: HEADING_BY_LEVEL[b.level - 1], children: textRuns(b.runs), ...(b.align ? { alignment: ALIGN[b.align] } : {}) }));
        afterHeading = true;
        break;
      case 'list': {
        const instance = ++ctx.listCounter.n;
        // Lista dentro de item de lista desce um nível (a, b, c…; i, ii, iii…).
        const level = opts.inItem !== undefined ? Math.min(opts.inItem + 1, 2) : 0;
        const start = b.start ?? 1;
        const ref = b.ordered ? numberRef(start, level) : 'sf-marcador';
        if (b.ordered) ctx.numberings.set(ref, { start, level });
        // Numerada: sempre o nível 0 da sua numeração (ver numberRef). Marcador não conta, fica no nível.
        const numLevel = b.ordered ? 0 : level;
        for (const item of b.items) {
          // Só o primeiro parágrafo do item leva o marcador; o resto fica recuado.
          const [first, ...rest] = item;
          if (first) out.push(...blocksToParagraphs([first], ctx, { style: STYLE.bodyFirst, list: { ref, instance, level: numLevel }, inItem: level }));
          if (rest.length) out.push(...blocksToParagraphs(rest, ctx, { style: STYLE.bodyFirst, inItem: level }));
        }
        afterHeading = true;
        break;
      }
      case 'blockquote':
        // Dentro de item de lista, a citação segue recuada no item e a lista dela desce um nível.
        out.push(...blocksToParagraphs(b.children, ctx, { style: STYLE.quote, inItem: opts.inItem }));
        afterHeading = true;
        break;
      case 'rule':
        out.push(new Paragraph({ style: STYLE.rule, children: [new TextRun('* * *')] }));
        afterHeading = true;
        break;
    }
  }
  return out;
};

/** Espaço entre a epígrafe e o corpo. */
const EPIGRAPH_AFTER = cm(1.1);

const epigraphParagraphs = (e: Epigraph): Paragraph[] =>
  e.lines.map((line, i) => {
    const last = i === e.lines.length - 1;
    if (line.kind === 'attribution') {
      // A atribuição já traz o espaço até o corpo; no meio da epígrafe, não.
      return new Paragraph({ style: STYLE.attribution, ...(last ? {} : { spacing: { after: 0 } }), children: [plainRun(line.display)] });
    }
    return new Paragraph({
      style: STYLE.epigraph,
      children: line.kind === 'blank' ? [] : [plainRun(line.display)],
      // Termina em citação: o espaço até o corpo fica na última linha.
      ...(last ? { spacing: { after: EPIGRAPH_AFTER } } : {}),
    });
  });

const numberedFooter = () =>
  new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 10 * PT })] })] });

const emptyFooter = () => new Footer({ children: [new Paragraph({ children: [] })] });

/** Tamanho da página: 'a4' (padrão do DOCX) ou '14x21' (o do PDF, com as mesmas margens). */
export type PageSizeId = '14x21' | 'a4';

interface Geometry {
  page: { size: { width: number; height: number }; margin: { top: number; bottom: number; left: number; right: number; footer: number } };
  /** Altura útil da página, em twips. */
  contentHeight: number;
  /** Espaço antes do título de capítulo, para o topo dele ficar a ~1/3 da página. */
  chapterBefore: number;
  /** Recuo da epígrafe à esquerda. */
  epigraphIndent: number;
}

const geometry = (size: PageSizeId = 'a4'): Geometry => {
  const [w, h, top, bottom, side, footer, epigraph] = size === '14x21' ? [14, 21, 1.8, 2.2, 1.9, 1, 3.5] : [21, 29.7, 3, 3, 3.8, 1.5, 5];
  const page = { size: { width: cm(w), height: cm(h) }, margin: { top: cm(top), bottom: cm(bottom), left: cm(side), right: cm(side), footer: cm(footer) } };
  return { page, contentHeight: page.size.height - page.margin.top - page.margin.bottom, chapterBefore: cm(h / 3 - top), epigraphIndent: cm(epigraph) };
};
/** Altura de uma linha em twips: corpo × 1,2 (entrelinha simples da Palatino) × fator de entrelinha. */
const lineTw = (sizePt: number, factor = LINE / 240) => sizePt * 1.2 * factor * 20;
/** Linhas que um texto ocupa, estimando a largura média do caractere em ~0,45em. */
const wrappedLines = (text: string, sizePt: number, widthTw: number) =>
  Math.max(1, Math.ceil((text.length * sizePt * 0.45 * 20) / widthTw));

/**
 * Espaço antes do primeiro parágrafo para centralizar o bloco na vertical.
 * O `w:vAlign` de seção seria o jeito do Word, mas o LibreOffice e o Pages o
 * ignoram; espaço antes funciona em todos. A altura é estimada (±1 linha).
 */
const centeredBefore = (geo: Geometry, blockTw: number) => Math.max(0, Math.round((geo.contentHeight - blockTw) / 2));

const partBlockHeight = (item: CompileItem, geo: Geometry): number => {
  const width = geo.page.size.width - geo.page.margin.left - geo.page.margin.right;
  let h = 0;
  if (item.label) h += lineTw(12) + cm(0.3);
  h += wrappedLines(item.name || item.title, 28, width) * lineTw(28, 1) + cm(1.2);
  if (item.epigraph) {
    const epWidth = width - geo.epigraphIndent;
    for (const line of item.epigraph.lines) {
      h += line.kind === 'attribution' ? cm(0.2) + lineTw(10.5) : wrappedLines(line.display || ' ', 10.5, epWidth) * lineTw(10.5, 276 / 240);
    }
    h += EPIGRAPH_AFTER;
  }
  for (const b of item.blocks) h += wrappedLines(blockText(b), BODY_PT, width) * lineTw(BODY_PT);
  return h;
};

/**
 * Seções do Word, como no PDF: folha de rosto e cada Livro/Parte numa seção
 * própria, com o bloco centralizado na vertical e sem número; o corpo em seções
 * numeradas. A numeração continua corrida de uma seção para a outra.
 */
const newSection = (children: Paragraph[], kind: 'centered' | 'body', first: boolean, geo: Geometry): ISectionOptions => ({
  properties: {
    ...(first ? {} : { type: SectionType.NEXT_PAGE }),
    page: geo.page,
  },
  footers: { default: kind === 'centered' ? emptyFooter() : numberedFooter() },
  children,
});

/** `atSectionStart`: a seção já abre página nova; a quebra do capítulo geraria página em branco. */
const itemParagraphs = (item: CompileItem, ctx: BodyCtx, atSectionStart: boolean, geo: Geometry): Paragraph[] => {
  const out: Paragraph[] = [];
  const brk = !atSectionStart;
  if (item.kind === 'part') {
    // Bloco que ocupa quase a página toda (corpo longo) começa no alto, sem centralizar.
    const height = partBlockHeight(item, geo);
    const before = height < geo.contentHeight * 0.8 ? centeredBefore(geo, height) : 0;
    const top = before ? { spacing: { before } } : {};
    if (item.label) out.push(new Paragraph({ style: STYLE.partLabel, ...top, children: [plainRun(item.label)] }));
    out.push(new Paragraph({ style: STYLE.partTitle, ...(item.label ? {} : top), children: [plainRun(item.name || item.title)] }));
  } else if (item.kind === 'chapter') {
    out.push(new Paragraph({ style: STYLE.chapter, pageBreakBefore: brk, children: [plainRun(item.title)] }));
  } else if (item.title) {
    out.push(new Paragraph({ style: STYLE.section, pageBreakBefore: item.startsPage && brk, children: [plainRun(item.title)] }));
  } else if (item.startsPage && brk) {
    out.push(new Paragraph({ pageBreakBefore: true, children: [] }));
  }
  if (item.epigraph) out.push(...epigraphParagraphs(item.epigraph));
  out.push(...blocksToParagraphs(item.blocks, ctx, { style: STYLE.body }));
  return out;
};

/**
 * 'book': recuo de primeira linha de 1,25em e nenhum espaço entre parágrafos
 * (o primeiro depois de título, cena ou separador usa CorpoPrimeiro, sem recuo).
 * 'blocks': sem recuo e com espaço depois de cada parágrafo.
 */
export type ParagraphStyle = 'book' | 'blocks';
export interface DocxOptions { paragraphStyle?: ParagraphStyle; pageSize?: PageSizeId }

export const buildDocx = (ms: Manuscript, options: DocxOptions = {}): Document => {
  const book = (options.paragraphStyle ?? 'book') === 'book';
  const bodyParagraph = book
    ? { alignment: AlignmentType.JUSTIFIED, indent: { firstLine: BOOK_INDENT }, spacing: { after: 0 } }
    : { alignment: AlignmentType.JUSTIFIED, indent: { firstLine: 0 }, spacing: { after: 0.6 * BODY_PT * 20 } };
  const geo = geometry(options.pageSize);
  const ctx: BodyCtx = { listCounter: { n: 0 }, numberings: new Map() };
  const sections: ISectionOptions[] = [
    newSection([new Paragraph({
      style: STYLE.bookTitle,
      spacing: { before: centeredBefore(geo, lineTw(30, 1)) },
      children: [plainRun(ms.title)],
    })], 'centered', true, geo),
  ];
  let body: Paragraph[] = [];
  const flush = () => {
    if (body.length) sections.push(newSection(body, 'body', false, geo));
    body = [];
  };
  for (const item of ms.items) {
    if (item.kind === 'part') {
      flush();
      sections.push(newSection(itemParagraphs(item, ctx, true, geo), 'centered', false, geo));
    } else {
      body.push(...itemParagraphs(item, ctx, body.length === 0, geo));
    }
  }
  flush();

  const serif = { font: DOCX_FONT };
  return new Document({
    // O título também vai para o docProps/core.xml: com caractere de controle, o Word recusa o arquivo.
    title: stripControlChars(ms.title),
    creator: 'ScribeFlow',
    styles: {
      default: {
        document: { run: { ...serif, size: BODY_PT * PT }, paragraph: { spacing: { line: LINE, before: 0, after: 0 } } },
        heading1: {
          // Capítulo afundado ~1/3 da página: no A4, 3 cm de margem + 6,9 cm antes = 9,9 cm (29,7 / 3).
          run: { ...serif, size: 22 * PT, bold: false, color: '000000' },
          paragraph: { alignment: AlignmentType.CENTER, spacing: { before: geo.chapterBefore, after: cm(1.6), line: 240 }, keepNext: true },
        },
        heading2: {
          run: { ...serif, size: 14 * PT, bold: false, color: '000000' },
          paragraph: { alignment: AlignmentType.CENTER, spacing: { before: cm(0.9), after: cm(0.5) }, keepNext: true },
        },
        heading3: {
          run: { ...serif, size: 13 * PT, bold: true, color: '000000' },
          paragraph: { spacing: { before: cm(0.6), after: cm(0.25) }, keepNext: true },
        },
        heading4: {
          run: { ...serif, size: BODY_PT * PT, bold: false, italics: true, color: '000000' },
          paragraph: { spacing: { before: cm(0.45), after: cm(0.2) }, keepNext: true },
        },
      },
      paragraphStyles: [
        { id: STYLE.body, name: 'Corpo', basedOn: 'Normal', next: STYLE.body, quickFormat: true, paragraph: bodyParagraph },
        { id: STYLE.bodyFirst, name: 'Corpo (primeiro)', basedOn: STYLE.body, next: STYLE.body, quickFormat: true, paragraph: { indent: { firstLine: 0 } } },
        { id: STYLE.bookTitle, name: 'Título do livro', basedOn: 'Normal', run: { size: 30 * PT }, paragraph: { alignment: AlignmentType.CENTER, spacing: { line: 240 } } },
        { id: STYLE.partLabel, name: 'Livro/Parte: rótulo', basedOn: 'Normal', next: STYLE.partTitle, run: { size: 12 * PT, allCaps: true, characterSpacing: 60 }, paragraph: { alignment: AlignmentType.CENTER, spacing: { after: cm(0.3) }, keepNext: true } },
        { id: STYLE.partTitle, name: 'Livro/Parte: título', basedOn: 'Normal', next: STYLE.epigraph, run: { size: 28 * PT }, paragraph: { alignment: AlignmentType.CENTER, spacing: { after: cm(1.2), line: 240 }, keepNext: true, outlineLevel: 0 } },
        // Epígrafe: bloco recuado, alinhado à esquerda (justificar poucas palavras abre buracos), corpo menor.
        { id: STYLE.epigraph, name: 'Epígrafe', basedOn: 'Normal', next: STYLE.epigraph, quickFormat: true, run: { italics: true, size: 10.5 * PT }, paragraph: { alignment: AlignmentType.LEFT, indent: { left: geo.epigraphIndent }, spacing: { line: 276 }, keepNext: true, keepLines: true } },
        { id: STYLE.attribution, name: 'Epígrafe: autor', basedOn: 'Normal', next: STYLE.bodyFirst, run: { size: 10.5 * PT, italics: false, smallCaps: true }, paragraph: { alignment: AlignmentType.RIGHT, indent: { left: geo.epigraphIndent }, spacing: { before: cm(0.2), after: EPIGRAPH_AFTER }, keepNext: true } },
        { id: STYLE.quote, name: 'Citação', basedOn: 'Normal', next: STYLE.body, quickFormat: true, run: { size: 11 * PT }, paragraph: { alignment: AlignmentType.JUSTIFIED, indent: { left: cm(1.5), right: cm(1) }, spacing: { before: cm(0.25), after: cm(0.25), line: 288 } } },
        { id: STYLE.rule, name: 'Separador', basedOn: 'Normal', next: STYLE.bodyFirst, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: cm(0.35), after: cm(0.35) } } },
      ],
    },
    numbering: {
      config: [
        {
          reference: 'sf-marcador',
          levels: [0, 1, 2].map((level) => ({ level, format: LevelFormat.BULLET, text: level === 1 ? '◦' : '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: cm(0.9 + level * 0.7), hanging: cm(0.45) } } } })),
        },
        // Uma numeração por (número inicial, nível): `<ol start="3">` continua em 3, 4, 5…
        ...[...new Map([['sf-numero', { start: 1, level: 0 }], ...ctx.numberings])].map(([reference, { start, level }]) => ({
          reference,
          levels: [{ level: 0, format: NUMBER_FORMAT[level], text: '%1.', alignment: AlignmentType.LEFT, ...(start !== 1 ? { start } : {}), style: { paragraph: { indent: { left: listIndent(level), hanging: cm(0.55) } } } }],
        })),
      ],
    },
    sections,
  });
};

/** Declaração da Palatino no fontTable: nome alternativo e panose de romana, para a substituição cair numa serifada parecida. */
const PALATINO_FONT_XML =
  `<w:font w:name="${DOCX_FONT}"><w:altName w:val="${DOCX_FONT_ALT}"/><w:panose1 w:val="02040502050505030304"/>` +
  '<w:charset w:val="00"/><w:family w:val="roman"/><w:pitch w:val="variable"/></w:font>';

/** Acrescenta a Palatino ao word/fontTable.xml gerado pela lib (que só lista fontes embutidas). */
export const withFontTable = async (docx: Uint8Array | ArrayBuffer): Promise<JSZip> => {
  const zip = await JSZip.loadAsync(docx);
  const path = 'word/fontTable.xml';
  const xml = await zip.file(path)?.async('string');
  if (xml && !xml.includes(`w:name="${DOCX_FONT}"`)) {
    const patched = /<w:fonts[^>]*\/>/.test(xml)
      ? xml.replace(/<w:fonts([^>]*)\/>/, `<w:fonts$1>${PALATINO_FONT_XML}</w:fonts>`)
      : xml.replace('</w:fonts>', `${PALATINO_FONT_XML}</w:fonts>`);
    zip.file(path, patched);
  }
  return zip;
};

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const renderDocx = async (ms: Manuscript, options: DocxOptions = {}): Promise<Blob> => {
  const raw = await Packer.toArrayBuffer(buildDocx(ms, options));
  const zip = await withFontTable(raw);
  return zip.generateAsync({ type: 'blob', mimeType: DOCX_MIME, compression: 'DEFLATE' });
};
