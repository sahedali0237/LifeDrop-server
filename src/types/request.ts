/**
 * Donation request type definitions.
 * Mirrors the donation_requests collection schema from database-architecture.md.
 */

import { RequestStatus } from '../utils/constants.js';

export interface DonationRequest {
  _id?: string;
  requesterId: string;
  requesterName?: string;
  requesterEmail?: string;
  recipientName: string;
  recipientDistrict: string;
  recipientUpazila: string;
  hospitalName: string;
  fullAddress: string;
  bloodGroup: string;
  donationDate: Date;
  donationTime: string;
  requestMessage: string;
  status: RequestStatus;
  donorId?: string | null;
  donorName?: string;
  donorEmail?: string;
  donorPhone?: string;
  contactNumber?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface DonationRequestFilter {
  status?: RequestStatus;
  requesterId?: string;
  bloodGroup?: string;
  district?: string;
  upazila?: string;
}
