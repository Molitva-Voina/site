import { apiRequest, authHeaders } from './client'

export interface PublicUserProfileDto {
  id: string
  accountKind: 'LAYPERSON' | 'CHURCH' | 'CLERGY'
  displayName: string
  avatarUrl: string | null
  churchName: string | null
  churchAddress: string | null
  diocese: { id: string, name: string } | null
  verified: boolean
}

export const getPublicUserProfile = async (accessToken: string, userId: string) => {
  const response = await apiRequest<PublicUserProfileDto>(`/api/v1/users/${userId}/profile`, {
    headers: authHeaders(accessToken),
  })
  return response.data
}
