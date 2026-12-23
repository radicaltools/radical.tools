import { create } from 'zustand'

/** Whether the Radical Hub dialog (components/HubSource.tsx) is open. */
export const useHubDialog = create<{ open: boolean }>()(() => ({ open: false }))
export const openHubDialog = (): void => useHubDialog.setState({ open: true })
export const closeHubDialog = (): void => useHubDialog.setState({ open: false })
