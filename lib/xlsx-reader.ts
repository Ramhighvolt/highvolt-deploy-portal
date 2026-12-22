import { SaxesParser } from "saxes";

type XmlNode = {
  name: string;
  attributes: Record<string, string>;
  children: XmlNode[];
  text: string;
};

type SheetData = { sheet: string; rows: (string | number | boolean | Date | null)[][] };

function parseXml(source: Uint8Array): XmlNode {
  const text = new TextDecoder().decode(source);
  const stack: XmlNode[] = [];
  let root: XmlNode | undefined;
  const parser = new SaxesParser();
  parser.on("opentag", (tag) => {
    const node: XmlNode = {
      name: tag.name.split(":").at(-1) ?? tag.name,
      attributes: tag.attributes as Record<string, string>,
      children: [],
      text: "",
    };
    const parent = stack.at(-1);
    if (parent) parent.children.push(node);
    else root = node;
    stack.push(node);
  });
  parser.on("text", (value) => {
    const node = stack.at(-1);
    if (node) node.text += value;
  });
  parser.on("cdata", (value) => {
    const node = stack.at(-1);
    if (node) node.text += value;
  });
  parser.on("closetag", () => stack.pop());
  parser.write(text).close();
  if (!root) throw new Error("Invalid XLSX XML");
  return root;
}

function child(node: XmlNode | undefined, name: string): XmlNode | undefined {
  return node?.children.find((entry) => entry.name === name);
}

function children(node: XmlNode | undefined, name: string): XmlNode[] {
  return node?.children.filter((entry) => entry.name === name) ?? [];
}

function descendants(node: XmlNode | undefined, name: string): XmlNode[] {
  if (!node) return [];
  return node.children.flatMap((entry) => [
    ...(entry.name === name ? [entry] : []),
    ...descendants(entry, name),
  ]);
}

function joinPath(base: string, target: string): string {
  const parts = (target.startsWith("/") ? target.slice(1) : `${base}/${target}`).split("/");
  const normalized: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") normalized.pop();
    else normalized.push(part);
  }
  return normalized.join("/");
}

function columnIndex(reference: string): number {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase();
  if (!letters) return 0;
  return [...letters].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

function dateStyleIds(styles: XmlNode | undefined): Set<number> {
  const custom = new Map<number, string>();
  for (const entry of children(child(styles, "numFmts"), "numFmt")) {
    custom.set(Number(entry.attributes.numFmtId), entry.attributes.formatCode ?? "");
  }
  const dateIds = new Set<number>();
  for (const [id, format] of custom) {
    const unquoted = format.replace(/"[^"]*"|\\./g, "").toLowerCase();
    if (/[ymd]/.test(unquoted)) dateIds.add(id);
  }
  return new Set(children(child(styles, "cellXfs"), "xf").flatMap((xf, index) => {
    const numFmtId = Number(xf.attributes.numFmtId ?? 0);
    return BUILTIN_DATE_FORMATS.has(numFmtId) || dateIds.has(numFmtId) ? [index] : [];
  }));
}

function valueForCell(cell: XmlNode, sharedStrings: string[], dateStyles: Set<number>): string | number | boolean | Date | null {
  const type = cell.attributes.t;
  if (type === "inlineStr") return descendants(child(cell, "is"), "t").map((entry) => entry.text).join("");
  const raw = child(cell, "v")?.text ?? "";
  if (type === "s") return sharedStrings[Number(raw)] ?? "";
  if (type === "b") return raw === "1";
  if (type === "str" || type === "e") return raw;
  if (!raw) return null;
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return raw;
  if (dateStyles.has(Number(cell.attributes.s ?? -1))) {
    return new Date(Date.UTC(1899, 11, 30) + numeric * 86_400_000);
  }
  return numeric;
}

/** Reads workbook values from an XLSX ZIP without extracting files to disk. */
export function readXlsxSheets(zip: Record<string, Uint8Array>): SheetData[] {
  const workbookBytes = zip["xl/workbook.xml"];
  const relsBytes = zip["xl/_rels/workbook.xml.rels"];
  if (!workbookBytes || !relsBytes) throw new Error("Not a valid XLSX workbook");

  const workbook = parseXml(workbookBytes);
  const rels = parseXml(relsBytes);
  const targets = new Map(children(rels, "Relationship").map((entry) => [
    entry.attributes.Id,
    joinPath("xl", entry.attributes.Target ?? ""),
  ]));
  const strings = zip["xl/sharedStrings.xml"]
    ? children(parseXml(zip["xl/sharedStrings.xml"]), "si").map((item) => descendants(item, "t").map((entry) => entry.text).join(""))
    : [];
  const dates = dateStyleIds(zip["xl/styles.xml"] ? parseXml(zip["xl/styles.xml"]) : undefined);

  return children(child(workbook, "sheets"), "sheet").flatMap((sheet) => {
    const target = targets.get(sheet.attributes["r:id"] ?? sheet.attributes.id ?? "");
    const sheetBytes = target ? zip[target] : undefined;
    if (!target || !sheetBytes) return [];
    const worksheet = parseXml(sheetBytes);
    const rowMap = new Map<number, Map<number, string | number | boolean | Date | null>>();
    let nextRow = 0;
    let maxRow = 0;
    let maxColumn = 0;
    for (const rowNode of children(child(worksheet, "sheetData"), "row")) {
      const rowNumber = Number(rowNode.attributes.r) || nextRow + 1;
      nextRow = rowNumber;
      maxRow = Math.max(maxRow, rowNumber);
      const row = rowMap.get(rowNumber - 1) ?? new Map();
      let nextColumn = 0;
      for (const cell of children(rowNode, "c")) {
        const column = cell.attributes.r ? columnIndex(cell.attributes.r) : nextColumn;
        nextColumn = column + 1;
        maxColumn = Math.max(maxColumn, column + 1);
        row.set(column, valueForCell(cell, strings, dates));
      }
      rowMap.set(rowNumber - 1, row);
    }
    const rows = Array.from({ length: maxRow }, (_, rowIndex) =>
      Array.from({ length: maxColumn }, (_, column) => rowMap.get(rowIndex)?.get(column) ?? null),
    );
    return [{ sheet: sheet.attributes.name ?? "Sheet", rows }];
  });
}
