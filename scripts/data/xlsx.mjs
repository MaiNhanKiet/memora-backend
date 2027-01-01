// Reads the cell values of an .xlsx file. Only node:zlib, so the loader needs no new package.
// Formulas give the value Excel saved with them.
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;

/** name -> text, for the XML parts of the archive. */
function unzip(bytes) {
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== END_OF_DIRECTORY) end -= 1;
  if (end < 0) throw new Error('không phải file .xlsx');
  const parts = new Map();
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left -= 1) {
    if (bytes.readUInt32LE(at) !== DIRECTORY_ENTRY)
      throw new Error('file .xlsx bị hỏng');
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const name = bytes.toString('utf8', at + 46, at + 46 + nameLength);
    const local = bytes.readUInt32LE(at + 42);
    if (/\.(xml|rels)$/.test(name)) {
      const start =
        local +
        30 +
        bytes.readUInt16LE(local + 26) +
        bytes.readUInt16LE(local + 28);
      const data = bytes.subarray(start, start + size);
      parts.set(
        name,
        (method === 0 ? data : inflateRawSync(data)).toString('utf8'),
      );
    }
    at +=
      46 +
      nameLength +
      bytes.readUInt16LE(at + 30) +
      bytes.readUInt16LE(at + 32);
  }
  return parts;
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (text) =>
  text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) =>
    hex
      ? String.fromCodePoint(parseInt(hex, 16))
      : dec
        ? String.fromCodePoint(Number(dec))
        : (NAMED[name] ?? all),
  );
const attribute = (tag, name) => {
  const found = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return found ? decode(found[1]) : undefined;
};
/** All runs of a text, without the reading aids (`rPh`) of East Asian text. */
const textOf = (xml) =>
  [
    ...xml
      .replace(/<rPh[\s\S]*?<\/rPh>/g, '')
      .matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g),
  ]
    .map((run) => decode(run[1]))
    .join('');

const columnIndex = (letters) =>
  [...letters].reduce(
    (sum, letter) => sum * 26 + letter.charCodeAt(0) - 64,
    0,
  ) - 1;

function readRows(xml, shared) {
  const rows = [];
  for (const [, tag, inner = ''] of xml.matchAll(
    /<c((?:\s[^>]*?)?)(?:\/>|>([\s\S]*?)<\/c>)/g,
  )) {
    const [, letters, number] = /^([A-Z]+)(\d+)$/.exec(attribute(tag, 'r'));
    const type = attribute(tag, 't') ?? 'n';
    const raw = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(inner)?.[1];
    let value = null;
    if (type === 'inlineStr') value = textOf(inner);
    else if (raw === undefined) value = null;
    else if (type === 's') value = shared[Number(raw)];
    else if (type === 'n') value = Number(raw);
    else if (type === 'b') value = raw === '1';
    else value = decode(raw);
    if (typeof value === 'string')
      value = value.trim() === '' ? null : value.trim();
    (rows[Number(number) - 1] ??= [])[columnIndex(letters)] = value;
  }
  return rows;
}

/** sheet name -> rows, each an array of string, number, boolean or null. */
export function readWorkbook(file) {
  const parts = unzip(readFileSync(file));
  const shared = [
    ...(parts.get('xl/sharedStrings.xml') ?? '').matchAll(
      /<si>([\s\S]*?)<\/si>/g,
    ),
  ].map((item) => textOf(item[1]));
  const targets = new Map(
    [
      ...parts
        .get('xl/_rels/workbook.xml.rels')
        .matchAll(/<Relationship\s([^>]*)>/g),
    ].map(([, tag]) => [
      attribute(tag, 'Id'),
      attribute(tag, 'Target').replace(/^\/?(xl\/)?/, 'xl/'),
    ]),
  );
  return new Map(
    [...parts.get('xl/workbook.xml').matchAll(/<sheet\s([^>]*)>/g)].map(
      ([, tag]) => [
        attribute(tag, 'name'),
        readRows(parts.get(targets.get(attribute(tag, 'r:id'))), shared),
      ],
    ),
  );
}
