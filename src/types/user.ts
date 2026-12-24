/**
 * User type definitions.
 * Mirrors the users collection schema from database-architecture.md.
 */

import { UserRole, UserStatus } from '../utils/constants.js';

export interface User {
  _id?: string;
  name: string;
  email: string;
  avatar?: string;
  bloodGroup: string;
  district: string;
  upazila: string;
  role: UserRole;
  status: UserStatus;
  authId?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/** Public-safe user type — excludes authId and other internal fields */
export interface PublicUser {
  _id: string;
  name: string;
  email: string;
  avatar?: string;
  bloodGroup: string;
  district: string;
  upazila: string;
  role: UserRole;
  status: UserStatus;
  createdAt?: Date;
  updatedAt?: Date;
}
