import { File } from "expo-file-system";
import { router } from "expo-router";

import { DepositoryCheckScreen } from "@/src/features/depositoryCheck";

async function pickStatement() {
  try {
    const picked = await File.pickFileAsync({ mimeTypes: "application/pdf" });
    if (picked.canceled) return null;
    const file = picked.result as typeof picked.result & { name?: string };
    const uriName = decodeURIComponent(file.uri).split(/[\/]/u).at(-1);
    return { name: file.name?.trim() || uriName || "Selected PDF", size: file.size, uri: file.uri };
  } catch (error) {
    if (/cancelled|canceled/iu.test(error instanceof Error ? error.message : "")) return null;
    throw error;
  }
}

/** Checks CogVest against a CDSL statement (#952). */
export default function DepositoryCheckRoute() {
  return (
    <DepositoryCheckScreen
      onAddHolding={(prefill) => router.push({ pathname: "/add-holding", params: prefill })}
      onBack={() => router.back()}
      onOpenHolding={(assetId) => router.push({ pathname: "/holding-transactions", params: { assetId } })}
      pickFile={pickStatement}
    />
  );
}
