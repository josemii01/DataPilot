import type { SheetPayload } from "../shared/sheetPayload";

export type FindActiveSheet = () => Promise<SheetPayload>;

export async function findActiveSheet(port: FindActiveSheet): Promise<SheetPayload> {
  return port();
}
