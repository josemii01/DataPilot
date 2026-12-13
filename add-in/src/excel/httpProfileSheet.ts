import type { ProfileSheet } from "../services/profileSheet";
import { ProfileRequestError } from "../services/profileRequestError";
import type { SheetProfile } from "../shared/sheetProfile";
import { BACKEND_URL, postJson } from "./postJson";

export const PROFILE_ENDPOINT = `${BACKEND_URL}/profile`;

export const httpProfileSheet: ProfileSheet = async (payload): Promise<SheetProfile> =>
  postJson("/profile", payload, (kind, cause) => new ProfileRequestError(kind, cause));
