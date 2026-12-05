import { File } from "expo-file-system";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo } from "react";

import { DepositoryCheckScreen } from "@/src/features/depositoryCheck";
import type { ImportFileRef } from "@/src/services/import-export/importFileProbe";
import { withPendingFile } from "@/src/services/import-export/pendingImportFile";
import { pickDocument } from "@/src/services/import-export/pickDocuments";

async function pickStatement() {
  try {
    const picked = await pickDocument("application/pdf");
    return picked ? { name: picked.name, size: picked.size ?? new File(picked.uri).size, uri: picked.uri } : null;
  } catch (error) {
    if (/cancelled|canceled/iu.test(error instanceof Error ? error.message : "")) return null;
    throw error;
  }
}

/** The statement shared to CogVest or chosen under "Import a file" (#960). */
async function readPendingStatement(file: ImportFileRef) {
  return { name: file.name, size: file.size ?? new File(file.uri).size, uri: file.uri };
}

/** Checks CogVest against a CDSL statement (#952). */
export default function DepositoryCheckRoute() {
  // Set by "Import a file" (#960): the statement is already chosen.
  const params = useLocalSearchParams<{ file?: string }>();
  const fromImportFile = params.file === "1";
  const pickFile = useMemo(
    () => fromImportFile ? async () => (await withPendingFile(readPendingStatement, pickStatement)()) ?? null : pickStatement,
    [fromImportFile],
  );
  return (
    <DepositoryCheckScreen
      autoChoose={fromImportFile}
      onAddHolding={(prefill) => router.push({ pathname: "/add-holding", params: prefill })}
      onBack={() => router.back()}
      onOpenHolding={(assetId) => router.push({ pathname: "/holding-transactions", params: { assetId } })}
      pickFile={pickFile}
    />
  );
}
