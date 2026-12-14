/**
 * Administrative writes.
 *
 * Kept apart from the read hooks each screen shares, because these are the calls
 * the server guards with IsAdmin — grouping them makes it obvious which parts of
 * the UI only an administrator can reach.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Department, Doctor, Patient, Room, StaffMember } from '@/types/api'

/** The server echoes a one-time password when it generated one for a new account. */
export type WithGeneratedPassword<T> = T & { generated_password?: string }

export interface DepartmentInput {
  name: string
  code: string
  description?: string
  floor?: string
  phone_extension?: string
  color?: string
  icon?: string
  is_emergency?: boolean
  accepts_walk_ins?: boolean
  is_active?: boolean
  display_order?: number
  hospital?: number | null
}

function useCatalogMutation<TVars, TResult>(request: (vars: TVars) => Promise<TResult>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: request,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['departments'] })
      client.invalidateQueries({ queryKey: ['rooms'] })
      client.invalidateQueries({ queryKey: ['doctors'] })
      client.invalidateQueries({ queryKey: ['staff'] })
      client.invalidateQueries({ queryKey: ['users'] })
      client.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useSaveDepartment() {
  return useCatalogMutation(async ({ id, ...payload }: DepartmentInput & { id?: number }) => {
    const { data } = id
      ? await api.patch<Department>(`/catalog/departments/${id}/`, payload)
      : await api.post<Department>('/catalog/departments/', payload)
    return data
  })
}

export function useDeleteDepartment() {
  return useCatalogMutation(async (id: number) => {
    await api.delete(`/catalog/departments/${id}/`)
  })
}

export interface RoomInput {
  department: number
  name: string
  kind?: Room['kind']
  floor?: string
  is_active?: boolean
}

export function useSaveRoom() {
  return useCatalogMutation(async ({ id, ...payload }: RoomInput & { id?: number }) => {
    const { data } = id
      ? await api.patch<Room>(`/catalog/rooms/${id}/`, payload)
      : await api.post<Room>('/catalog/rooms/', payload)
    return data
  })
}

export function useDeleteRoom() {
  return useCatalogMutation(async (id: number) => {
    await api.delete(`/catalog/rooms/${id}/`)
  })
}

export interface DoctorInput {
  email: string
  full_name: string
  phone?: string
  password?: string
  department: number
  room?: number | null
  specialization: string
  qualifications?: string
  license_number: string
  years_of_experience?: number
  bio?: string
  languages?: string
  consultation_fee: string
  slot_duration_minutes?: number
  avg_consultation_minutes?: number
  is_accepting_appointments?: boolean
  accepts_walk_ins?: boolean
}

export function useSaveDoctor() {
  return useCatalogMutation(
    async ({ id, ...payload }: Partial<DoctorInput> & { id?: number }) => {
      const { data } = id
        ? await api.patch<WithGeneratedPassword<Doctor>>(`/accounts/doctors/${id}/`, payload)
        : await api.post<WithGeneratedPassword<Doctor>>('/accounts/doctors/', payload)
      return data
    },
  )
}

export function useDeactivateDoctor() {
  return useCatalogMutation(async (id: number) => {
    await api.delete(`/accounts/doctors/${id}/`)
  })
}

export interface StaffInput {
  email: string
  full_name: string
  phone?: string
  password?: string
  role: 'RECEPTIONIST' | 'NURSE' | 'ADMIN'
  department?: number | null
  designation?: string
  employee_id?: string
  can_manage_queue?: boolean
}

export function useSaveStaff() {
  return useCatalogMutation(async ({ id, ...payload }: Partial<StaffInput> & { id?: number }) => {
    const { data } = id
      ? await api.patch<WithGeneratedPassword<StaffMember>>(`/accounts/staff/${id}/`, payload)
      : await api.post<WithGeneratedPassword<StaffMember>>('/accounts/staff/', payload)
    return data
  })
}

export function useDeactivateStaff() {
  return useCatalogMutation(async (id: number) => {
    await api.delete(`/accounts/staff/${id}/`)
  })
}

export interface PatientInput {
  email: string
  full_name: string
  phone?: string
  date_of_birth?: string | null
  gender?: string
  blood_group?: string
  address?: string
  city?: string
  emergency_contact_name?: string
  emergency_contact_phone?: string
  allergies?: string
  chronic_conditions?: string
  notes?: string
}

export function useSavePatient() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...payload }: Partial<PatientInput> & { id?: number }) => {
      const { data } = id
        ? await api.patch<Patient>(`/accounts/patients/${id}/`, payload)
        : await api.post<Patient>('/accounts/patients/', payload)
      return data
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['patients'] }),
  })
}
