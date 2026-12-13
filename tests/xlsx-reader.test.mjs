import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync, zipSync } from "fflate";
import { readXlsxSheets } from "../lib/xlsx-reader.ts";

const encoder = new TextEncoder();
const xml = (value) => encoder.encode(value);

test("reads XLSX shared strings, rich text, sparse cells, booleans, and dates", () => {
  const workbook = zipSync({
    "xl/workbook.xml": xml('<workbook xmlns:r="urn:rel"><sheets><sheet name="Overview" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": xml('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/sharedStrings.xml": xml('<sst><si><t>Ledgerline</t></si><si><r><t>Rich </t></r><r><t>text</t></r></si></sst>'),
    "xl/styles.xml": xml('<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>'),
    "xl/worksheets/sheet1.xml": xml('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="3"><c r="A3" t="b"><v>1</v></c><c r="B3" s="1"><v>46234</v></c></row></sheetData></worksheet>'),
  });

  assert.deepEqual(readXlsxSheets(unzipSync(workbook)), [{
    sheet: "Overview",
    rows: [
      ["Ledgerline", null, "Rich text"],
      [null, null, null],
      [true, new Date("2026-07-31T00:00:00.000Z"), null],
    ],
  }]);
});

test("rejects ZIPs without workbook relationships", () => {
  assert.throws(() => readXlsxSheets({}), /Not a valid XLSX workbook/);
});
