// The only data entry point for screens and components (enforced by ESLint).
// Screens never import supabaseClient or the SQLite modules directly; when a call
// needs caching, offline queueing or a different backend, it changes here.
export {
  acceptGroupInvite,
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
export type { GroupInvitation } from './supabaseClient';
