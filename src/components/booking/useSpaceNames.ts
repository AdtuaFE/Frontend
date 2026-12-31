import { useQueries } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Names for the spaces on a list of bookings, which only carries their ids. "Space 20" until one loads. */
export function useSpaceNames(spaceIds: number[]): (id: number) => string {
  const ids = [...new Set(spaceIds)];
  const spaces = useQueries({
    queries: ids.map(id => ({ queryKey: ["space", id], queryFn: () => api.get<{ name: string }>(`/api/spaces/${id}`) })),
  });
  const names = new Map(ids.map((id, i) => [id, spaces[i]?.data?.name]));
  return id => names.get(id) ?? `Space ${id}`;
}
