// 资料导入：把企业发来的各种资料转成文字。只用 Node 自带模块，不装第三方包。
// Word（docx / doc）、WPS（wps / et / dps）、Excel（xlsx / xls / csv）、PPT（pptx / ppt）、PDF、
// 图片和截图（Windows 自带 OCR，识别不出时可交给能看图的大模型）、网页和链接、TXT / Markdown / JSON / XML、
// RTF、邮件（eml）、OpenDocument（odt / ods / odp）、zip 压缩包。
import zlib from 'node:zlib';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const MAX_TEXT = 60000;          // 每份资料最多保留的字数
const MAX_UNZIP = 80 << 20;      // 压缩包里单个文件解压后上限（防压缩炸弹）
const UA = 'Mozilla/5.0 (compatible; AIKuaizhen/1.0)';
const DOC_EXT = /\.(docx?|docm|dotx|wps|wpt|xlsx?|xlsm|xltx|et|csv|tsv|pptx?|pptm|dps|pdf|png|jpe?g|gif|bmp|webp|tiff?|heic|heif|txt|md|markdown|json|xml|html?|xhtml|mht|mhtml|eml|rtf|odt|ods|odp|log)$/i;
const IMG_MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif' };

/* ================= 文字整理 ================= */
const ENT = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", mdash: '—', ndash: '–', hellip: '…', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·', times: '×', divide: '÷', yen: '¥', copy: '©', reg: '®', bull: '•', emsp: ' ', ensp: ' ', laquo: '«', raquo: '»', deg: '°' };
export function decodeEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, k) => {
    if (k[0] === '#') { const n = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10); try { return String.fromCodePoint(n); } catch { return ''; } }
    return ENT[k.toLowerCase()] ?? m;
  });
}
export function tidy(t) {
  return String(t || '').replace(/\r\n?/g, '\n').replace(/[\u00A0\u2002-\u200A\u3000]/g, ' ').replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t]+/g, ' ').split('\n').map(l => l.trim().replace(/^(\| ?)+|( ?\|)+$/g, '').replace(/( ?\| ?){2,}/g, ' | ').trim())
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
const CJK = '\u3000-\u303f\u4e00-\u9fff\uff00-\uffef';
export function cjkSpaces(t) { return String(t).replace(new RegExp('([' + CJK + '])[ \\t]+(?=[' + CJK + '])', 'g'), '$1'); }
/* \u6d4f\u89c8\u5668\u751f\u6210\u7684 PDF \u5e38\u628a\u201c\u9752\u3001\u957f\u3001\u95e8\u201d\u7b49\u5b57\u6620\u5c04\u6210\u5916\u5f62\u76f8\u540c\u7684\u90e8\u9996\u5b57\u7b26\uff08\u2ed8 \u2ed3 \u2ed4\uff09\uff0c\u6362\u56de\u5e38\u7528\u5b57 */
const RADSUP = { '\u2ec5': '\u89c1', '\u2ec9': '\u8d1d', '\u2ecb': '\u8f66', '\u2ed3': '\u957f', '\u2ed4': '\u95e8', '\u2ed8': '\u9752', '\u2eda': '\u9875', '\u2edb': '\u98ce', '\u2edc': '\u98de', '\u2edd': '\u98df', '\u2ee2': '\u9a6c', '\u2ee3': '\u9aa8', '\u2ee4': '\u9b3c', '\u2ee5': '\u9c7c', '\u2ee6': '\u9e1f', '\u2ee8': '\u9ea6', '\u2ee9': '\u9ec4', '\u2eec': '\u9f50', '\u2eee': '\u9f7f', '\u2ef0': '\u9f99', '\u2ef3': '\u9f9f', '\u2ea0': '\u6c11', '\u2e9f': '\u6bcd', '\u2ec4': '\u897f', '\u2ec6': '\u89d2', '\u2ec1': '\u864e', '\u2eca': '\u8db3', '\u2ed7': '\u96e8', '\u2ed9': '\u97e6', '\u2ed1': '\u9577', '\u2ed5': '\u9580', '\u2eed': '\u9f7f', '\u2eef': '\u9f99' };
export function fixRadicals(t) { return String(t).replace(/[\u2e80-\u2eff]/g, c => RADSUP[c] || c).replace(/[\u2f00-\u2fd5]/g, c => c.normalize('NFKC')); }
export function meaningful(t) { return (String(t || '').match(/[\u4e00-\u9fffA-Za-z0-9]/g) || []).length; }
function clipText(t) { return t.length > MAX_TEXT ? t.slice(0, MAX_TEXT) + '\n……（资料较长，只读取前 ' + MAX_TEXT + ' 字）' : t; }
function doc(name, kind, text, note) {
  text = clipText(cjkSpaces(tidy(fixRadicals(text))));
  const bad = (text.match(/\uFFFD/g) || []).length;
  const ok = meaningful(text) >= 8 && bad <= text.length * 0.05;
  return { name, kind, text: ok ? text : '', chars: ok ? text.length : 0, ok, note: ok ? (note || '') : (note ? note + '；' : '') + '没有读到文字' };
}
function fail(name, kind, note) { return { name, kind, text: '', chars: 0, ok: false, note }; }

/* 文本编码：BOM → UTF-16（无 BOM）→ UTF-8 → GB18030 */
function isBinary(buf) {
  const n = Math.min(buf.length, 8192); let ctl = 0, zeroOdd = 0, zeroEven = 0;
  for (let i = 0; i < n; i++) { const c = buf[i]; if (c === 0) (i & 1 ? zeroOdd++ : zeroEven++); else if (c < 9 || (c > 13 && c < 32)) ctl++; }
  if (zeroOdd > n * 0.3 || zeroEven > n * 0.3) return false;   // 多半是 UTF-16
  return ctl + zeroOdd + zeroEven > n * 0.02;
}
export function decodeText(buf) {
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xFF && buf[1] === 0xFE) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xFE && buf[1] === 0xFF) { const b = Buffer.from(buf.subarray(2, 2 + ((buf.length - 2) & ~1))); b.swap16(); return b.toString('utf16le'); }
  const n = Math.min(buf.length, 4000); let zo = 0, ze = 0;
  for (let i = 0; i < n; i++) if (buf[i] === 0) (i & 1 ? zo++ : ze++);
  if (zo > n * 0.3) return buf.toString('utf16le');
  if (ze > n * 0.3) { const b = Buffer.from(buf.subarray(0, buf.length & ~1)); b.swap16(); return b.toString('utf16le'); }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch {}
  try { return new TextDecoder('gb18030').decode(buf); } catch {}
  return buf.toString('latin1');
}
function decodeWith(buf, charset) {
  const cs = String(charset || '').toLowerCase().replace(/^gb2312$|^gbk$|^x-gbk$/, 'gb18030');
  if (cs) { try { return new TextDecoder(cs).decode(buf); } catch {} }
  return decodeText(buf);
}

