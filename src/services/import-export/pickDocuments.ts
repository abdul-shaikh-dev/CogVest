import * as DocumentPicker from "expo-document-picker";

/**
 * A file chosen in the system picker, with the name the user sees there
 * (#964). expo-file-system's own picker names a file from its URI, which for
 * Android documents is an id such as "msf:61". size is undefined when the
 * provider doesn't report it; readers bound their reads either way.
 */
export type PickedDocument = { mimeType: string | null; name: string; size?: number; uri: string };

/**
 * Opens the system picker. The file is read where it is: no copy is left in
 * the app's cache, so a statement is never kept. Returns [] when cancelled.
 */
export async function pickDocuments({ multiple = false, type }: { multiple?: boolean; type: string }): Promise<PickedDocument[]> {
  const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: false, multiple, type });
  if (result.canceled) return [];
  return result.assets.map((asset) => ({
    mimeType: asset.mimeType ?? null,
    name: asset.name?.trim() || "Selected file",
    size: asset.size,
    uri: asset.uri,
  }));
}

/** One file, or undefined when cancelled. */
export async function pickDocument(type: string) {
  return (await pickDocuments({ type }))[0];
}
