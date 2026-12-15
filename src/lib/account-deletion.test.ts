import { describe, expect, it, vi } from "vitest";
import {
  clearDeletionReceipt,
  loadDeletionReceipt,
  readDeletionStatus,
  requestAccountDeletion,
  retryAccountDeletion,
  saveDeletionReceipt,
  type DeletionReceipt,
} from "./account-deletion";

class MemoryStorage {
  value: string | null = null;
  getItem() {
    return this.value;
  }
  setItem(_key: string, value: string) {
    this.value = value;
  }
  removeItem() {
    this.value = null;
  }
}

function response(data: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response;
}

const receipt: DeletionReceipt = {
  jobId: "2f1e0a4b-7cae-4e31-b628-fb0e45bb5f7c",
  receipt: "r".repeat(43),
};

describe("account deletion client", () => {
  it("persists and clears the private progress receipt", () => {
    const storage = new MemoryStorage();
    saveDeletionReceipt(storage, receipt);
    expect(loadDeletionReceipt(storage)).toEqual(receipt);
    clearDeletionReceipt(storage);
    expect(loadDeletionReceipt(storage)).toBeNull();
  });

  it("requests deletion and reads/retries progress using the receipt header", async () => {
    const api = { mutate: vi.fn().mockResolvedValue(receipt) };
    await expect(requestAccountDeletion(api)).resolves.toEqual(receipt);
    expect(api.mutate).toHaveBeenCalledWith("/api/me/deletion", {}, "POST");

    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response({ status: "failed", progress: "failed" }))
      .mockResolvedValueOnce(response({ status: "queued", progress: "queued" }));
    await expect(readDeletionStatus(receipt, fetcher)).resolves.toEqual({
      status: "failed",
      progress: "failed",
    });
    await expect(retryAccountDeletion(receipt, fetcher)).resolves.toEqual({
      status: "queued",
      progress: "queued",
    });
    expect(fetcher).toHaveBeenNthCalledWith(
      1,
      `/api/account-deletions/${receipt.jobId}`,
      expect.objectContaining({
        method: "GET",
        headers: { "x-deletion-receipt": receipt.receipt },
      }),
    );
    expect(fetcher).toHaveBeenNthCalledWith(
      2,
      `/api/account-deletions/${receipt.jobId}/retry`,
      expect.objectContaining({
        method: "POST",
        headers: { "x-deletion-receipt": receipt.receipt },
      }),
    );
  });

  it("surfaces status failures rather than reporting success", async () => {
    await expect(
      readDeletionStatus(
        receipt,
        vi.fn().mockResolvedValue(response({ error: "Not found." }, 404)),
      ),
    ).rejects.toThrow("Not found.");
  });
});
