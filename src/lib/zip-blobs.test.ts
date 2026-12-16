import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { splitPartCount, zipBlobs } from "./zip-blobs";

describe("zipBlobs", () => {
  it("stores every file under its name", async () => {
    const zip = await zipBlobs([
      { name: "a-part-1.csv", blob: new Blob(["id\r\n1"]) },
      { name: "a-part-2.csv", blob: new Blob(["id\r\n2"]) },
    ]);
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(files)).toEqual(["a-part-1.csv", "a-part-2.csv"]);
    expect(strFromU8(files["a-part-2.csv"]!)).toBe("id\r\n2");
  });
});

describe("splitPartCount", () => {
  it("rounds up and handles empty files", () => {
    expect(splitPartCount(2500, 1000)).toBe(3);
    expect(splitPartCount(1000, 1000)).toBe(1);
    expect(splitPartCount(0, 1000)).toBe(0);
  });
});
