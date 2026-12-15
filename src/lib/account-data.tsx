import { useQuery, useQueryClient } from "@tanstack/react-query";
import { shortcutSchema, type Shortcut } from "../../shared/personal";
import { useAccount } from "./account";

const shortcutListSchema = shortcutSchema.array();

export function useAccountShortcuts() {
  const account = useAccount();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["account", "shortcuts"],
    queryFn: async () => {
      const response = await account.read<{ shortcuts: unknown }>("/api/me/shortcuts");
      return shortcutListSchema.parse(response.shortcuts);
    },
    enabled: account.authenticated && !account.loading,
    retry: 1,
  });

  async function remove(id: string) {
    await account.mutate(`/api/me/shortcuts/${encodeURIComponent(id)}`, undefined, "DELETE");
    await queryClient.invalidateQueries({ queryKey: ["account", "shortcuts"] });
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["account", "shortcuts"] });
  }

  return {
    shortcuts: query.data ?? ([] as Shortcut[]),
    loading: account.authenticated && (account.loading || query.isPending),
    error: query.error instanceof Error ? query.error.message : null,
    remove,
    refresh,
  };
}
