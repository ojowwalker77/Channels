import { describe, expect, test } from "bun:test";

import { appBun } from "../desktop/src/cli.ts";
import { unpacked } from "../desktop/src/search-spawn.ts";
import { secretToolPath } from "../desktop/src/secret-tool.ts";

describe("the packed Electron app", () => {
  test("starts the search worker from the asar's unpacked side", () => {
    expect(unpacked("/Applications/Channels.app/Contents/Resources/app.asar/search.mjs")).toBe("/Applications/Channels.app/Contents/Resources/app.asar.unpacked/search.mjs");
    expect(unpacked("C:\\Channels\\resources\\app.asar\\search.mjs")).toBe("C:\\Channels\\resources\\app.asar.unpacked\\search.mjs");
    expect(unpacked("/repo/desktop/release-el/dev/search.mjs")).toBe("/repo/desktop/release-el/dev/search.mjs");
    expect(unpacked("/x/app.asar.unpacked/search.mjs")).toBe("/x/app.asar.unpacked/search.mjs");
  });

  test("reads the keyring through the secret-tool it ships, else the computer's", () => {
    expect(secretToolPath("/opt/Channels/resources", (f) => f === "/opt/Channels/resources/secret-tool")).toBe("/opt/Channels/resources/secret-tool");
    expect(secretToolPath("/opt/Channels/resources", () => false)).toBe("secret-tool");
    expect(secretToolPath(undefined, () => true)).toBe("secret-tool");
  });

  test("names Bun as the CLI's runtime only when the app itself runs on Bun", () => {
    expect(appBun("/Applications/Channels.app/Contents/MacOS/bun", "darwin", {})).toBe(process.versions.bun ? "/Applications/Channels.app/Contents/MacOS/bun" : null);
    expect(appBun("/x/bun", "linux", { APPIMAGE: "/x/Channels.AppImage" })).toBeNull();
  });
});
