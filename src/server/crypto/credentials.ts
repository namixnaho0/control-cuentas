import "server-only";
import { vault } from "./envelope";

export const credentials = () => vault(
  process.env.APP_ENCRYPTION_KEY!,
  JSON.parse(process.env.APP_PREVIOUS_ENCRYPTION_KEYS ?? "{}"),
  process.env.APP_ENCRYPTION_KEY_VERSION ?? "v1",
);
