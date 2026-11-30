import { Directory } from "expo-file-system";

const saveErrorMessage = "The capital gains CSV couldn't be saved. Choose another folder and try again.";

function isCancelled(error: unknown) {
  return error instanceof Error && /cancelled|canceled/iu.test(error.message);
}

/** Saves the report CSV to a folder the user picks (#900); undefined when they cancel. */
export async function saveCapitalGainsCsv(fileName: string, text: string): Promise<string | undefined> {
  try {
    const directory = await Directory.pickDirectoryAsync();
    if (!directory) return undefined;
    const file = directory.createFile(fileName, "text/csv");
    await file.write(text);
    return fileName;
  } catch (error) {
    if (isCancelled(error)) return undefined;
    throw new Error(saveErrorMessage);
  }
}
