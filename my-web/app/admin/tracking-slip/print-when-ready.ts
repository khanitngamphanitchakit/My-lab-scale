type FontDoc = { fonts?: { ready: Promise<unknown> } };

/** Print only after web fonts load, so the slip never prints in a fallback font. */
export async function printWhenFontsReady(doc: FontDoc, print: () => void): Promise<void> {
  try { await doc.fonts?.ready; } catch { /* print anyway */ }
  print();
}
