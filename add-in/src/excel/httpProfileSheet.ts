import type { ProfileSheet } from "../services/profileSheet";
import { ProfileRequestError } from "../services/profileRequestError";
import type { SheetProfile } from "../shared/sheetProfile";

/* global fetch, Response */

export const PROFILE_ENDPOINT = "https://localhost:8000/profile";

export const httpProfileSheet: ProfileSheet = async (payload): Promise<SheetProfile> => {
  let response: Response;
  try {
    response = await fetch(PROFILE_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new ProfileRequestError("backend-unreachable", error);
  }

  if (!response.ok) {
    throw new ProfileRequestError("backend-unreachable");
  }

  try {
    return (await response.json()) as SheetProfile;
  } catch (error) {
    throw new ProfileRequestError("backend-unreachable", error);
  }
};