/* ================= 网页 ================= */
export function htmlToText(html) {
  let t = String(html || '');
  const title = decodeEntities(((t.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/<[^>]+>/g, '')).trim();
  t = t.replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|head|iframe|canvas|select)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|li|tr|h[1-6]|table|ul|ol|blockquote|header|footer|dt|dd|pre|figcaption|caption|form)>/gi, '\n')
    .replace(/<(td|th)\b[^>]*>/gi, ' | ')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<img\b[^>]*\balt="([^"]{2,80})"[^>]*>/gi, ' [图：$1] ')
    .replace(/<[^>]+>/g, ' ');
  t = decodeEntities(t);
  return (title && !t.includes(title) ? title + '\n' : '') + t;
}
function htmlCharset(buf, ct) {
  const h = (String(ct || '').match(/charset=([\w-]+)/i) || [])[1];
  if (h) return h;
  const head = buf.subarray(0, 4096).toString('latin1');
  return (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || '';
}

/* ================= zip（docx / xlsx / pptx / odt / 压缩包） ================= */
let GBK_NAME;
function zipName(b, utf8) {
  if (utf8 || b.every(x => x < 0x80)) return b.toString('utf8');
  try { new TextDecoder('utf-8', { fatal: true }).decode(b); return b.toString('utf8'); } catch {}
  GBK_NAME ||= new TextDecoder('gb18030');
  return GBK_NAME.decode(b);
}
export function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return [];
  let count = buf.readUInt16LE(eocd + 10), cdOff = buf.readUInt32LE(eocd + 16);
  if ((count === 0xFFFF || cdOff === 0xFFFFFFFF) && eocd >= 20 && buf.readUInt32LE(eocd - 20) === 0x07064b50) {
    const z64 = Number(buf.readBigUInt64LE(eocd - 12));
    if (buf.readUInt32LE(z64) === 0x06064b50) { count = Number(buf.readBigUInt64LE(z64 + 32)); cdOff = Number(buf.readBigUInt64LE(z64 + 48)); }
  }
  const out = [];
  let p = cdOff;
  for (let k = 0; k < count && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
    let csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24), lho = buf.readUInt32LE(p + 42);
    const nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const name = zipName(buf.subarray(p + 46, p + 46 + nlen), flags & 0x800);
    if (csize === 0xFFFFFFFF || usize === 0xFFFFFFFF || lho === 0xFFFFFFFF) {   // zip64 扩展字段
      let x = p + 46 + nlen; const xe = x + elen;
      while (x + 4 <= xe) {
        const id = buf.readUInt16LE(x), sz = buf.readUInt16LE(x + 2); let q = x + 4;
        if (id === 1) {
          if (usize === 0xFFFFFFFF) { usize = Number(buf.readBigUInt64LE(q)); q += 8; }
          if (csize === 0xFFFFFFFF) { csize = Number(buf.readBigUInt64LE(q)); q += 8; }
          if (lho === 0xFFFFFFFF) { lho = Number(buf.readBigUInt64LE(q)); }
        }
        x += 4 + sz;
      }
    }
    out.push({
      name, size: usize, dir: name.endsWith('/'), encrypted: !!(flags & 1),
      read() {
        if (this.encrypted || usize > MAX_UNZIP || buf.readUInt32LE(lho) !== 0x04034b50) return null;
        const s = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28), data = buf.subarray(s, s + csize);
        if (method === 0) return data;
        if (method === 8) { try { return zlib.inflateRawSync(data, { maxOutputLength: MAX_UNZIP }); } catch { return null; } }
        return null;
      }
    });
    p += 46 + nlen + elen + clen;
  }
  return out;
}
/* 生成 zip（样例资料和自测用） */
let CRC_T;
function crc32(b) {
  if (zlib.crc32) return zlib.crc32(b) >>> 0;
  CRC_T ||= Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0;
}
export function zipWrite(entries) {
  const parts = [], central = []; let off = 0;
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 18;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8'), raw = Buffer.isBuffer(e.data) ? e.data : Buffer.from(String(e.data), 'utf8');
    const comp = zlib.deflateRawSync(raw), crc = crc32(raw);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8); lh.writeUInt16LE(0, 10); lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
    parts.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10); ch.writeUInt16LE(0, 12); ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(off, 42);
    central.push(ch, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

function attr(tag, name) { const m = tag.match(new RegExp('\\s' + name.replace(':', '\\:') + '="([^"]*)"')); return m ? decodeEntities(m[1]) : ''; }
function docxText(xml) {
  return decodeEntities(String(xml)
    .replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '')
    .replace(/<w:(instrText|delText)\b[^>]*>[\s\S]*?<\/w:\1>/g, '')
    .replace(/<w:tc\b[\s\S]*?<\/w:tc>/g, c => c.replace(/<\/w:p>/g, ' ').replace(/<\/w:tc>$/, ' | '))
    .replace(/<w:tab\/>/g, '\t').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n').replace(/<w:noBreakHyphen\/>/g, '-')
    .replace(/<\/w:tr>/g, '\n').replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, ''));
}
function drawingText(xml) {
  return decodeEntities(String(xml).replace(/<a:br\b[^>]*\/>/g, '\n').replace(/<a:tab\b[^>]*\/>/g, '\t')
    .replace(/<a:tc\b[\s\S]*?<\/a:tc>/g, c => c.replace(/<\/a:p>/g, ' ') + ' | ').replace(/<\/a:tr>/g, '\n')
    .replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, ''));
}
function colIndex(ref) { const m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }
function xlsxText(entries, str) {
  const ss = [];
  for (const m of str('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) ss.push(decodeEntities(m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, '')));
  const rel = {};
  for (const m of str('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)) rel[attr(m[0], 'Id')] = attr(m[0], 'Target');
  const sheets = [];
  for (const m of str('xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)) {
    let tg = rel[attr(m[0], 'r:id')] || '';
    if (tg) { tg = tg.replace(/^\//, ''); if (!tg.startsWith('xl/')) tg = 'xl/' + tg; }
    sheets.push({ nm: attr(m[0], 'name'), tg, hidden: /state="(hidden|veryHidden)"/.test(m[0]) });
  }
  if (!sheets.length) entries.filter(e => /^xl\/worksheets\/sheet\d+\.xml$/.test(e.name)).forEach(e => sheets.push({ nm: e.name.match(/sheet\d+/)[0], tg: e.name }));
  const out = [];
  for (const sh of sheets.filter(s => !s.hidden).slice(0, 12)) {
    const x = str(sh.tg); if (!x) continue;
    const rows = [];
    for (const r of x.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const tag = '<c ' + c[1] + '>', t = attr(tag, 't'), inner = c[2] || '';
        let v;
        if (t === 's') v = ss[+((inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1])] || '';
        else if (t === 'inlineStr') v = decodeEntities(((inner.match(/<is>([\s\S]*?)<\/is>/) || [])[1] || '').replace(/<[^>]+>/g, ''));
        else v = decodeEntities((inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || '');
        if (t === 'b') v = v === '1' ? '是' : '否';
        else if (/^-?\d+\.\d{5,}$/.test(v)) v = String(+(+v).toFixed(4));
        const ci = colIndex(attr(tag, 'r'));
        if (ci >= 0 && ci < 200) cells[ci] = v.trim(); else cells.push(v.trim());
      }
      const line = Array.from(cells, x => x || '');
      while (line.length && !line[line.length - 1]) line.pop();
      if (line.some(Boolean)) rows.push(line.join(' | '));
      if (rows.length >= 300) { rows.push('……（后面还有，只读前 300 行）'); break; }
    }
    if (rows.length) out.push('【表：' + sh.nm + '】\n' + rows.join('\n'));
  }
  return out.join('\n\n');
}
function pptxText(entries, str) {
  const num = n => +((n.match(/(\d+)\.xml$/) || [])[1] || 0);
  const slides = entries.filter(e => /^ppt\/slides\/slide\d+\.xml$/.test(e.name)).sort((a, b) => num(a.name) - num(b.name));
  return slides.map((e, i) => {
    const t = drawingText(str(e.name));
    const relx = str('ppt/slides/_rels/' + path.posix.basename(e.name) + '.rels');
    const nm = (relx.match(/Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/) || [])[1];
    const notes = nm ? drawingText(str('ppt/notesSlides/' + nm)).replace(/^\s*\d+\s*$/m, '').trim() : '';
    return '【第 ' + (i + 1) + ' 页】\n' + t + (notes ? '\n（备注）' + notes : '');
  }).join('\n\n');
}
function odfText(xml) {
  return decodeEntities(String(xml)
    .replace(/<office:(automatic-styles|font-face-decls|scripts|forms)\b[\s\S]*?<\/office:\1>/g, '')
    .replace(/<table:table-cell\b[\s\S]*?<\/table:table-cell>/g, c => c.replace(/<\/text:p>/g, ' ') + ' | ')
    .replace(/<table:covered-table-cell\b[^>]*\/>/g, '')
    .replace(/<text:s\b[^>]*\/>/g, ' ').replace(/<text:tab\b[^>]*\/>/g, '\t').replace(/<text:line-break\b[^>]*\/>/g, '\n')
    .replace(/<\/table:table-row>/g, '\n').replace(/<\/text:(p|h)>/g, '\n').replace(/<[^>]+>/g, ''));
}
async function fromZip(name, buf, ctx, depth) {
  const entries = unzip(buf);
  if (!entries.length) return fail(name, '压缩包', '压缩文件损坏或不是 zip 格式');
  const find = n => entries.find(e => e.name === n);
  const str = n => { const e = find(n); const b = e && e.read(); return b ? b.toString('utf8') : ''; };
  if (find('word/document.xml')) {
    const extra = entries.filter(e => /^word\/(footnotes|endnotes|comments)\.xml$/.test(e.name)).map(e => docxText(str(e.name))).join('\n');
    return doc(name, 'Word', docxText(str('word/document.xml')) + (extra.trim() ? '\n' + extra : ''));
  }
  if (find('xl/workbook.xml')) return doc(name, 'Excel', xlsxText(entries, str));
  if (find('ppt/presentation.xml')) return doc(name, 'PPT', pptxText(entries, str));
  if (find('content.xml') && find('mimetype')) {
    const mt = str('mimetype');
    return doc(name, /spreadsheet/.test(mt) ? '表格（ODS）' : /presentation/.test(mt) ? '演示（ODP）' : '文档（ODT）', odfText(str('content.xml')));
  }
  if (entries.some(e => e.encrypted)) return fail(name, '压缩包', '压缩包有密码，请解压后再导入');
  if (depth >= 1) return fail(name, '压缩包', '压缩包里又套了压缩包，请解压后导入');
  const kids = [];
  const list = entries.filter(e => !e.dir && !/(^|\/)(__MACOSX|\.)/.test(e.name) && DOC_EXT.test(e.name));
  for (const e of list.slice(0, 30)) {
    const b = e.read();
    if (b) kids.push(await extractFile(name + '/' + e.name, b, ctx, depth + 1));
  }
  const skipped = entries.filter(e => !e.dir).length - Math.min(list.length, 30);
  return { name, kind: '压缩包', children: kids, ok: kids.some(k => k.ok), text: '', chars: 0, note: '里面有 ' + kids.length + ' 份资料' + (skipped > 0 ? '，另有 ' + skipped + ' 个文件不是文档或图片，已跳过' : '') };
}

/* ================= PDF ================= */
function inflateLoose(b) {
  try { return zlib.inflateSync(b); } catch {}
  try { return zlib.inflateSync(b, { finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch {}
  try { return zlib.inflateRawSync(b.subarray(2), { finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch {}
  return null;
}
function pdfObjects(buf) {
  const s = buf.toString('latin1'), objs = new Map(), re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) {
    const num = +m[1], start = m.index + m[0].length;
    let next = s.indexOf('endobj', start); if (next < 0) next = s.length;
    let dict = s.slice(start, next), stream = null, end = next;
    const si = dict.search(/(^|[^A-Za-z])stream(\r\n|\n|\r)/);
    if (si >= 0) {
      const kw = dict.slice(si).match(/stream(\r\n|\n|\r)/);
      const ds = start + si + dict.slice(si).indexOf(kw[0]) + kw[0].length;
      dict = s.slice(start, start + si + 1);
      const L = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
      let de = -1;
      if (L && /^\s*endstream/.test(s.slice(ds + +L[1], ds + +L[1] + 20))) de = ds + +L[1];
      if (de < 0) { de = s.indexOf('endstream', ds); if (de < 0) de = s.length; let e = de; if (s[e - 1] === '\n') e--; if (s[e - 1] === '\r') e--; de = e; }
      stream = buf.subarray(ds, de);
      const eo = s.indexOf('endobj', de); end = eo < 0 ? s.length : eo;
    }
    objs.set(num, { dict, stream });
    re.lastIndex = end;
  }
  // 对象流（PDF 1.5+）：字体、页面字典可能藏在里面
  for (const o of [...objs.values()]) {
    if (!/\/Type\s*\/ObjStm/.test(o.dict)) continue;
    const data = decodeStream(o); if (!data) continue;
    const first = +((o.dict.match(/\/First\s+(\d+)/) || [])[1] || 0), n = +((o.dict.match(/\/N\s+(\d+)/) || [])[1] || 0);
    const t = data.toString('latin1'), head = t.slice(0, first).trim().split(/\s+/).map(Number);
    for (let k = 0; k < n && 2 * k + 1 < head.length; k++) {
      const num = head[2 * k], a = first + head[2 * k + 1], b = 2 * k + 3 < head.length ? first + head[2 * k + 3] : t.length;
      if (!objs.has(num)) objs.set(num, { dict: t.slice(a, b), stream: null });
    }
  }
  return { objs, s };
}
function decodeStream(o) {
  if (!o || !o.stream) return null;
  if (o.decoded !== undefined) return o.decoded;
  const f = (o.dict.match(/\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9]+)/) || [])[1] || '';
  let data = o.stream;
  for (const fl of f.match(/\/[A-Za-z0-9]+/g) || []) {
    if (fl === '/FlateDecode' || fl === '/Fl') data = inflateLoose(data);
    else if (fl === '/ASCIIHexDecode' || fl === '/AHx') data = Buffer.from(data.toString('latin1').replace(/>[\s\S]*$/, '').replace(/[^0-9a-f]/gi, ''), 'hex');
    else data = null;   // 图片编码（DCT / JPX / CCITT）等不当作文字处理
    if (!data) break;
  }
  o.decoded = data || null;
  return o.decoded;
}
function getVal(d, key) {
  const m = new RegExp('/' + key + '(?![A-Za-z0-9#])').exec(d || '');
  if (!m) return null;
  let j = m.index + m[0].length;
  while (j < d.length && /\s/.test(d[j])) j++;
  if (d.startsWith('<<', j)) {
    let depth = 0, k = j;
    for (; k < d.length - 1; k++) {
      if (d[k] === '<' && d[k + 1] === '<') { depth++; k++; }
      else if (d[k] === '>' && d[k + 1] === '>') { depth--; k++; if (!depth) break; }
    }
    return { dict: d.slice(j, k + 1) };
  }
  if (d[j] === '[') { const k = d.indexOf(']', j); return { arr: d.slice(j + 1, k < 0 ? d.length : k) }; }
  const r = /^(\d+)\s+(\d+)\s+R/.exec(d.slice(j, j + 30)); if (r) return { ref: +r[1] };
  const nm = /^\/([^\s/<>[\]()]+)/.exec(d.slice(j, j + 80)); if (nm) return { name: nm[1] };
  return null;
}
function parseCMap(t) {
  const map = new Map();
  const u16 = h => { if (h.length % 4) h = h.padStart(Math.ceil(h.length / 4) * 4, '0'); let s = ''; for (let i = 0; i + 4 <= h.length; i += 4) s += String.fromCharCode(parseInt(h.substr(i, 4), 16)); return s; };
  let bytes = null;
  const cs = t.match(/begincodespacerange([\s\S]*?)endcodespacerange/);
  if (cs) { const h = cs[1].match(/<([0-9a-fA-F]+)>/); if (h) bytes = h[1].length / 2; }
  for (const blk of t.match(/beginbfchar[\s\S]*?endbfchar/g) || []) for (const m of blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]*)>/g)) { map.set(parseInt(m[1], 16), u16(m[2])); bytes ||= m[1].length / 2; }
  for (const blk of t.match(/beginbfrange[\s\S]*?endbfrange/g) || []) {
    for (const m of blk.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]*)\])/g)) {
      const lo = parseInt(m[1], 16), hi = parseInt(m[2], 16); bytes ||= m[1].length / 2;
      if (hi < lo || hi - lo > 65535) continue;
      if (m[3] != null) {
        const h = m[3].length % 4 ? m[3].padStart(Math.ceil(m[3].length / 4) * 4, '0') : m[3];
        const pre = u16(h.slice(0, -4)), last = parseInt(h.slice(-4), 16);
        for (let c = lo; c <= hi; c++) map.set(c, pre + String.fromCharCode(last + c - lo));
      } else {
        const arr = [...m[4].matchAll(/<([0-9a-fA-F]+)>/g)].map(x => u16(x[1]));
        for (let c = lo; c <= hi && c - lo < arr.length; c++) map.set(c, arr[c - lo]);
      }
    }
  }
  return { map, bytes: bytes || 2 };
}
function pdfText(buf) {
  const { objs, s } = pdfObjects(buf);
  const dictOf = v => !v ? '' : v.dict ? v.dict : v.ref ? (objs.get(v.ref) || {}).dict || '' : '';
  const fontCache = new Map();
  function font(num) {
    if (fontCache.has(num)) return fontCache.get(num);
    const d = (objs.get(num) || {}).dict || '';
    const f = { cmap: null, two: /\/Subtype\s*\/Type0/.test(d), enc: (getVal(d, 'Encoding') || {}).name || '' };
    const tu = getVal(d, 'ToUnicode');
    if (tu && tu.ref) { const cs = decodeStream(objs.get(tu.ref)); if (cs) f.cmap = parseCMap(cs.toString('latin1')); }
    fontCache.set(num, f);
    return f;
  }
  const gbk = new TextDecoder('gb18030');
  function decodeStr(bytes, f) {
    if (!f) return Buffer.from(bytes).toString('latin1');
    if (f.cmap && f.cmap.map.size) {
      const n = f.cmap.bytes; let out = '';
      for (let i = 0; i + n <= bytes.length; i += n) { let c = 0; for (let k = 0; k < n; k++) c = c * 256 + bytes[i + k]; const u = f.cmap.map.get(c); if (u != null) out += u; }
      return out;
    }
    if (/UCS2|UTF16/.test(f.enc)) { let out = ''; for (let i = 0; i + 1 < bytes.length; i += 2) out += String.fromCharCode(bytes[i] * 256 + bytes[i + 1]); return out; }
    if (/GBK|GB-EUC|GBpc|GBT/.test(f.enc)) return gbk.decode(Buffer.from(bytes));
    if (f.two || /Identity/.test(f.enc)) return '';
    return Buffer.from(bytes).toString('latin1');
  }
  function fontsOf(res) {
    const fd = dictOf(getVal(res, 'Font')), map = {};
    for (const m of fd.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+)\s+\d+\s+R/g)) map[m[1]] = +m[2];
    return map;
  }
  function run(str, res, out, depth) {
    const fonts = fontsOf(res);
    let i = 0, ops = [], cur = null, line = '', lastY = null;
    const n = str.length, DELIM = /[\s/[\]()<>{}%]/;
    const flush = () => { if (line.trim()) out.push(line); line = ''; };
    while (i < n) {
      const c = str[i];
      if (c === '%') { while (i < n && str[i] !== '\n' && str[i] !== '\r') i++; continue; }
      if (c <= ' ') { i++; continue; }
      if (c === '(') {
        let d = 1, j = i + 1; const bytes = [];
        while (j < n) {
          const ch = str[j];
          if (ch === '\\') {
            const nx = str[j + 1];
            if (nx >= '0' && nx <= '7') { let k = j + 1, o = ''; while (k < j + 4 && str[k] >= '0' && str[k] <= '7') o += str[k++]; bytes.push(parseInt(o, 8) & 255); j = k; continue; }
            if (nx === '\r') { j += str[j + 2] === '\n' ? 3 : 2; continue; }
            if (nx === '\n') { j += 2; continue; }
            bytes.push({ n: 10, r: 13, t: 9, b: 8, f: 12 }[nx] ?? nx.charCodeAt(0)); j += 2; continue;
          }
          if (ch === '(') d++;
          else if (ch === ')' && !--d) break;
          bytes.push(ch.charCodeAt(0) & 255); j++;
        }
        ops.push({ s: bytes }); i = j + 1; continue;
      }
      if (c === '<' && str[i + 1] !== '<') {
        const j = str.indexOf('>', i), hex = str.slice(i + 1, j < 0 ? n : j).replace(/[^0-9a-fA-F]/g, ''), bytes = [];
        for (let k = 0; k < hex.length; k += 2) bytes.push(parseInt(hex[k] + (hex[k + 1] || '0'), 16));
        ops.push({ s: bytes }); i = j < 0 ? n : j + 1; continue;
      }
      if (c === '<') { let d = 0, j = i; while (j < n) { if (str[j] === '<' && str[j + 1] === '<') { d++; j += 2; } else if (str[j] === '>' && str[j + 1] === '>') { d--; j += 2; if (!d) break; } else j++; } ops.push({ dict: 1 }); i = j; continue; }
      if (c === '[') { ops.push({ open: 1 }); i++; continue; }
      if (c === ']') { const arr = []; while (ops.length && !ops[ops.length - 1].open) arr.unshift(ops.pop()); ops.pop(); ops.push({ arr }); i++; continue; }
      if (c === '/') { let j = i + 1; while (j < n && !DELIM.test(str[j])) j++; ops.push({ name: str.slice(i + 1, j) }); i = j; continue; }
      if (/[0-9+\-.]/.test(c)) { let j = i + 1; while (j < n && /[0-9.]/.test(str[j])) j++; ops.push({ num: parseFloat(str.slice(i, j)) || 0 }); i = j; continue; }
      let j = i; while (j < n && !DELIM.test(str[j])) j++;
      const op = j > i ? str.slice(i, j) : str[i]; i = j > i ? j : i + 1;
      const top = ops[ops.length - 1] || {};
      if (op === 'Tf') { const nm = (ops[ops.length - 2] || {}).name; if (nm && fonts[nm] != null) cur = font(fonts[nm]); }
      else if (op === 'Tj') { if (top.s) line += decodeStr(top.s, cur); }
      else if (op === "'" || op === '"') { flush(); if (top.s) line += decodeStr(top.s, cur); }
      else if (op === 'TJ') { if (top.arr) for (const e of top.arr) { if (e.s) line += decodeStr(e.s, cur); else if (e.num != null && e.num < -250 && /[A-Za-z0-9,.;:]$/.test(line)) line += ' '; } }
      else if (op === 'Td' || op === 'TD') { const ty = (ops[ops.length - 1] || {}).num || 0; if (Math.abs(ty) > 0.5) flush(); }
      else if (op === 'T*') flush();
      else if (op === 'Tm') { const y = (ops[ops.length - 1] || {}).num; if (lastY != null && y != null && Math.abs(y - lastY) > 0.5) flush(); lastY = y; }
      else if (op === 'ET') { /* 同一行可能跨多个 BT…ET，按坐标换行 */ }
      else if (op === 'Do' && depth < 3 && top.name) {
        const xd = dictOf(getVal(res, 'XObject')), r = new RegExp('/' + top.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s+(\\d+)\\s+\\d+\\s+R').exec(xd);
        const xo = r && objs.get(+r[1]);
        if (xo && /\/Subtype\s*\/Form/.test(xo.dict)) { const data = decodeStream(xo); if (data) { flush(); run(data.toString('latin1'), dictOf(getVal(xo.dict, 'Resources')) || res, out, depth + 1); } }
      }
      else if (op === 'BI') { const k = str.indexOf('ID', i); const e = k < 0 ? -1 : str.slice(k + 2).search(/\sEI(\s|$)/); i = e < 0 ? n : k + 2 + e + 3; }
      ops = [];
    }
    flush();
  }
  // 页面顺序：从 /Root → /Pages 走页树；找不到就按对象编号
  const pages = [];
  const rootM = [...s.matchAll(/\/Root\s+(\d+)\s+\d+\s+R/g)].pop() || [...[...objs.values()].map(o => o.dict.match(/\/Root\s+(\d+)\s+\d+\s+R/)).filter(Boolean)].pop();
  const seen = new Set();
  function walk(num, inherited, depth) {
    if (seen.has(num) || depth > 50) return; seen.add(num);
    const d = (objs.get(num) || {}).dict || '';
    const res = getVal(d, 'Resources') ? dictOf(getVal(d, 'Resources')) : inherited;
    if (/\/Type\s*\/Pages\b/.test(d)) { const k = getVal(d, 'Kids'); for (const m of ((k && k.arr) || '').matchAll(/(\d+)\s+\d+\s+R/g)) walk(+m[1], res, depth + 1); }
    else if (/\/Type\s*\/Page\b/.test(d)) pages.push({ d, res });
  }
  if (rootM) { const cat = (objs.get(+rootM[1]) || {}).dict || ''; const pv = getVal(cat, 'Pages'); if (pv && pv.ref) walk(pv.ref, '', 0); }
  if (!pages.length) for (const [num, o] of [...objs.entries()].sort((a, b) => a[0] - b[0])) if (/\/Type\s*\/Page\b/.test(o.dict)) pages.push({ d: o.dict, res: dictOf(getVal(o.dict, 'Resources')) });
  const texts = [];
  for (const pg of pages) {
    const cv = getVal(pg.d, 'Contents'); const refs = [];
    if (cv && cv.ref) { const o = objs.get(cv.ref); if (o && !o.stream && /^\s*\[/.test(o.dict)) for (const m of o.dict.matchAll(/(\d+)\s+\d+\s+R/g)) refs.push(+m[1]); else refs.push(cv.ref); }
    else if (cv && cv.arr) for (const m of cv.arr.matchAll(/(\d+)\s+\d+\s+R/g)) refs.push(+m[1]);
    const str = refs.map(r => { const d = decodeStream(objs.get(r)); return d ? d.toString('latin1') : ''; }).join('\n');
    const out = [];
    try { run(str, pg.res || '', out, 0); } catch {}
    texts.push(out.join('\n'));
  }
  // 扫描件：内嵌的 JPEG 原样就是图片文件，留给 OCR
  const jpegs = [];
  for (const o of objs.values()) {
    if (!o.stream || !/\/Subtype\s*\/Image/.test(o.dict) || !/\/DCTDecode/.test(o.dict)) continue;
    const w = +((o.dict.match(/\/Width\s+(\d+)/) || [])[1] || 0), h = +((o.dict.match(/\/Height\s+(\d+)/) || [])[1] || 0);
    if (w >= 400 && h >= 300 && o.stream[0] === 0xFF && o.stream[1] === 0xD8) jpegs.push({ buf: o.stream, area: w * h });
  }
  return { text: texts.join('\n\n'), pages: pages.length, encrypted: /\/Encrypt\s+\d+\s+\d+\s+R|\/Encrypt\s*<</.test(s.slice(-4096)) || /\/Encrypt\b/.test(s.slice(0, 2048)), jpegs: jpegs.slice(0, 12).map(x => x.buf) };
}
function which(cmd) {
  const dirs = String(process.env.PATH || '').split(path.delimiter);
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const d of dirs) for (const e of exts) { const p = path.join(d, cmd + e); try { if (fs.statSync(p).isFile()) return p; } catch {} }
  return '';
}
function runProc(cmd, args, { input, timeout = 30000, env } = {}) {
  return new Promise(resolve => {
    let out = [], err = [], done = false;
    let p;
    try { p = spawn(cmd, args, { windowsHide: true, env: env || process.env }); } catch { return resolve({ code: -1, out: Buffer.alloc(0), err: '' }); }
    const t = setTimeout(() => { if (!done) { try { p.kill(); } catch {} } }, timeout);
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => err.push(d));
    p.on('error', () => { done = true; clearTimeout(t); resolve({ code: -1, out: Buffer.alloc(0), err: '' }); });
    p.on('close', code => { done = true; clearTimeout(t); resolve({ code, out: Buffer.concat(out), err: Buffer.concat(err).toString('utf8') }); });
    if (input) p.stdin.end(input); else p.stdin.end();
  });
}
async function fromPDF(name, buf, ctx) {
  let r;
  try { r = pdfText(buf); } catch { r = { text: '', pages: 0, jpegs: [] }; }
  let text = r.text, how = '';
  const per = r.pages ? meaningful(text) / r.pages : meaningful(text);
  if (per < 60 || r.encrypted) {   // 读得太少：试本机 pdftotext（如果装了）
    const bin = which('pdftotext');
    if (bin) {
      const tmp = path.join(os.tmpdir(), 'kz-' + process.pid + '-' + Date.now() + '.pdf');
      await fsp.writeFile(tmp, buf);
      const p = await runProc(bin, ['-enc', 'UTF-8', tmp, '-'], { timeout: 30000 });
      fsp.unlink(tmp).catch(() => {});
      const t2 = p.out.toString('utf8');
      if (meaningful(t2) > meaningful(text)) { text = t2; how = 'pdftotext'; }
    }
  }
  const d = doc(name, 'PDF', text, r.pages ? '共 ' + r.pages + ' 页' : '');
  if ((!d.ok || meaningful(d.text) < 40 * Math.max(1, r.pages || 1)) && r.jpegs.length && ctx) {
    d.kind = 'PDF（扫描件）'; d.note = '扫描页按图片识别文字';
    r.jpegs.forEach((b, i) => ctx.images.push({ name: name + ' 第 ' + (i + 1) + ' 张图', buf: b, ext: 'jpg', target: d, prefix: '\n' }));
  } else if (!d.ok && r.encrypted) d.note = 'PDF 设了密码或限制，请另存为普通 PDF，或复制文字粘贴';
  void how;
  return d;
}

