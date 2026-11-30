import { router, useLocalSearchParams } from "expo-router";

import { FixedDepositScreen } from "@/src/features/fixedDeposits/FixedDepositScreen";

export default function FixedDepositRoute() {
  const params = useLocalSearchParams<{ depositId?: string }>();

  return (
    <FixedDepositScreen
      key={params.depositId ?? "new"}
      depositId={params.depositId}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace({ pathname: "/(tabs)/holdings", params: { destination: "fd" } });
      }}
      onSaved={(depositId) => router.replace({ pathname: "/fixed-deposit", params: { depositId } })}
    />
  );
}
