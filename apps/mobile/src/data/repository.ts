// The only data entry point for screens and components (enforced by ESLint).
// Screens never import supabaseClient or the SQLite modules directly; when a call
// needs caching, offline queueing or a different backend, it changes here.
export {
  acceptFriendInvite,
  acceptGroupInvite,
  createFriendInvite,
  createGroupInvite,
  declineGroupInvite,
  flushOutboxToSupabase,
  getSupabaseConfig,
  listMyInvitations,
  resendSignupEmail,
  resetPasswordForEmail,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  updatePassword,
} from './supabaseClient';
export { changeEmail, changePassword, refreshAccount, saveProfile, signInWithGoogle } from './account';
export type { MyProfile, ProfileChange } from './account';
export { openBalanceLink } from './balanceLink';
export { getLocalLocale, setAppLock } from './local/settings';
export { saveGroupDetails, type GroupChange } from './groupPhotos';
export type { GroupInvitation } from './supabaseClient';
export type { ImportTarget } from './local/importBatch';
