import { useMemo, useState } from "react";
import type { StoreApi } from "zustand";

import { usePortfolioFields } from "@/src/hooks/usePortfolioSlice";
import type { CdslParseResult, CdslStatement } from "@/src/domain/depositoryStatement/cdslCas";
import { checkStatement, isStatementEligibleAsset, normalizedIsin } from "@/src/domain/depositoryStatement/compare";
import { CasPdfExtractionError, type CasPdfSourceFile } from "@/src/services/import-export/casPdfExtraction";
import type { PortfolioStoreState } from "@/src/store";

import { unsupportedText } from "./depositoryCheckView";

export type PickedStatement = CasPdfSourceFile & { name: string };

export type DepositoryCheckDeps = {
  pickFile: () => Promise<PickedStatement | null>;
  readStatement: (input: { password: string; source: CasPdfSourceFile }) => Promise<CdslParseResult>;
  store: StoreApi<PortfolioStoreState>;
};

function readFailure(error: unknown) {
  if (error instanceof CasPdfExtractionError) {
    if (error.code === "incorrectPassword") return "That password didn't open the statement. Nothing was changed.";
    if (error.code === "passwordRequired") return "This statement needs its password. It's usually your PAN in capitals.";
    return error.message;
  }
  return "The statement couldn't be read. Nothing was changed.";
}

/**
 * The statement check (#952). The PDF and its password live only in this
 * screen's state; the comparison is derived from the store on every render,
 * so a holding added or linked meanwhile updates it.
 */
export function useDepositoryCheck({ pickFile, readStatement, store }: DepositoryCheckDeps) {
  const portfolio = usePortfolioFields(store, ["assets", "openingPositions", "trades"]);
  const [file, setFile] = useState<PickedStatement | null>(null);
  const [password, setPassword] = useState("");
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState("");
  const [statement, setStatement] = useState<CdslStatement | null>(null);
  const [linkIsin, setLinkIsin] = useState<string | null>(null);

  const check = useMemo(() => {
    if (!statement) return null;
    try {
      return checkStatement({ ...portfolio, statement });
    } catch {
      return null;
    }
  }, [portfolio, statement]);
  const checkFailed = statement !== null && check === null;
  const earliestRecord = useMemo(() => {
    const dates = [...portfolio.trades.map((trade) => trade.date), ...portfolio.openingPositions.map((position) => position.date)]
      .filter((date): date is string => typeof date === "string" && date.length >= 10)
      .map((date) => date.slice(0, 10))
      .sort();
    return dates[0] ?? null;
  }, [portfolio.openingPositions, portfolio.trades]);

  // Eligible holdings with no ISIN saved: the only ones a statement line may be linked to.
  const linkCandidates = useMemo(
    () => portfolio.assets
      .filter((asset) => isStatementEligibleAsset(asset) && !normalizedIsin(asset.isin))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [portfolio.assets],
  );

  async function choose() {
    setProblem("");
    try {
      const picked = await pickFile();
      if (!picked) return;
      setFile(picked);
      setStatement(null);
      setPassword("");
    } catch {
      setProblem("The file couldn't be opened. Try choosing it again.");
    }
  }

  async function read() {
    if (!file || reading) return;
    setReading(true);
    setProblem("");
    try {
      const result = await readStatement({ password, source: file });
      if (result.status === "ok") {
        setStatement(result.statement);
        // The password has done its job; don't keep it.
        setPassword("");
      } else {
        setProblem(unsupportedText[result.reason]);
      }
    } catch (error) {
      setProblem(readFailure(error));
    } finally {
      setReading(false);
    }
  }

  /** Saves a statement ISIN on a holding that has none. */
  function saveIsin(assetId: string, isin: string) {
    const asset = portfolio.assets.find((candidate) => candidate.id === assetId);
    if (!asset || normalizedIsin(asset.isin)) return;
    try {
      store.getState().updateAsset({ ...asset, isin });
    } catch {
      setProblem("That holding couldn't be linked. Nothing was changed.");
    }
  }

  function link(assetId: string) {
    if (!linkIsin) return;
    saveIsin(assetId, linkIsin);
    setLinkIsin(null);
  }

  function startOver() {
    setFile(null);
    setPassword("");
    setStatement(null);
    setProblem("");
  }

  return {
    check, checkFailed, choose, earliestRecord, file, link, linkCandidates, linkIsin, password, problem, read, reading,
    saveIsin, setLinkIsin, setPassword, startOver,
  };
}
