import { createContext, useContext } from 'react'

export type ProfileContextValue = {
  profile: string
  setProfile: (profile: string) => void
  profiles: string[]
  refreshProfiles: () => Promise<void>
}

export const ProfileContext = createContext<ProfileContextValue>({
  profile: '',
  setProfile: () => undefined,
  profiles: [],
  refreshProfiles: async () => undefined,
})

export const useProfile = () => useContext(ProfileContext)
