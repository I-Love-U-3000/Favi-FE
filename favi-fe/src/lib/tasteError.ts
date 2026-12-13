export function tasteErrorKey(error: unknown): string {
  switch ((error as { code?: string } | null)?.code) {
    case "TASTE_CLUSTER_LOCKED": return "locked";
    case "TASTE_PROFILE_FULL": return "full";
    case "TASTE_LAST_CLUSTER": return "lastCluster";
    case "CONCURRENCY_CONFLICT": return "conflict";
    case "INVALID_TASTE_INPUT": return "invalid";
    default: return "saveError";
  }
}
