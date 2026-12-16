# Tools and their source files

The file that does the main work of each tool. It may import other files of this repository.

| Tool | Main file |
| --- | --- |
| [CSV Viewer](https://privatecsv.com/csv-viewer) | [`src/lib/csv/viewer.ts`](src/lib/csv/viewer.ts) |
| [Split CSV](https://privatecsv.com/split-csv) | [`src/lib/csv/splitter.ts`](src/lib/csv/splitter.ts) |
| [Merge CSV](https://privatecsv.com/merge-csv-files) | [`src/lib/csv/merger.ts`](src/lib/csv/merger.ts) |
| [CSV Validator](https://privatecsv.com/csv-validator) | [`src/lib/csv/validator.ts`](src/lib/csv/validator.ts) |
| [Extract Columns](https://privatecsv.com/extract-csv-columns) | [`src/lib/csv/extractor.ts`](src/lib/csv/extractor.ts) |
| [Compare CSV](https://privatecsv.com/compare-csv-files) | [`src/lib/csv/comparer.ts`](src/lib/csv/comparer.ts) |
| [XML to CSV](https://privatecsv.com/xml-to-csv) | [`src/lib/xml/xml-to-csv.ts`](src/lib/xml/xml-to-csv.ts) |
| [CSV to XML](https://privatecsv.com/csv-to-xml) | [`src/lib/xml/csv-to-xml.ts`](src/lib/xml/csv-to-xml.ts) |
| [JSON to CSV](https://privatecsv.com/json-to-csv) | [`src/workers/json-to-csv.worker.ts`](src/workers/json-to-csv.worker.ts) |
| [JSONL to CSV](https://privatecsv.com/jsonl-to-csv) | [`src/workers/json-to-csv.worker.ts`](src/workers/json-to-csv.worker.ts) |
| [JSON to Excel](https://privatecsv.com/json-to-excel) | [`src/workers/json-to-excel.worker.ts`](src/workers/json-to-excel.worker.ts) |
| [Excel to JSON](https://privatecsv.com/excel-to-json) | [`src/workers/excel-to-json.worker.ts`](src/workers/excel-to-json.worker.ts) |
| [Excel to CSV](https://privatecsv.com/excel-to-csv) | [`src/workers/excel-to-csv.worker.ts`](src/workers/excel-to-csv.worker.ts) |
| [CSV to Excel](https://privatecsv.com/csv-to-excel) | [`src/workers/csv-to-excel.worker.ts`](src/workers/csv-to-excel.worker.ts) |
| [CSV to JSON](https://privatecsv.com/csv-to-json) | [`src/lib/json/csv-to-json.ts`](src/lib/json/csv-to-json.ts) |
| [CSV to PDF](https://privatecsv.com/csv-to-pdf) | [`src/lib/pdf/csv-to-pdf.ts`](src/lib/pdf/csv-to-pdf.ts) |
| [PDF to CSV](https://privatecsv.com/pdf-to-csv) | [`src/lib/pdf/pdf-to-csv.ts`](src/lib/pdf/pdf-to-csv.ts) |
| [VCF to CSV](https://privatecsv.com/vcf-to-csv) | [`src/lib/vcard/vcard.ts`](src/lib/vcard/vcard.ts) |
| [CSV to VCF](https://privatecsv.com/csv-to-vcf) | [`src/lib/vcard/vcard.ts`](src/lib/vcard/vcard.ts) |
| [CSV to QBO](https://privatecsv.com/csv-to-qbo) | [`src/lib/bank/ofx.ts`](src/lib/bank/ofx.ts) |
| [QBO to CSV](https://privatecsv.com/qbo-to-csv) | [`src/lib/bank/ofx.ts`](src/lib/bank/ofx.ts) |
| [CSV to IIF](https://privatecsv.com/csv-to-iif) | [`src/lib/bank/iif.ts`](src/lib/bank/iif.ts) |
| [IIF to CSV](https://privatecsv.com/iif-to-csv) | [`src/lib/bank/iif.ts`](src/lib/bank/iif.ts) |
| [CSV to QIF](https://privatecsv.com/csv-to-qif) | [`src/lib/bank/qif.ts`](src/lib/bank/qif.ts) |
| [QIF to CSV](https://privatecsv.com/qif-to-csv) | [`src/lib/bank/qif.ts`](src/lib/bank/qif.ts) |
| [KML to CSV](https://privatecsv.com/kml-to-csv) | [`src/lib/geo/kml.ts`](src/lib/geo/kml.ts) |
| [CSV to KML](https://privatecsv.com/csv-to-kml) | [`src/lib/geo/kml.ts`](src/lib/geo/kml.ts) |
| [ICS to CSV](https://privatecsv.com/ics-to-csv) | [`src/lib/calendar/ics.ts`](src/lib/calendar/ics.ts) |
| [CSV to ICS](https://privatecsv.com/csv-to-ics) | [`src/lib/calendar/ics.ts`](src/lib/calendar/ics.ts) |
| [Parquet to CSV](https://privatecsv.com/parquet-to-csv) | [`src/lib/parquet/parquet.ts`](src/lib/parquet/parquet.ts) |
| [CSV to Parquet](https://privatecsv.com/csv-to-parquet) | [`src/lib/parquet/parquet.ts`](src/lib/parquet/parquet.ts) |
| [Parquet Viewer](https://privatecsv.com/parquet-viewer) | [`src/lib/parquet/parquet.ts`](src/lib/parquet/parquet.ts) |
| [TXT to CSV](https://privatecsv.com/txt-to-csv) | [`src/lib/text/txt.ts`](src/lib/text/txt.ts) |
| [CSV to TXT](https://privatecsv.com/csv-to-txt) | [`src/lib/text/txt.ts`](src/lib/text/txt.ts) |
| [Column to Comma List](https://privatecsv.com/column-to-comma-separated-list) | [`src/lib/text/list.ts`](src/lib/text/list.ts) |
| [TSV to CSV](https://privatecsv.com/tsv-to-csv) | [`src/lib/table/tsv.ts`](src/lib/table/tsv.ts) |
| [CSV to TSV](https://privatecsv.com/csv-to-tsv) | [`src/lib/table/tsv.ts`](src/lib/table/tsv.ts) |
| [CSV to Markdown](https://privatecsv.com/csv-to-markdown) | [`src/lib/table/markdown.ts`](src/lib/table/markdown.ts) |
| [Markdown to CSV](https://privatecsv.com/markdown-to-csv) | [`src/lib/table/markdown.ts`](src/lib/table/markdown.ts) |
| [HTML Table to CSV](https://privatecsv.com/html-table-to-csv) | [`src/lib/table/html.ts`](src/lib/table/html.ts) |
| [CSV to HTML](https://privatecsv.com/csv-to-html) | [`src/lib/table/html.ts`](src/lib/table/html.ts) |
| [Merge Excel Files](https://privatecsv.com/merge-excel-files) | [`src/lib/excel/merge.ts`](src/lib/excel/merge.ts) |
| [XLS to CSV](https://privatecsv.com/xls-to-csv) | [`src/workers/excel-to-csv.worker.ts`](src/workers/excel-to-csv.worker.ts) |
| [Numbers to Excel](https://privatecsv.com/numbers-to-excel) | [`src/workers/numbers-to-excel.worker.ts`](src/workers/numbers-to-excel.worker.ts) |
| [Numbers to CSV](https://privatecsv.com/numbers-to-csv) | [`src/workers/excel-to-csv.worker.ts`](src/workers/excel-to-csv.worker.ts) |
| [Excel to XML](https://privatecsv.com/excel-to-xml) | [`src/workers/excel-to-xml.worker.ts`](src/workers/excel-to-xml.worker.ts) |
| [XML to Excel](https://privatecsv.com/xml-to-excel) | [`src/workers/xml-to-excel.worker.ts`](src/workers/xml-to-excel.worker.ts) |
| [JSON Formatter](https://privatecsv.com/json-formatter) | [`src/lib/json/tools.ts`](src/lib/json/tools.ts) |
| [Compare JSON](https://privatecsv.com/compare-json) | [`src/lib/json/tools.ts`](src/lib/json/tools.ts) |
| [JSON Unescape](https://privatecsv.com/json-unescape) | [`src/lib/json/tools.ts`](src/lib/json/tools.ts) |
| [YAML to JSON](https://privatecsv.com/yaml-to-json) | [`src/lib/json/yaml.ts`](src/lib/json/yaml.ts) |
| [XML to JSON](https://privatecsv.com/xml-to-json) | [`src/lib/json/xml-to-json.ts`](src/lib/json/xml-to-json.ts) |
| [CSV Formatter](https://privatecsv.com/csv-formatter) | [`src/lib/csv/formatter.ts`](src/lib/csv/formatter.ts) |
| [CSV Generator](https://privatecsv.com/csv-generator) | [`src/lib/csv/generator.ts`](src/lib/csv/generator.ts) |
| [CSV Compressor](https://privatecsv.com/compress-csv) | [`src/lib/csv/compress.ts`](src/lib/csv/compress.ts) |
| [KMZ to CSV](https://privatecsv.com/kmz-to-csv) | [`src/lib/geo/kmz.ts`](src/lib/geo/kmz.ts) |
