// Built-in preset avatars (served from /public/avatars). Picking one is free
// of upload errors and works as a normal image URL everywhere avatars render.
export const PRESET_AVATARS = [
  '/avatars/pitch.svg',
  '/avatars/flame.svg',
  '/avatars/gold.svg',
  '/avatars/sky.svg',
  '/avatars/teal.svg',
  '/avatars/crimson.svg',
  '/avatars/slate.svg',
] as const

export function isPresetAvatar(url: string | null | undefined): boolean {
  return !!url && url.startsWith('/avatars/')
}
