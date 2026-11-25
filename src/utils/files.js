export const MAX_MB = 50;

export function isPdf(file) {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
}

export function filterFiles(files) {
  const valid = [];
  const rejected = [];
  for (const f of files) {
    if (!isPdf(f)) rejected.push(`${f.name}: not a PDF`);
    else if (f.size > MAX_MB * 1024 * 1024) rejected.push(`${f.name}: larger than ${MAX_MB} MB`);
    else valid.push(f);
  }
  return { valid, rejected };
}

export const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);
