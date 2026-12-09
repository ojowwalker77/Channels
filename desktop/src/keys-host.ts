import { claimDevice, rootLink, type DeviceLink } from "@kiwi/core/devices.ts";
import { generateIdentity, withExchangeKey, type Identity } from "@kiwi/core/identity.ts";
import { decodeJoinCode } from "@kiwi/core/crypto.ts";
import type { JoinClaims } from "@kiwi/core/membership.ts";
import { tokenForRelay } from "./github-flow.ts";
import { acceptSeat, withAccess } from "./guard.ts";
import type { KeysToHost } from "./keys-server.ts";
import { deviceLabel, osName } from "./ipc/devices.ts";
import { mutate, requirePerson, store } from "./store.ts";

export type KeysAsk = Exclude<KeysToHost, { type: "flushed" | "pong" }>;

export interface KeysAnswer {
  error?: string;
  claim?: JoinClaims | null;
  token?: string | null;
}

async function ownDevice(): Promise<{ device: Identity; links: DeviceLink[] } | null> {
  if (store.device && store.deviceLinks?.length) return { device: store.device, links: store.deviceLinks };
  if (store.enrolled || !store.person?.xsk) return null;
  const device = store.device?.xsk ? store.device : await withExchangeKey(await generateIdentity(store.person.name));
  const links = [await rootLink(requirePerson(), { pk: device.pk, xpk: device.xpk!, label: deviceLabel(), os: osName(), as: "desktop" })];
  if (store.device && store.deviceLinks?.length) return { device: store.device, links: store.deviceLinks };
  mutate((s) => {
    s.device = device;
    s.deviceLinks = links;
  });
  return { device, links };
}

export function answerKeys(m: KeysAsk, done: (extra?: KeysAnswer) => void): void {
  const fail = (e: unknown) => done({ error: e instanceof Error ? e.message : String(e) });
  try {
    switch (m.type) {
      case "save":
        mutate((s) => (s.channels = acceptSeat(s.channels, m.entry)));
        return done();
      case "access":
        mutate((s) => (s.channels = withAccess(s.channels, m.code, m.pk, m.access)));
        return done();
      case "forget":
        mutate((s) => (s.channels = s.channels.filter((c) => c.code !== m.code)));
        return done();
      case "githubToken":
        return void tokenForRelay(store.relayUrl, store.github).then((token) => done({ token }), fail);
      case "prove":
        return void ownDevice()
          .then((own) => (own ? claimDevice(own.device, own.links, decodeJoinCode(m.code).roomId, m.memberPk) : null))
          .then((device) => done({ claim: device ? { device } : null }), fail);
    }
  } catch (e) {
    fail(e);
  }
}
