/** Written by the build (vite.config.ts) from the Stockfish files it copies. */
declare module 'virtual:engine-files' {
  /** The cache the Engine is kept in on a device: a new Engine gets a new one, a new version of the app doesn't. */
  export const ENGINE_CACHE: string;
  /** Each file's SHA-256, in hex. */
  export const ENGINE_FILES: Readonly<Record<string, string>>;
}
