import { parseCdslStatement, type CdslParseResult } from "@/src/domain/depositoryStatement/cdslCas";

import { extractCasPdfLocally, type CasPdfExtractionRuntime, type CasPdfSourceFile } from "./casPdfExtraction";

/**
 * Reads a CDSL statement PDF on the device (#952). The password is passed
 * straight to the PDF reader and never kept; only the parsed holdings return.
 */
export async function readDepositoryStatement({
  extractionRuntime,
  password,
  source,
}: {
  extractionRuntime?: CasPdfExtractionRuntime;
  password?: string;
  source: CasPdfSourceFile;
}): Promise<CdslParseResult> {
  const result = await extractCasPdfLocally({
    consumeText: (text) => parseCdslStatement(text),
    password,
    runtime: extractionRuntime,
    source,
  });
  return result.value;
}
