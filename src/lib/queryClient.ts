import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "@/lib/api";

/**
 * Network and server errors get up to 3 more tries. A 4xx won't change by asking again (not found,
 * not yours), so it's shown straight away instead of after about 7 seconds of "Loading…".
 */
export const retryRequest = (failures: number, error: unknown) =>
  !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failures < 3;

export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: retryRequest } } });
