import { describe, expect, test } from "bun:test";

import { marksIn, TEST_MARKS } from "../desktop/scripts/el-driver-check.ts";
import { minisignVerifies } from "../desktop/src/minisign.ts";
import { RELEASE_KEY } from "../desktop/src/release-key.ts";
import { localUpdates } from "../desktop/src/update-test-source.ts";

describe("T65: the Electron test build updates from a local release", () => {
  test("only a loopback http base with a key makes a source, and it names that base's tags and files", () => {
    expect(localUpdates(undefined, "k")).toBeNull();
    expect(localUpdates("http://127.0.0.1:8123", undefined)).toBeNull();
    expect(localUpdates("https://github.com", "k")).toBeNull();
    expect(localUpdates("http://localhost:8123", "k")).toBeNull();
    expect(localUpdates("http://127.0.0.1:8123/", "k")).toBeNull();
    const s = localUpdates("http://127.0.0.1:8123", "k")!;
    expect(s.latest).toBe("http://127.0.0.1:8123/releases/latest");
    expect(s.tagOf("http://127.0.0.1:8123/releases/tag/v2026.12.7")).toBe("v2026.12.7");
    expect(s.tagOf("https://github.com/kiwi-init/channels/releases/tag/v2026.12.7")).toBeNull();
    expect(s.tagOf("http://127.0.0.1:8123/releases/tag/v1.2.3-rc1")).toBeNull();
    expect(s.tagOf(null)).toBeNull();
    expect(s.download("v2026.12.7", "SHA256SUMS")).toBe("http://127.0.0.1:8123/releases/download/v2026.12.7/SHA256SUMS");
    expect(s.hop("http://127.0.0.1:8123/releases/download/v2026.12.7/x")).toBe(true);
    expect(s.hop("http://127.0.0.1:81234/x")).toBe(false);
    expect(s.hop("https://evil.example/x")).toBe(false);
    expect(s.key).toBe("k");
  });

  test("the driver check finds every test hook a bundle reads", () => {
    expect(marksIn('a("KIWI_EL_RELAY") b.KIWI_EL_UPDATES')).toEqual(["KIWI_EL_RELAY", "KIWI_EL_UPDATES"]);
    expect(marksIn("nothing here")).toEqual([]);
    expect(marksIn(TEST_MARKS.join(" "))).toEqual(TEST_MARKS);
  });
});
