import { File } from "expo-file-system";
import { router, useLocalSearchParams } from "expo-router";

import { EpfPassbookImportScreen } from "@/src/features/epfImport";
import type { ImportFileRef } from "@/src/services/import-export/importFileProbe";
import { withPendingFile } from "@/src/services/import-export/pendingImportFile";
import { pickDocuments } from "@/src/services/import-export/pickDocuments";

async function pickPassbooks() {
  try {
    const picked = await pickDocuments({ multiple: true, type: "application/pdf" });
    return picked.map(({ name, size, uri }) => ({ name, size: size ?? new File(uri).size, uri }));
  } catch (error) {
    if (/cancelled|canceled/iu.test(error instanceof Error ? error.message : "")) return [];
    throw error;
  }
}

// A passbook chosen under "Import a file" (#771), read first; later picks use the system picker.
const pickPendingOrPassbooks = withPendingFile(
  async (file: ImportFileRef) => [{ name: file.name, size: file.size ?? new File(file.uri).size, uri: file.uri }],
  pickPassbooks,
);

export default function EpfImportRoute() {
  const { file } = useLocalSearchParams<{ file?: string }>();
  return (
    <EpfPassbookImportScreen
      autoSelect={file === "1"}
      onBack={() => router.back()}
      onComplete={(accountId) => router.replace({ pathname: "/epf-account", params: { accountId } })}
      pickPassbooks={async () => (await (file === "1" ? pickPendingOrPassbooks : pickPassbooks)()) ?? []}
    />
  );
}
