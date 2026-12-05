import { act, render } from "@testing-library/react-native";

const mockBack = jest.fn();
const mockCreateFile = jest.fn();
const mockPickDirectoryAsync = jest.fn();
const mockPickFileAsync = jest.fn();
const mockReplace = jest.fn();
const mockWrite = jest.fn();
let capturedProps: Record<string, unknown> | undefined;
let mockParams: Record<string, string> = {};

jest.mock("expo-router", () => ({
  router: {
    back: (...args: unknown[]) => mockBack(...args),
    replace: (...args: unknown[]) => mockReplace(...args),
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("expo-document-picker", () => ({
  getDocumentAsync: async (options: unknown) => {
    const selected = await mockPickFileAsync(options);
    return selected ? { assets: [selected], canceled: false } : { assets: null, canceled: true };
  },
}));

jest.mock("expo-file-system", () => ({
  Directory: class MockDirectory {
    static pickDirectoryAsync(...args: unknown[]) {
      return mockPickDirectoryAsync(...args);
    }
  },
  File: class MockFile {
    static pickFileAsync(...args: unknown[]) {
      return mockPickFileAsync(...args);
    }
  },
}));

const mockReadAsStringAsync = jest.fn();
jest.mock("expo-file-system/legacy", () => ({
  readAsStringAsync: (...args: unknown[]) => mockReadAsStringAsync(...args),
}));
const base64 = (text: string) => Buffer.from(text, "utf8").toString("base64");

jest.mock("@/src/features/transactionImport", () => ({
  TransactionImportScreen: (props: Record<string, unknown>) => {
    capturedProps = props;
    return null;
  },
  transactionCsvMaxBytes: 1_000_000,
}));

import ImportTransactionsRoute from "@/app/import-transactions";

describe("Import transactions route", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedProps = undefined;
    mockCreateFile.mockReturnValue({ write: mockWrite });
    mockPickDirectoryAsync.mockResolvedValue({ createFile: mockCreateFile });
  });

  it("writes the published transaction template to a selected Android folder", async () => {
    await render(<ImportTransactionsRoute />);

    await expect(
      (capturedProps?.saveCsvTemplate as () => Promise<unknown>)(),
    ).resolves.toBe("cogvest-transactions-v1.csv");
    expect(mockCreateFile).toHaveBeenCalledWith(
      "cogvest-transactions-v1.csv",
      "text/csv",
    );
    expect(mockWrite).toHaveBeenCalledWith(
      expect.stringMatching(/^cogvest_version,transaction_type,trade_date/u),
    );
  });

  it("reads the selected CSV and returns to Holdings after import", async () => {
    const text = "cogvest_version,transaction_type\n1,buy";
    mockPickFileAsync.mockResolvedValue({
      name: "transactions.csv",
      size: text.length,
      text: () => Promise.resolve(text),
      uri: "content://com.android.externalstorage.documents/document/transactions.csv",
    });
    mockReadAsStringAsync.mockResolvedValue(base64(text));
    await render(<ImportTransactionsRoute />);

    await expect(
      (capturedProps?.pickCsvFile as () => Promise<unknown>)(),
    ).resolves.toEqual({
      name: "transactions.csv",
      size: text.length,
      text,
    });
    expect(mockPickFileAsync).toHaveBeenCalledWith({ copyToCacheDirectory: false, multiple: false, type: "text/*" });
    // A native read capped one byte past the limit (#659).
    expect(mockReadAsStringAsync).toHaveBeenCalledWith("content://com.android.externalstorage.documents/document/transactions.csv",
      { encoding: "base64", length: 1_000_001, position: 0 });

    await act(() => {
      (capturedProps?.onImported as (result: unknown) => void)({
        added: 1,
        removedOpeningPositions: 0,
        status: "applied",
        updatedCutovers: 1,
      });
    });
    expect(mockReplace).toHaveBeenCalledWith({
      params: { status: "transactionsImported" },
      pathname: "/(tabs)/holdings",
    });
  });

  it("does not read an oversized Android document", async () => {
    const text = jest.fn();
    mockPickFileAsync.mockResolvedValue({
      name: "too-large.csv",
      size: 1_000_001,
      text,
      uri: "content://com.android.externalstorage.documents/document/too-large.csv",
    });
    await render(<ImportTransactionsRoute />);

    await expect(
      (capturedProps?.pickCsvFile as () => Promise<unknown>)(),
    ).resolves.toEqual({
      name: "too-large.csv",
      size: 1_000_001,
      text: "",
    });
    expect(text).not.toHaveBeenCalled();
    expect(mockReadAsStringAsync).not.toHaveBeenCalled();
  });

  it.each([undefined, Number.NaN, 10])("treats a file over 1 MB as too large when its declared size is %p (#659)", async (size) => {
    const text = jest.fn();
    mockPickFileAsync.mockResolvedValue({ name: "big.csv", size, text, uri: "content://com.android.externalstorage.documents/document/big.csv" });
    // The bounded read returns one byte more than the limit.
    mockReadAsStringAsync.mockResolvedValue(base64("x".repeat(1_000_001)));
    await render(<ImportTransactionsRoute />);

    await expect((capturedProps?.pickCsvFile as () => Promise<unknown>)())
      .resolves.toEqual({ name: "big.csv", size: 1_000_001, text: "" });
    expect(text).not.toHaveBeenCalled();
  });

  it("selects a CAS PDF without returning its identity-bearing filename", async () => {
    mockPickFileAsync.mockResolvedValue({
      name: "private-statement.pdf",
      size: 4096,
      uri: "content://com.android.externalstorage.documents/document/private-statement.pdf",
    });
    await render(<ImportTransactionsRoute />);

    await expect(
      (capturedProps?.pickCasStatement as () => Promise<unknown>)(),
    ).resolves.toEqual({
      size: 4096,
      uri: "content://com.android.externalstorage.documents/document/private-statement.pdf",
    });
    expect(mockPickFileAsync).toHaveBeenCalledWith(
      undefined,
      "application/pdf",
    );
  });

  it("reads the file chosen under Import a file first, once, with the detected source (#771)", async () => {
    const { setPendingImportFile } = require("@/src/services/import-export/pendingImportFile");
    mockParams = { file: "1", source: "camsKfinCasPdfV1" };
    const shared = { name: "cas.pdf", size: 4096, uri: "content://shared/cas.pdf" };
    mockPickFileAsync.mockResolvedValue({ size: 10, uri: "content://picked/other.pdf" });
    try {
      setPendingImportFile(shared);
      await render(<ImportTransactionsRoute />);
      expect(capturedProps).toMatchObject({ autoSelect: true, initialSourceId: "camsKfinCasPdfV1" });
      const pick = capturedProps?.pickCasStatement as () => Promise<unknown>;
      await expect(pick()).resolves.toEqual({ size: 4096, uri: "content://shared/cas.pdf" });
      expect(mockPickFileAsync).not.toHaveBeenCalled();
      await expect(pick()).resolves.toEqual({ size: 10, uri: "content://picked/other.pdf" });
    } finally {
      mockParams = {};
      setPendingImportFile(null);
    }
  });

  it("never takes a pending file on a normal visit or for an unknown source (#771)", async () => {
    const { peekPendingImportFile, setPendingImportFile } = require("@/src/services/import-export/pendingImportFile");
    mockParams = { source: "somethingElse" };
    mockPickFileAsync.mockResolvedValue({ size: 10, uri: "content://picked/other.pdf" });
    try {
      setPendingImportFile({ name: "cas.pdf", size: 4096, uri: "content://shared/cas.pdf" });
      await render(<ImportTransactionsRoute />);
      expect(capturedProps).toMatchObject({ autoSelect: false, initialSourceId: undefined });
      await (capturedProps?.pickCasStatement as () => Promise<unknown>)();
      expect(peekPendingImportFile()).not.toBeNull();
    } finally {
      mockParams = {};
      setPendingImportFile(null);
    }
  });
});
