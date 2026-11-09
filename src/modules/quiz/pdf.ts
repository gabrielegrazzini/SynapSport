export async function extractPdf(file: File): Promise<string> {
  if (file.size > 15 * 1024 * 1024)
    throw new Error('Scegli un PDF di dimensioni inferiori a 15 MB.');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (
    await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  ).default;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    useSystemFonts: true,
  });
  try {
    const doc = await task.promise;
    if (doc.numPages > 60)
      throw new Error('Il PDF supera 60 pagine. Dividilo in parti più piccole.');
    const pages: string[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      pages.push(
        content.items
          .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
          .join(''),
      );
      page.cleanup();
    }
    const text = pages.join('\n\n').trim();
    if (!text)
      throw new Error(
        'Questo PDF non contiene testo estraibile. Le scansioni richiedono OCR, non incluso in questa versione.',
      );
    if (text.length > 200_000) throw new Error('Troppo testo: scegli un capitolo più breve.');
    return text;
  } finally {
    await task.destroy();
  }
}
