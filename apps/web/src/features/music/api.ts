import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api.ts";
import { useApi, useApiChange } from "../../api/hooks.ts";
import { keyOf } from "../../api/query.ts";

// The songs they added to the music player themselves (P3-31), from a YouTube link.

const SONGS = keyOf("/songs");

export const useMySongs = () => useApi("/songs");
export const useAddSong = () => useApiChange("post", "/songs", { refresh: ["/songs"] });

export function useRemoveSong() {
  const client = useQueryClient();
  return useMutation({ mutationFn: (id: number) => api.del(`/songs/${id}`), onSettled: () => client.invalidateQueries({ queryKey: SONGS }) });
}
