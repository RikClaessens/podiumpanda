import { z } from "zod";

export type DeletionReceipt = { jobId: string; receipt: string };
export type DeletionStatus = {
  status: "queued" | "in_progress" | "completed" | "failed" | "cancelled";
  progress:
    | "queued"
    | "removing-personal-data"
    | "removing-drafts"
    | "revoking-sessions"
    | "removing-identity"
    | "completed"
    | "failed"
    | "cancelled";
};

const receiptSchema = z.object({
  jobId: z.uuid(),
  receipt: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
const statusSchema = z.object({
  status: z.enum(["queued", "in_progress", "completed", "failed", "cancelled"]),
  progress: z.enum([
    "queued",
    "removing-personal-data",
    "removing-drafts",
    "revoking-sessions",
    "removing-identity",
    "completed",
    "failed",
    "cancelled",
  ]),
});
const storageKey = "podiumpanda.account-deletion.v1";
type AccountDeletionApi = {
  mutate: <T = unknown>(
    path: string,
    body: unknown,
    method?: "POST" | "PUT" | "PATCH" | "DELETE",
  ) => Promise<T>;
};

export function parseDeletionReceipt(value: unknown): DeletionReceipt {
  return receiptSchema.parse(value);
}

export function loadDeletionReceipt(storage: Pick<Storage, "getItem">): DeletionReceipt | null {
  const saved = storage.getItem(storageKey);
  if (saved === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(saved);
  } catch {
    throw new Error("Saved account deletion status is unreadable.");
  }
  return receiptSchema.parse(value);
}

export function saveDeletionReceipt(storage: Pick<Storage, "setItem">, receipt: DeletionReceipt) {
  storage.setItem(storageKey, JSON.stringify(receiptSchema.parse(receipt)));
}

export function clearDeletionReceipt(storage: Pick<Storage, "removeItem">) {
  storage.removeItem(storageKey);
}

export async function requestAccountDeletion(account: AccountDeletionApi) {
  return receiptSchema.parse(await account.mutate<unknown>("/api/me/deletion", {}, "POST"));
}

export async function readDeletionStatus(
  receipt: DeletionReceipt,
  fetcher: typeof fetch = fetch,
): Promise<DeletionStatus> {
  const response = await fetcher(`/api/account-deletions/${encodeURIComponent(receipt.jobId)}`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "x-deletion-receipt": receipt.receipt },
  });
  return readStatusResponse(response);
}

export async function retryAccountDeletion(
  receipt: DeletionReceipt,
  fetcher: typeof fetch = fetch,
): Promise<DeletionStatus> {
  const response = await fetcher(
    `/api/account-deletions/${encodeURIComponent(receipt.jobId)}/retry`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "x-deletion-receipt": receipt.receipt },
    },
  );
  return readStatusResponse(response);
}

async function readStatusResponse(response: Response): Promise<DeletionStatus> {
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    value = null;
  }
  if (!response.ok) {
    const error = z.object({ error: z.string() }).safeParse(value);
    throw new Error(error.success ? error.data.error : "Could not read account deletion status.");
  }
  return statusSchema.parse(value);
}
