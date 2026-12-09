import type { UpdateSource } from "./updater.ts";

const LOOPBACK = /^http:\/\/127\.0\.0\.1:\d{1,5}$/;
const TAG = /^v\d{1,6}\.\d{1,6}\.\d{1,6}$/;

export function localUpdates(base: string | undefined, key: string | undefined): UpdateSource | null {
  if (!base || !key || !LOOPBACK.test(base)) return null;
  const tagAt = `${base}/releases/tag/`;
  return {
    latest: `${base}/releases/latest`,
    tagOf: (location) => {
      const tag = location?.startsWith(tagAt) ? location.slice(tagAt.length) : null;
      return tag && TAG.test(tag) ? tag : null;
    },
    download: (tag, name) => `${base}/releases/download/${tag}/${name}`,
    hop: (url) => url.startsWith(`${base}/`),
    key,
    page: (tag) => `${tagAt}${tag}`,
  };
}
