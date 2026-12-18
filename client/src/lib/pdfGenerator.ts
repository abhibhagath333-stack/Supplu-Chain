function toPdfSafeText(input: string): string {
  return String(input || '')
    .replace(/₹/g, 'INR ')
    .replace(/→/g, '->')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = String(text || '')
    .replace(/₹/g, 'INR ')
    .replace(/→/g, '->')
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    .replace(/•/g, '|')
    .replace(/[^\x20-\x7E]/g, ' ')
    .trim();
  if (!clean) return ['—'];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface PdfSection {
  heading: string;
  rows: Array<{ label: string; value: string }>;
}

export function buildStructuredPdfBytes(params: {
  title: string;
  subtitle: string;
  summary: string;
  sections: PdfSection[];
  footer: string;
}): Uint8Array {
  const pageWidth = 595;
  const pageHeight = 842;
  const marginX = 42;
  const contentWidth = pageWidth - marginX * 2;

  const pagesCmds: string[][] = [[]];
  let cmds = pagesCmds[0];
  let y = pageHeight - 42;

  const newPage = () => {
    cmds = [];
    pagesCmds.push(cmds);
    y = pageHeight - 48;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed < 54) {
      newPage();
    }
  };

  // Header Banner
  cmds.push('0.059 0.09 0.165 rg'); // #0F172A
  cmds.push(`${marginX} ${y - 64} ${contentWidth} 64 re f`);

  cmds.push('1 1 1 rg');
  cmds.push('BT');
  cmds.push('/F2 13 Tf');
  cmds.push(`${marginX + 14} ${y - 24} Td`);
  cmds.push(`(${toPdfSafeText(params.title)}) Tj`);
  cmds.push('ET');

  cmds.push('0.80 0.86 0.96 rg');
  cmds.push('BT');
  cmds.push('/F1 9 Tf');
  cmds.push(`${marginX + 14} ${y - 44} Td`);
  cmds.push(`(${toPdfSafeText(params.subtitle)}) Tj`);
  cmds.push('ET');

  y -= 82;

  // Summary Box
  const summaryLines = wrapText(params.summary, 86);
  const summaryBoxHeight = Math.max(32, summaryLines.length * 14 + 14);
  ensureSpace(summaryBoxHeight + 10);

  cmds.push('0.937 0.965 1 rg'); // #EFF6FF
  cmds.push(`${marginX} ${y - summaryBoxHeight} ${contentWidth} ${summaryBoxHeight} re f`);
  cmds.push('0.749 0.859 0.996 RG');
  cmds.push('0.8 w');
  cmds.push(`${marginX} ${y - summaryBoxHeight} ${contentWidth} ${summaryBoxHeight} re S`);

  cmds.push('0.059 0.09 0.165 rg');
  let sy = y - 16;
  for (const line of summaryLines) {
    cmds.push('BT');
    cmds.push('/F1 9.5 Tf');
    cmds.push(`${marginX + 10} ${sy} Td`);
    cmds.push(`(${toPdfSafeText(line)}) Tj`);
    cmds.push('ET');
    sy -= 14;
  }

  y -= summaryBoxHeight + 18;

  // Sections
  for (const section of params.sections) {
    ensureSpace(46);

    // Section heading bar
    cmds.push('0.945 0.961 0.976 rg');
    cmds.push(`${marginX} ${y - 20} ${contentWidth} 20 re f`);
    cmds.push('0.118 0.251 0.686 rg');
    cmds.push('BT');
    cmds.push('/F2 9.5 Tf');
    cmds.push(`${marginX + 8} ${y - 14} Td`);
    cmds.push(`(${toPdfSafeText(section.heading.toUpperCase())}) Tj`);
    cmds.push('ET');

    y -= 26;

    for (const row of section.rows) {
      const valueLines = wrapText(row.value, 62);
      const rowHeight = Math.max(20, valueLines.length * 13 + 7);
      ensureSpace(rowHeight + 4);

      // Subtle bottom divider
      cmds.push('0.886 0.91 0.941 RG');
      cmds.push('0.5 w');
      cmds.push(`${marginX} ${y - rowHeight} m ${marginX + contentWidth} ${y - rowHeight} l S`);

      cmds.push('0.392 0.455 0.545 rg');
      cmds.push('BT');
      cmds.push('/F2 8.5 Tf');
      cmds.push(`${marginX + 8} ${y - 13} Td`);
      cmds.push(`(${toPdfSafeText(row.label)}) Tj`);
      cmds.push('ET');

      cmds.push('0.059 0.09 0.165 rg');
      let vy = y - 13;
      for (const vLine of valueLines) {
        cmds.push('BT');
        cmds.push('/F1 9 Tf');
        cmds.push(`${marginX + 150} ${vy} Td`);
        cmds.push(`(${toPdfSafeText(vLine)}) Tj`);
        cmds.push('ET');
        vy -= 13;
      }

      y -= rowHeight;
    }

    y -= 14;
  }

  // Footer on each page
  pagesCmds.forEach((pageCmd, idx) => {
    pageCmd.push('0.45 0.5 0.58 rg');
    pageCmd.push('BT');
    pageCmd.push('/F1 8 Tf');
    pageCmd.push(`${marginX} 26 Td`);
    pageCmd.push(
      `(${toPdfSafeText(`${params.footer}  |  Page ${idx + 1} of ${pagesCmds.length}`)}) Tj`
    );
    pageCmd.push('ET');
  });

  // Assemble PDF 1.4 objects
  const objects: string[] = [];
  const addObj = (body: string): number => {
    objects.push(body);
    return objects.length;
  };

  // Reserve 1 (Catalog) and 2 (Pages)
  addObj(''); // 1
  addObj(''); // 2
  const fontRegularId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const fontBoldId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');

  const pageIds: number[] = [];
  for (const pageCmd of pagesCmds) {
    const stream = pageCmd.join('\n');
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  }

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  objects.forEach((body, idx) => {
    offsets.push(pdf.length);
    pdf += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}
