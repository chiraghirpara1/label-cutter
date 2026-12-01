import Papa from 'papaparse';
import readXlsxFile, { readSheetNames } from 'read-excel-file';
import { matrixToTable } from './normalize.js';

const isXlsx = (f) => f.name.toLowerCase().endsWith('.xlsx');
const isCsv = (f) => f.name.toLowerCase().endsWith('.csv');

export async function readSheets(file) {
  return isXlsx(file) ? readSheetNames(file) : [];
}

export async function readTable(file, sheet) {
  let matrix;
  if (isCsv(file)) {
    matrix = await new Promise((resolve, reject) =>
      Papa.parse(file, { skipEmptyLines: true, complete: (r) => resolve(r.data), error: reject }),
    );
  } else if (isXlsx(file)) {
    matrix = await readXlsxFile(file, sheet ? { sheet } : undefined);
  } else {
    throw new Error('Only .xlsx or .csv files are supported (save .xls files as .xlsx first)');
  }
  return matrixToTable(matrix);
}