/* ================= 旧版 Office / WPS（OLE 复合文档）：按 UTF-16 文字段尽力读取 ================= */
const OLE_JUNK = /^(Root Entry|WordDocument|SummaryInformation|DocumentSummaryInformation|CompObj|ObjectPool|\dTable|Data|Workbook|Book|PowerPoint Document|Current User|Pictures|Microsoft (Office )?(Word|Excel|PowerPoint)[\w\s.-]*|Word\.Document\.\d+|MSWordDoc|Excel\.Sheet\.\d+|Normal(\.dotm?)?|Times New Roman|Calibri( Light)?|Cambria( Math)?|Arial|Symbol|Wingdings|Courier New|Tahoma|Verdana|Segoe UI|Heading \d|Title|Subtitle|Default Paragraph Font|Table Normal|No List|Balloon Text|Header|Footer|Hyperlink|宋体|黑体|楷体|仿宋|微软雅黑|等线( Light)?|新宋体|正文|标题( \d)?|默认段落字体|普通表格|无列表|页眉|页脚|批注框文本|超链接|WPS Office.*|KSOProductBuildVer|Kingsoft.*|Sheet\d+|工作表\d*)$/i;
function fromOLE(name, buf) {
  const ext = path.extname(name).toLowerCase();
  if (buf.indexOf(Buffer.from('EncryptedPackage', 'utf16le')) >= 0) return fail(name, '加密文件', '文件有密码保护，请去掉密码后再导入');
  const kind = /\.(xls|et|xlt)$/.test(ext) ? 'Excel（旧版）' : /\.(ppt|dps|pps)$/.test(ext) ? 'PPT（旧版）' : /\.msg$/.test(ext) ? 'Outlook 邮件' : /\.(wps|wpt)$/.test(ext) ? 'WPS 文字' : 'Word（旧版）';
  const ok = c => (c >= 0x4E00 && c <= 0x9FFF) || (c >= 0x3000 && c <= 0x303F) || (c >= 0xFF01 && c <= 0xFF5E) || (c >= 0x20 && c <= 0x7E) || c === 9 || c === 10 || c === 13 || (c >= 0x2010 && c <= 0x2027) || c === 0xB7 || c === 0x2103;
  const collect = off => {
    const runs = []; let cur = '';
    for (let i = off; i + 1 < buf.length; i += 2) {
      const c = buf[i] | (buf[i + 1] << 8);
      if (ok(c)) cur += c === 13 ? '\n' : String.fromCharCode(c);
      else { if (cur.length >= 2) runs.push(cur); cur = ''; }
    }
    if (cur.length >= 2) runs.push(cur);
    return runs.filter(r => (r.match(/[\u4e00-\u9fff]/g) || []).length >= 2 || (r.length >= 12 && /[A-Za-z]{3,}.*\s.*[A-Za-z]{3,}/.test(r)));
  };
  const a = collect(0), b = collect(1);
  let runs = a.join('').length >= b.join('').length ? a : b;
  runs = runs.map(r => r.split('\n').filter(l => !OLE_JUNK.test(l.trim())).join('\n')).filter(r => r.trim());
  let text = runs.join('\n');
  if ((text.match(/[\u4e00-\u9fff]/g) || []).length < 10) {   // 纯英文旧文档：文字按单字节存
    const asc = buf.toString('latin1').match(/[\x20-\x7E\r\n\t]{16,}/g) || [];
    const t2 = asc.filter(x => /[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(x) && !OLE_JUNK.test(x.trim())).join('\n');
    if (meaningful(t2) > meaningful(text)) text = t2;
  }
  return doc(name, kind, text, '旧版格式按尽力识别，数字可能缺失；另存为 docx / xlsx / pptx 效果更好');
}

/* ================= RTF ================= */
function rtfText(buf) {
  const s = buf.toString('latin1');
  const cp = (s.match(/\\ansicpg(\d+)/) || [])[1] || '936';
  const dec = new TextDecoder({ 936: 'gb18030', 950: 'big5', 65001: 'utf-8', 932: 'shift_jis' }[cp] || 'windows-1252');
  const DEST = /^(fonttbl|colortbl|stylesheet|info|pict|object|header[lrf]?|footer[lrf]?|listtable|listoverridetable|rsidtbl|generator|xmlnstbl|themedata|colorschememapping|latentstyles|datastore|mmathPr|fldinst|filetbl|revtbl|pgdsctbl|bkmkstart|bkmkend|xe|tc|footnote)$/;
  let out = '', bytes = [], i = 0, depth = 0, skip = -1, uc = 1, pend = 0;
  const fl = () => { if (bytes.length) { out += dec.decode(Buffer.from(bytes)); bytes = []; } };
  while (i < s.length) {
    const c = s[i];
    if (c === '{') { fl(); depth++; i++; continue; }
    if (c === '}') { fl(); if (depth === skip) skip = -1; depth--; i++; continue; }
    if (c === '\\') {
      const nx = s[i + 1];
      if (nx === "'") { if (skip < 0) { if (pend > 0) pend--; else bytes.push(parseInt(s.substr(i + 2, 2), 16)); } i += 4; continue; }
      if (nx === '*') { if (skip < 0) skip = depth; i += 2; continue; }
      if (nx === '\\' || nx === '{' || nx === '}') { if (skip < 0) { fl(); out += nx; } i += 2; continue; }
      if (nx === '\n' || nx === '\r') { if (skip < 0) { fl(); out += '\n'; } i += 2; continue; }
      if (nx === '~') { if (skip < 0) { fl(); out += ' '; } i += 2; continue; }
      const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(s.slice(i + 1, i + 48));
      if (!m) { i += 2; continue; }
      i += 1 + m[0].length;
      if (skip >= 0) continue;
      const w = m[1], arg = m[2] != null ? +m[2] : null;
      if (DEST.test(w)) { skip = depth; continue; }
      fl();
      if (w === 'par' || w === 'line' || w === 'sect' || w === 'page' || w === 'row') out += '\n';
      else if (w === 'tab') out += '\t';
      else if (w === 'cell') out += ' | ';
      else if (w === 'uc') uc = arg || 0;
      else if (w === 'u') { out += String.fromCharCode(arg < 0 ? arg + 65536 : arg); pend = uc; }
      continue;
    }
    if (c === '\r' || c === '\n') { i++; continue; }
    if (skip < 0) { if (pend > 0) pend--; else bytes.push(c.charCodeAt(0) & 255); }
    i++;
  }
  fl();
  return out;
}

/* ================= 邮件（eml / mht） ================= */
function decodeWords(s) {
  return String(s || '').replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (m, cs, enc, data) => {
    try { const b = enc.toUpperCase() === 'B' ? Buffer.from(data, 'base64') : qpBytes(data.replace(/_/g, ' ')); return decodeWith(b, cs); } catch { return m; }
  });
}
function qpBytes(s) { const out = []; s = s.replace(/=\r?\n/g, ''); for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(s.substr(i + 1, 2))) { out.push(parseInt(s.substr(i + 1, 2), 16)); i += 2; } else out.push(s.charCodeAt(i) & 255); } return Buffer.from(out); }
async function fromEML(name, raw, ctx, depth) {
  const lines = [], kids = [];
  async function walk(part, d) {
    const sep = part.search(/\r?\n\r?\n/);
    const head = (sep >= 0 ? part.slice(0, sep) : part).replace(/\r?\n[ \t]+/g, ' ');
    const body = sep >= 0 ? part.slice(sep).replace(/^\r?\n\r?\n/, '') : '';
    const get = k => (head.match(new RegExp('^' + k + ':[ \\t]*(.*)$', 'im')) || [])[1] || '';
    if (d === 0) for (const [k, lab] of [['Subject', '主题'], ['From', '发件人'], ['To', '收件人'], ['Date', '时间']]) { const v = decodeWords(get(k)).trim(); if (v) lines.push(lab + '：' + v); }
    const ct = get('Content-Type'), cte = get('Content-Transfer-Encoding').toLowerCase(), disp = get('Content-Disposition');
    const bm = ct.match(/boundary="?([^";]+)"?/i);
    if (/multipart\//i.test(ct) && bm) { for (const p of body.split('--' + bm[1]).slice(1)) { if (/^--/.test(p)) break; await walk(p.replace(/^\r?\n/, ''), d + 1); } return; }
    const bytes = cte === 'base64' ? Buffer.from(body.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64') : cte === 'quoted-printable' ? qpBytes(body) : Buffer.from(body, 'latin1');
    const fn = decodeWords(((disp + ';' + ct).match(/(?:file)?name\*?=(?:UTF-8'')?"?([^";]+)"?/i) || [])[1] || '');
    if (fn && depth < 1) { kids.push(await extractFile(name + '/' + decodeURIComponent(fn), bytes, ctx, depth + 1)); return; }
    const cs = (ct.match(/charset="?([\w-]+)"?/i) || [])[1];
    const txt = decodeWith(bytes, cs);
    if (/text\/html/i.test(ct)) lines.push(htmlToText(txt)); else if (!ct || /text\/plain/i.test(ct)) lines.push(txt);
  }
  await walk(raw, 0);
  const d = doc(name, '邮件', lines.join('\n'));
  if (kids.length) d.children = kids;
  return d;
}

/* ================= JSON ================= */
function flattenJSON(v, pre = '', out = [], depth = 0) {
  if (out.length > 2000 || depth > 8) return out;
  if (Array.isArray(v)) v.forEach((x, i) => flattenJSON(x, pre ? pre + '[' + (i + 1) + ']' : '第 ' + (i + 1) + ' 项', out, depth + 1));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) flattenJSON(x, pre ? pre + '.' + k : k, out, depth + 1);
  else if (v != null && v !== '') out.push((pre ? pre + '：' : '') + v);
  return out;
}

/* ================= 文本类 ================= */
async function fromText(name, buf, ctx, depth) {
  const ext = path.extname(name).toLowerCase();
  if (isBinary(buf)) return fail(name, '其他', '这不是文档或图片，读不出文字');
  const t = decodeText(buf), head = t.slice(0, 3000);
  if (/^\.(eml|mht|mhtml)$/.test(ext) || (/^(from|to|subject|date|mime-version|received|return-path|message-id):/im.test(head) && /content-type:/i.test(head) && !/^\s*</.test(head))) return fromEML(name, t, ctx, depth);
  if (/^\.(html?|xhtml)$/.test(ext) || /^\s*(<!doctype html|<html|<\?xml[^>]*>\s*<html)/i.test(head) || (/<body[\s>]/i.test(head) && /<\/(p|div|table|td)>/i.test(t))) return doc(name, '网页', htmlToText(t));
  if (ext === '.json' || /^\s*[[{]/.test(head)) { try { return doc(name, 'JSON', flattenJSON(JSON.parse(t)).join('\n')); } catch {} }
  if (/^\.(xml|svg)$/.test(ext) || /^\s*<\?xml/.test(head)) return doc(name, 'XML', decodeEntities(t.replace(/<[^>]+>/g, ' ')));
  if (/^\.(csv|tsv)$/.test(ext)) return doc(name, '表格', t.split(/\r?\n/).slice(0, 400).map(l => l.split(ext === '.tsv' ? '\t' : /,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x => x.replace(/^"|"$/g, '').trim()).join(' | ')).join('\n'));
  return doc(name, /^\.(md|markdown)$/.test(ext) ? 'Markdown' : '文本', t);
}

/* ================= 图片：Windows 自带 OCR（不联网），识别不出时交给能看图的大模型 ================= */
const OCR_PS = [
  "$ErrorActionPreference = 'Stop'",
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
  '$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]',
  '$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]',
  '$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]',
  '$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]',
  '$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]',
  "$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]",
  'function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $null = $task.Wait(-1); $task.Result }',
  "$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('zh-Hans-CN'))",
  'if ($engine -eq $null) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }',
  '$max = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension',
  '$out = @()',
  'foreach ($p in ($env:KZ_OCR_FILES | ConvertFrom-Json)) {',
  '  try {',
  '    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($p)) ([Windows.Storage.StorageFile])',
  '    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])',
  '    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])',
  '    $w = $dec.OrientedPixelWidth; $h = $dec.OrientedPixelHeight; $s = 1.0',
  '    if ($w -gt $max -or $h -gt $max) { $s = [Math]::Min($max / $w, $max / $h) }',
  '    if ([Math]::Max($w, $h) -le 2000) { $s = [Math]::Min(2.0, $max / [Math]::Max($w, $h)) }',
  '    $tf = New-Object Windows.Graphics.Imaging.BitmapTransform',
  '    $tf.ScaledWidth = [uint32][Math]::Max(1, [Math]::Floor($dec.PixelWidth * $s)); $tf.ScaledHeight = [uint32][Math]::Max(1, [Math]::Floor($dec.PixelHeight * $s))',
  '    $bmp = Await ($dec.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $tf, [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])',
  '    $res = Await ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])',
  '    $lines = @($res.Lines | ForEach-Object { $_.Text })',
  '    $out += [pscustomobject]@{ path = $p; text = ($lines -join [Environment]::NewLine) }',
  '    $stream.Dispose()',
  '  } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $out += [pscustomobject]@{ path = $p; text = $null; error = $e.Message } }',
  '}',
  '[Console]::Out.Write((ConvertTo-Json -InputObject @($out) -Compress -Depth 3))'
].join('\n');
let OCR_OK = null;
export async function windowsOCR(paths) {
  if (process.platform !== 'win32' || !paths.length || OCR_OK === false) return null;
  // 脚本作为 -Command 参数传入（经标准输入传多行脚本时 PowerShell 不执行）；路径必须是反斜杠的完整路径
  const r = await runProc('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', OCR_PS], { timeout: 20000 + paths.length * 8000, env: { ...process.env, KZ_OCR_FILES: JSON.stringify(paths.map(p => path.resolve(p))) } });
  const txt = r.out.toString('utf8').trim();
  try { const j = JSON.parse(txt.slice(txt.indexOf('['))); OCR_OK = true; return Array.isArray(j) ? j : [j]; }
  catch { if (/OcrEngine|WindowsRuntime|TypeNotFound/i.test(r.err)) OCR_OK = false; return null; }
}
/* Windows 中文 OCR 会在每个字（包括数字）之间加空格：中文行里只保留两个英文字母之间的空格 */
export function ocrSpaces(t) {
  return String(t).split(/\r?\n/).map(l => (l.match(/[一-鿿]/g) || []).length < 2 ? l
    : l.replace(/ +/g, (m, off, s) => /[A-Za-z]/.test(s[off - 1] || '') && /[A-Za-z]/.test(s[off + m.length] || '') ? ' ' : '')).join('\n');
}
/* 图片：先用本机 OCR（几秒、不联网）；读出的字太少或本机不支持时，再交给能看图的大模型 */
async function runImages(images, opts) {
  if (!images.length) return;
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'kz-ocr-'));
  try {
    const paths = [];
    for (const [i, im] of images.entries()) { const p = path.join(dir, 'img' + i + '.' + (im.ext || 'png')); await fsp.writeFile(p, im.buf); paths.push(p); }
    const res = await windowsOCR(paths);
    images.forEach((im, i) => { const t = res && res[i] && res[i].text; im.text = t ? fixRadicals(ocrSpaces(String(t))) : ''; im.how = t ? '本机 OCR' : ''; });
    const weak = images.filter(im => meaningful(im.text) < 20 && im.buf.length <= 7 << 20);
    if (weak.length && opts.vision) {
      for (let k = 0; k < weak.length; k += 4) {
        await Promise.all(weak.slice(k, k + 4).map(async im => {
          try { const t = fixRadicals(String(await opts.vision(im.buf, IMG_MIME[im.ext] || 'image/png') || '')); if (meaningful(t) > meaningful(im.text)) { im.text = t; im.how = '大模型识图'; } } catch {}
        }));
      }
    }
  } finally { fsp.rm(dir, { recursive: true, force: true }).catch(() => {}); }
  for (const im of images) {
    const d = im.target;
    if (im.text) {
      d.text = clipText(cjkSpaces(tidy((d.text ? d.text + (im.prefix || '\n') : '') + im.text)));
      d.chars = d.text.length; d.ok = meaningful(d.text) >= 8;
      d.note = (d.note && !/没有读到文字/.test(d.note) ? d.note + '；' : '') + '图片文字识别：' + im.how;
    } else if (!d.ok) d.note = (d.kind === '图片' ? '' : (d.note ? d.note + '；' : '')) + (process.platform === 'win32' ? '图片里没有识别出文字' : '本机不支持图片识别，请把文字粘贴进来');
  }
}

