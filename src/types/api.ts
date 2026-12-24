/**
 * API response type definitions.
 */

import { ApiResponse } from '../utils/api-response.js';

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuthTokens {
  accessToken: string;
}
