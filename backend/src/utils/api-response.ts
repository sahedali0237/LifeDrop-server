/**
 * Standardized API response shape.
 * All successful responses follow this envelope.
 */

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  error?: string;
}

export const successResponse = <T>(
  data: T,
  message?: string,
): ApiResponse<T> => ({
  success: true,
  message,
  data,
});

export const errorResponse = (
  message: string,
  error?: string,
): ApiResponse<never> => ({
  success: false,
  message,
  error,
});
