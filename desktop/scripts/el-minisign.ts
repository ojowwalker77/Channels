import { generateKeyPairSync, randomBytes, sign } from "node:crypto";

export interface TestSigner {
  publicKey: string;
  sign(data: Uint8Array, trusted: string): string;
}

export function testSigner(): TestSigner {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const id = randomBytes(8);
  const raw = Buffer.from(publicKey.export({ format: "jwk" }).x ?? "", "base64url");
  return {
    publicKey: `untrusted comment: a key only test builds accept\n${Buffer.concat([Buffer.from("Ed", "latin1"), id, raw]).toString("base64")}\n`,
    sign: (data, trusted) => {
      const sig = sign(null, data, privateKey);
      const global = sign(null, Buffer.concat([sig, Buffer.from(trusted, "utf8")]), privateKey);
      return [
        "untrusted comment: signed by a test key",
        Buffer.concat([Buffer.from("Ed", "latin1"), id, sig]).toString("base64"),
        `trusted comment: ${trusted}`,
        global.toString("base64"),
        "",
      ].join("\n");
    },
  };
}
