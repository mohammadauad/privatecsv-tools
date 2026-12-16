# PrivateCSV tools

The code that reads, converts, compares and checks files on [privatecsv.com](https://privatecsv.com), a set of free CSV, Excel, JSON, XML and Parquet tools.

Every tool on the site works in your browser, and files are never uploaded. This repository is here so you can read the code and check that for yourself.

## Where to look

- [TOOLS.md](TOOLS.md) lists every tool with the file that does its main work.
- `src/workers/` holds the Web Workers. Most tools hand your file to one of these, so large files do not freeze the page.
- `src/lib/` holds the readers and writers, one folder per format.
- `src/lib/tools/registry.ts` holds the examples shown on the site. The tests run the code on them.

The pages and the interface of the site are not in this repository.

## Check that nothing is uploaded

Reading code is one half. A public repository cannot prove which version a website runs, so check the live site too:

1. Open a tool on privatecsv.com, then open the developer tools of your browser (F12) and go to the Network tab.
2. Load a file and run the tool.
3. Look at the requests. None of them carries your file.
4. Turn off your connection and run the tool again. After one use it keeps working offline.

In this code, search for `fetch(`. There is one call: `src/workers/csv-to-pdf.worker.ts` downloads a font from the site when a PDF needs characters outside basic Latin. No file data goes with it.

## Run the tests

```
pnpm install
pnpm test
pnpm typecheck
```

## Reporting a problem

Open an issue with a small example that shows it. Please do not attach real data: replace names, e-mail addresses and amounts first.

The code is copied here from the site's own repository, so accepted changes are applied there first and come back with the next copy.

## Built with

[Papa Parse](https://www.papaparse.com/), [SheetJS Community Edition](https://sheetjs.com/), [saxes](https://github.com/lddubeau/saxes), [jsPDF](https://github.com/parallax/jsPDF), [pdf.js](https://mozilla.github.io/pdf.js/), [hyparquet](https://github.com/hyparam/hyparquet), [fflate](https://github.com/101arrowz/fflate) and [yaml](https://eemeli.org/yaml/).

The vCard code is also available as a package: [vcard-csv](https://github.com/mohammadauad/vcard-csv).

## License

[MIT](LICENSE). The Liberation Sans fonts in `public/fonts/`, used for PDF output, keep [their own license](public/fonts/LICENSE-LiberationSans.txt); their source is at [liberationfonts](https://github.com/liberationfonts).
