/** Where a file of a pinned kit is served; `bun run assets` puts it there. */
export function kitUrl(release: string, file: string, base: string = import.meta.env.BASE_URL) {
  return `${base}kits/${release}/${file}`;
}
