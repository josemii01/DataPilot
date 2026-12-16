import type { ProfileSheet } from "../services/profileSheet";
import { ProfileRequestError } from "../services/profileRequestError";
import type { SheetProfile } from "../shared/sheetProfile";
import { withoutFormulas } from "../shared/sheetPayload";
import { BACKEND_URL, type BaseRequestKind, postJson } from "./postJson";

export const PROFILE_ENDPOINT = `${BACKEND_URL}/profile`;

export const httpProfileSheet: ProfileSheet = async ({
  payload,
  hasHeader,
}): Promise<SheetProfile> =>
  postJson(
    "/profile",
    { ...withoutFormulas(payload), hasHeader },
    (kind: BaseRequestKind, cause?: unknown) => new ProfileRequestError(kind, cause)
  );