/* ================= 入口 ================= */
function sniff(name, b) {
  const ext = path.extname(name || '').toLowerCase(), h = b.subarray(0, 16).toString('latin1');
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4B && (b[2] === 3 || b[2] === 5 || b[2] === 7)) return 'zip';
  if (h.startsWith('%PDF-') || b.subarray(0, 1024).toString('latin1').includes('%PDF-')) return 'pdf';
  if (b.length >= 8 && b.readUInt32BE(0) === 0xD0CF11E0 && b.readUInt32BE(4) === 0xA1B11AE1) return 'ole';
  if (h.startsWith('{\\rtf')) return 'rtf';
  if (b[0] === 0x89 && h.slice(1, 4) === 'PNG') return 'png';
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'jpg';
  if (h.startsWith('GIF8')) return 'gif';
  if (h.startsWith('BM') && /\.bmp$/.test(ext)) return 'bmp';
  if (h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP') return 'webp';
  if (h.startsWith('II*\0') || h.startsWith('MM\0*')) return 'tif';
  if (/^ftyp(heic|heix|mif1|msf1)/.test(h.slice(4, 12))) return 'heic';
  if (/^\.(mp3|wav|m4a|aac|amr|flac|ogg|wma|mp4|mov|avi|mkv|wmv|flv|silk|opus)$/.test(ext) || h.startsWith('ID3') || h.slice(4, 8) === 'ftyp') return 'media';
  if (/^\.(rar|7z|gz|tgz|bz2|xz|tar)$/.test(ext) || h.startsWith('Rar!') || (b[0] === 0x37 && b[1] === 0x7A && b[2] === 0xBC) || (b[0] === 0x1F && b[1] === 0x8B)) return 'archive';
  if (/^\.(exe|dll|msi|bin|iso|dmg|apk|so)$/.test(ext) || h.startsWith('MZ')) return 'binary';
  return 'text';
}
export async function extractFile(name, buf, ctx, depth = 0) {
  const kind = sniff(name, buf);
  try {
    switch (kind) {
      case 'zip': return await fromZip(name, buf, ctx, depth);
      case 'pdf': return await fromPDF(name, buf, ctx);
      case 'ole': return fromOLE(name, buf);
      case 'rtf': return doc(name, 'RTF', rtfText(buf));
      case 'png': case 'jpg': case 'gif': case 'bmp': case 'webp': case 'tif': case 'heic': {
        const d = { name, kind: '图片', text: '', chars: 0, ok: false, note: '' };
        if (ctx) ctx.images.push({ name, buf, ext: kind, target: d, prefix: '' });
        return d;
      }
      case 'media': return fail(name, '音视频', '暂不支持录音和视频，请把内容转成文字后粘贴');
      case 'archive': return fail(name, '压缩包', '只支持 zip 压缩包，rar / 7z 请先解压');
      case 'binary': return fail(name, '其他', '这不是文档或图片');
      default: return await fromText(name, buf, ctx, depth);
    }
  } catch (e) { return fail(name, '资料', '读取失败：' + (e && e.message || e)); }
}
async function fromURL(url, ctx) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(url) ? url : 'https://' + url); } catch { return fail(url, '网页', '链接格式不对'); }
  if (!/^https?:$/.test(u.protocol)) return fail(url, '网页', '只支持 http / https 链接');
  const label = u.hostname + (u.pathname.length > 1 ? decodeURIComponent(u.pathname).slice(0, 40) : '');
  let text = '', note = '';
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,application/pdf,*/*;q=0.8', 'Accept-Language': 'zh-CN,zh;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(12000) });
    const ct = r.headers.get('content-type') || '';
    const buf = Buffer.from(await r.arrayBuffer()).subarray(0, 15 << 20);
    if (!/html|xml|text\/plain/i.test(ct) && buf.length) {
      const fname = decodeURIComponent(u.pathname.split('/').pop() || '') || u.hostname;
      const d = await extractFile(fname, buf, ctx, 1); d.name = label; return d;
    }
    text = htmlToText(decodeWith(buf, htmlCharset(buf, ct)));
    if (!r.ok) note = '网页返回 ' + r.status;
  } catch (e) { note = '直接读取失败（' + (e.name === 'TimeoutError' ? '超时' : e.message) + '）'; }
  if (meaningful(text) < 150 && ctx.opts.browser) {   // 内容靠脚本加载的网页：用本机浏览器渲染后再读
    const prof = await fsp.mkdtemp(path.join(os.tmpdir(), 'kz-dom-'));
    const r = await runProc(ctx.opts.browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--virtual-time-budget=8000', '--user-data-dir=' + prof, '--dump-dom', u.href], { timeout: 30000 });
    fsp.rm(prof, { recursive: true, force: true }).catch(() => {});
    const t2 = htmlToText(r.out.toString('utf8'));
    if (meaningful(t2) > meaningful(text)) { text = t2; note = '用本机浏览器渲染后读取'; }
  }
  return doc(label, '网页', text, note);
}
export function flatten(docs) {
  const out = [];
  for (const d of docs) { if (d.children) { if (d.text) out.push({ ...d, children: undefined }); else out.push({ ...d, children: undefined, summary: true }); out.push(...flatten(d.children)); } else out.push(d); }
  return out;
}
/* 读取全部资料：files [{name, buf}]，text 粘贴的文字，url 链接 */
export async function extractAll(input, opts = {}) {
  const t0 = Date.now(), ctx = { images: [], opts };
  const docs = [];
  for (const f of (input.files || []).slice(0, 30)) docs.push(await extractFile(String(f.name || '资料'), f.buf, ctx, 0));
  if (input.url && String(input.url).trim()) docs.push(await fromURL(String(input.url).trim(), ctx));
  if (input.text && String(input.text).trim()) docs.push(doc('粘贴的文字', '文字', String(input.text)));
  await runImages(ctx.images, opts);
  return { docs: flatten(docs).filter(d => !d.summary || !d.ok || d.text), ms: Date.now() - t0 };
}
/* 拼成交给大模型的资料包：每份资料按长度分配篇幅 */
export function buildCorpus(docs, cap = 16000) {
  const ok = docs.filter(d => d.ok && d.text);
  const total = ok.reduce((n, d) => n + d.text.length, 0);
  return ok.map((d, i) => {
    const share = total > cap ? Math.max(1200, Math.floor(cap * d.text.length / total)) : d.text.length;
    return '【资料 ' + (i + 1) + '：' + d.name + ' · ' + d.kind + '】\n' + (d.text.length > share ? d.text.slice(0, share) + '……（略）' : d.text);
  }).join('\n\n');
}
