const MARKER = /\[([A-Za-z0-9_.-]{1,160})\]$/;

/**
 * The title as the index gets it. LightRAG keeps only this name with the text and refuses a second
 * document of the same name, so the name ends with the id of the document in the index.
 */
export function indexedTitle(title: string, lightragDocId: string): string {
  return `${title} [${lightragDocId}]`;
}

/** The id in the `filePath` of a citation. Undefined: MEMORA did not put that document there. */
export function citedDocId(filePath: string): string | undefined {
  return MARKER.exec(filePath.trim())?.[1];
}
