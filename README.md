# Flipkart Label Cutter

A free, browser-based tool that cuts Flipkart shipping labels out of the
downloaded PDF. It removes the invoice and gives you only the labels,
ready to print on a label roll.

![Screenshot](docs/screenshot.png)

## Features
- Upload one or many Flipkart label PDFs
- Output contains only the label (238 x 365 pt), one label per page
- Optional **Sort by SKU**, so identical SKUs are grouped together
- SKU-wise count after generating
- 100% private: files are processed in your browser, nothing is uploaded

## Tech stack
Vite, vanilla JavaScript, pdf-lib, pdf.js, Vitest

## Run locally
```bash
npm install
npm test
npm run dev
```

## Build
```bash
npm run build
```

## Live demo
https://chiraghirpara1.github.io/label-cutter/

## Note
Flipkart label position is fixed in `src/core/flipkart.js`.
If Flipkart changes its PDF layout, update the values there.