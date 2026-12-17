import { apiSlice } from '../app/store/apiSlice';

export type AccountDeletionStatus =
  'PENDING' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

export interface AccountDependenciesSummary {
  userId: string;
  organizationId: string;
  organizationName: string;
  fullName: string;
  email: string;
  phone: string;
  accountStatus: string;
  roles: string[];
  isParent: boolean;
  isStudent: boolean;
  isStaff: boolean;
  isOrganizationAdmin: boolean;
  linkedStudents: Array<{
    studentId: string;
    name: string;
    admissionNo: string;
    relationship: string;
    isPrimaryContact: boolean;
  }>;
  linkedParentsCount: number;
  retentionObligations: string[];
  safeguardNotices: string[];
}

export interface DeletionAuditEntry {
  id: string;
  actionType: string;
  workflowStatus: AccountDeletionStatus;
  actorUserId: string | null;
  actorName: string | null;
  note: string | null;
  actionAt: string;
}

export interface AccountDeletionRequestDto {
  id: string;
  reference: string;
  userId: string;
  organizationId: string;
  requesterName: string;
  requesterEmail: string;
  requesterPhone: string;
  requesterRoles: string[];
  reason: string | null;
  status: AccountDeletionStatus;
  requestedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewedByName: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  rejectionReason: string | null;
  adminNotes: string | null;
  dependencies?: AccountDependenciesSummary;
  auditTrail: DeletionAuditEntry[];
}

export interface MyDeletionOverviewResponse {
  account: AccountDependenciesSummary;
  requests: AccountDeletionRequestDto[];
}

export const accountDeletionApi = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getMyAccountDeletionOverview: builder.query<MyDeletionOverviewResponse, void>({
      query: () => '/v1/account-deletion/me',
      transformResponse: (res: { data: MyDeletionOverviewResponse }) => res.data,
      providesTags: ['AccountDeletion'],
    }),

    createAccountDeletionRequest: builder.mutation<
      { data: AccountDeletionRequestDto; idempotentReused: boolean },
      { reason?: string; confirmDeletion: boolean; confirmationText?: string }
    >({
      query: (body) => ({
        url: '/v1/account-deletion/requests',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['AccountDeletion'],
    }),

    cancelAccountDeletionRequest: builder.mutation<
      AccountDeletionRequestDto,
      { id: string; note?: string }
    >({
      query: ({ id, note }) => ({
        url: `/v1/account-deletion/requests/${id}/cancel`,
        method: 'POST',
        body: { note },
      }),
      transformResponse: (res: { data: AccountDeletionRequestDto }) => res.data,
      invalidatesTags: ['AccountDeletion'],
    }),

    listAdminAccountDeletionRequests: builder.query<
      AccountDeletionRequestDto[],
      { status?: string; search?: string } | void
    >({
      query: (params) => ({
        url: '/v1/account-deletion/admin/requests',
        params: params || undefined,
      }),
      transformResponse: (res: { data: AccountDeletionRequestDto[] }) => res.data,
      providesTags: ['AccountDeletion'],
    }),

    reviewAdminAccountDeletionRequest: builder.mutation<
      AccountDeletionRequestDto,
      {
        id: string;
        decision: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';
        rejectionReason?: string;
        adminNotes?: string;
      }
    >({
      query: ({ id, ...body }) => ({
        url: `/v1/account-deletion/admin/requests/${id}/review`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (res: { data: AccountDeletionRequestDto }) => res.data,
      invalidatesTags: ['AccountDeletion'],
    }),

    completeAdminAccountDeletionRequest: builder.mutation<
      AccountDeletionRequestDto,
      { id: string; adminNotes?: string }
    >({
      query: ({ id, adminNotes }) => ({
        url: `/v1/account-deletion/admin/requests/${id}/complete`,
        method: 'POST',
        body: { adminNotes },
      }),
      transformResponse: (res: { data: AccountDeletionRequestDto }) => res.data,
      invalidatesTags: ['AccountDeletion'],
    }),
  }),
});

export const {
  useGetMyAccountDeletionOverviewQuery,
  useCreateAccountDeletionRequestMutation,
  useCancelAccountDeletionRequestMutation,
  useListAdminAccountDeletionRequestsQuery,
  useReviewAdminAccountDeletionRequestMutation,
  useCompleteAdminAccountDeletionRequestMutation,
} = accountDeletionApi;
