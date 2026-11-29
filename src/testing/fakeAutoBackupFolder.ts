import type { AutoBackupDirectory } from "@/src/services/backup/autoBackup";

/** An in-memory backup folder whose steps can be made to fail (#899). */
export type FakeFolder = AutoBackupDirectory & {
  files: Map<string, string>;
  fail: { exists?: boolean; create?: boolean; write?: boolean; readBack?: "throw" | "mismatch"; list?: boolean; delete?: boolean };
};

export function fakeFolder(initial: Record<string, string> = {}): FakeFolder {
  const files = new Map(Object.entries(initial));
  const fail: FakeFolder["fail"] = {};
  return {
    files, fail,
    exists: () => !fail.exists,
    list: () => {
      if (fail.list) throw new Error("list");
      return [...files.keys()];
    },
    createFile: (name) => {
      if (fail.create) throw new Error("create");
      files.set(name, "");
      return {
        write: async (text) => {
          if (fail.write) throw new Error("ENOSPC");
          files.set(name, text);
        },
        text: async () => {
          if (fail.readBack === "throw") throw new Error("read");
          const text = files.get(name) ?? "";
          return fail.readBack === "mismatch" ? `${text} ` : text;
        },
        delete: () => { files.delete(name); },
      };
    },
    deleteFile: (name) => {
      if (fail.delete) throw new Error("delete");
      files.delete(name);
    },
  };
}

export const clearFailures = (target: FakeFolder) => {
  for (const key of Object.keys(target.fail)) delete target.fail[key as keyof FakeFolder["fail"]];
};
