const mockGetDocumentAsync = jest.fn();
jest.mock("expo-document-picker", () => ({
  getDocumentAsync: (...args: unknown[]) => mockGetDocumentAsync(...args),
}));

import { pickDocument, pickDocuments } from "../pickDocuments";

describe("pickDocuments (#964)", () => {
  it("returns the picker's display name, not the URI's document id, and leaves no cache copy", async () => {
    mockGetDocumentAsync.mockResolvedValueOnce({
      assets: [{ lastModified: 0, mimeType: "application/pdf", name: " statement.pdf ", size: 900, uri: "content://media/document/msf%3A61" }],
      canceled: false,
    });

    await expect(pickDocument("application/pdf")).resolves.toEqual({
      mimeType: "application/pdf", name: "statement.pdf", size: 900, uri: "content://media/document/msf%3A61",
    });
    expect(mockGetDocumentAsync).toHaveBeenCalledWith({ copyToCacheDirectory: false, multiple: false, type: "application/pdf" });
  });

  it("returns several files, keeps an unreported size unset, and names a nameless file plainly", async () => {
    mockGetDocumentAsync.mockResolvedValueOnce({
      assets: [
        { lastModified: 0, name: "2021.pdf", size: 10, uri: "content://a" },
        { lastModified: 0, name: "", uri: "content://b" },
      ],
      canceled: false,
    });

    await expect(pickDocuments({ multiple: true, type: "application/pdf" })).resolves.toEqual([
      { mimeType: null, name: "2021.pdf", size: 10, uri: "content://a" },
      { mimeType: null, name: "Selected file", size: undefined, uri: "content://b" },
    ]);
  });

  it("returns nothing when cancelled", async () => {
    mockGetDocumentAsync.mockResolvedValueOnce({ assets: null, canceled: true });
    await expect(pickDocument("text/*")).resolves.toBeUndefined();
  });
});
