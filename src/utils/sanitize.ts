import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'p', 'br', 'span', 'div',
  'strong', 'em', 'u', 's', 'mark', 'code',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li',
  'blockquote', 'pre',
  'a', 'hr',
];

const ALLOWED_ATTR = ['href', 'target', 'rel', 'class', 'style', 'data-text-align'];

export const sanitizeHtml = (html: string): string =>
  DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur'],
  });

const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const NAMED_COLOR = /^[a-zA-Z]{3,20}$/;

export const sanitizeColor = (color: string | undefined, fallback: string): string => {
  if (!color) return fallback;
  if (HEX_COLOR.test(color) || NAMED_COLOR.test(color)) return color;
  return fallback;
};

/** Esquemas aceitos em href. Bloqueia javascript:, data:, vbscript: e afins.
 *  Valida na renderizacao E na gravacao: o dado ja salvo pode ser antigo. */
const SAFE_SCHEMES = ['http:', 'https:', 'mailto:'];

/** Esquemas que nunca sao host: "tel:190" e "skype:123" casam com "nome:porta",
 *  mas viravam "https://tel:190", um link que nao abre nada. Continuam recusados. */
const NAO_SAO_HOST = [
  'tel:', 'sms:', 'fax:', 'callto:', 'javascript:', 'vbscript:', 'data:', 'file:', 'blob:', 'about:',
  'skype:', 'geo:', 'urn:', 'news:', 'whatsapp:', 'facetime:', 'sip:', 'sips:', 'xmpp:', 'irc:', 'magnet:',
];

export const safeUrl = (url: string | undefined): string | null => {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  let parsed: URL | null = null;
  try {
    // Sem base: URL relativa lanca, e e' isso que queremos para href externo.
    parsed = new URL(trimmed);
  } catch {
    parsed = null;
  }
  if (parsed && SAFE_SCHEMES.includes(parsed.protocol)) {
    // "https://google.com@evil.com" mostra google.com e abre evil.com: usuario e
    // senha no link sao recusados aqui tambem, como no endereco sem esquema.
    if (parsed.protocol !== 'mailto:' && (parsed.username || parsed.password)) return null;
    return trimmed;
  }
  // Ja tem esquema e "//" mas nao parseou como seguro ("https://x.com:99999",
  // "http://"): e endereco quebrado, nao endereco sem esquema. Pôr https:// na
  // frente dava "https://https://...", com host "https".
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return null;
  // "localhost:3000" e "exemplo.com:8080/x" parseiam com o host no lugar do
  // esquema. Com ponto ou localhost antes do ":" e porta depois, e endereco.
  // Host de um nome so ("intranet:8080") tambem, se depois do ":" vier so a porta.
  const hostComPorta = /^(localhost|[^\s:/?#]*\.[^\s:/?#]*):\d/i.test(trimmed)
    || (/^[a-z0-9-]+:\d+(?:[/?#]|$)/i.test(trimmed) && !NAO_SAO_HOST.includes(parsed?.protocol ?? ''));
  if (parsed && !hostComPorta) return null;
  // Sem esquema (ou host com porta): vira https. O resultado sempre comeca por
  // https://, entao nenhum esquema perigoso passa por aqui. Antes, qualquer ":"
  // ("youtube.com/watch?t=1:30") descartava o link sem aviso.
  const comEsquema = `https://${trimmed}`;
  try {
    // "user.name:123@evil.com" passava como host com porta, mas com https:// na
    // frente vira usuario e senha, e o host de verdade e o que vem depois do @.
    const u = new URL(comEsquema);
    return u.hostname && !u.username && !u.password ? comEsquema : null;
  } catch {
    return null;
  }
};

/** Link de uma referencia nova: campo vazio = sem link ({}); preenchido e
 *  recusado = null, para a tela avisar em vez de gravar a referencia sem o link. */
export const linkDaReferencia = (raw: string): { url?: string } | null => {
  if (!raw.trim()) return {};
  const url = safeUrl(raw);
  return url ? { url } : null;
};
