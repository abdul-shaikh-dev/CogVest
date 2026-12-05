import { router } from "expo-router";

import { ImportFileScreen } from "@/src/features/importFile";
import { probeImportFile, type ImportFileRef } from "@/src/services/import-export/importFileProbe";
import { setPendingImportFile, takePendingImportFile } from "@/src/services/import-export/pendingImportFile";
import { pickDocument } from "@/src/services/import-export/pickDocuments";

async function pickFile(): Promise<ImportFileRef | undefined> {
  try {
    return await pickDocument("*/*");
  } catch (error) {
    if (/cancelled|canceled/iu.test(error instanceof Error ? error.message : "")) return undefined;
    throw error;
  }
}

/** "Import a file" and the share target (#771). */
export default function ImportFileRoute() {
  return (
    <ImportFileScreen
      onBack={() => { if (router.canGoBack()) router.back(); else router.replace("/(tabs)/settings"); }}
      onOpen={(file, destination) => {
        setPendingImportFile(file);
        router.replace({ pathname: destination.pathname, params: destination.params });
      }}
      pickFile={pickFile}
      probeFile={(file) => probeImportFile(file)}
      takeSharedFile={takePendingImportFile}
    />
  );
}
