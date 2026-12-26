export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  divitap: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          actor_user_id: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          metadata: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          created_at?: string
          entity_id: string
          entity_type: string
          id: string
          metadata?: NonNullable<Json>
        }
        Update: {
          action?: string
          actor_user_id?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
        }
        Relationships: []
      }
      balance_share_links: {
        Row: {
          created_at: string
          currency: string
          expires_at: string | null
          group_id: string | null
          id: string
          owner_user_id: string
          revoked_at: string | null
          share_token: string
          summary_json: NonNullable<Json>
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          expires_at?: string | null
          group_id?: string | null
          id: string
          owner_user_id: string
          revoked_at?: string | null
          share_token: string
          summary_json?: NonNullable<Json>
          title: string
        }
        Update: {
          created_at?: string
          currency?: string
          expires_at?: string | null
          group_id?: string | null
          id?: string
          owner_user_id?: string
          revoked_at?: string | null
          share_token?: string
          summary_json?: NonNullable<Json>
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "balance_share_links_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      blocked_inviters: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: []
      }
      budgets: {
        Row: {
          category: string
          created_at: string
          currency: string
          id: string
          limit_minor: number
          month_key: string | null
          owner_user_id: string
          space_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          currency: string
          id: string
          limit_minor: number
          month_key?: string | null
          owner_user_id: string
          space_id: string
        }
        Update: {
          category?: string
          created_at?: string
          currency?: string
          id?: string
          limit_minor?: number
          month_key?: string | null
          owner_user_id?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "personal_spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_records: {
        Row: {
          consent_type: string
          granted: boolean
          id: string
          recorded_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consent_type: string
          granted: boolean
          id: string
          recorded_at?: string
          user_id: string
        }
        Update: {
          consent_type?: string
          granted?: boolean
          id?: string
          recorded_at?: string
          user_id?: string
        }
        Relationships: []
      }
      entitlements: {
        Row: {
          expires_at: string | null
          source: string
          tier: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          source?: string
          tier?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string | null
          source?: string
          tier?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      friends: {
        Row: {
          claimed_at: string | null
          created_at: string
          display_name: string
          friend_removed_at: string | null
          friend_user_id: string | null
          id: string
          owner_name: string | null
          owner_user_id: string
          placeholder_email: string | null
          removed_at: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          created_at?: string
          display_name: string
          friend_removed_at?: string | null
          friend_user_id?: string | null
          id: string
          owner_name?: string | null
          owner_user_id: string
          placeholder_email?: string | null
          removed_at?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          claimed_at?: string | null
          created_at?: string
          display_name?: string
          friend_removed_at?: string | null
          friend_user_id?: string | null
          id?: string
          owner_name?: string | null
          owner_user_id?: string
          placeholder_email?: string | null
          removed_at?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      group_invites: {
        Row: {
          channel: string
          created_at: string
          expires_at: string
          group_id: string
          id: string
          invited_by: string
          member_id: string | null
          target: string | null
          token_hash: string | null
          join_from_invite: string | null
        }
        ComputedFields: "join_from_invite"
        Insert: {
          channel: string
          created_at?: string
          expires_at?: string
          group_id: string
          id?: string
          invited_by: string
          member_id?: string | null
          target?: string | null
          token_hash?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          expires_at?: string
          group_id?: string
          id?: string
          invited_by?: string
          member_id?: string | null
          target?: string | null
          token_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_invites_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_invites_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "group_members"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          display_name: string | null
          group_id: string
          id: string
          joined_at: string
          left_at: string | null
          placeholder_name: string | null
          role: string
          updated_at: string
          user_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          display_name?: string | null
          group_id: string
          id: string
          joined_at?: string
          left_at?: string | null
          placeholder_name?: string | null
          role?: string
          updated_at?: string
          user_id?: string | null
          version?: number
        }
        Update: {
          display_name?: string | null
          group_id?: string
          id?: string
          joined_at?: string
          left_at?: string | null
          placeholder_name?: string | null
          role?: string
          updated_at?: string
          user_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string
          group_mode: string
          id: string
          logo: string | null
          name: string
          trip_currency: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by: string
          group_mode?: string
          id: string
          logo?: string | null
          name: string
          trip_currency?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string
          group_mode?: string
          id?: string
          logo?: string | null
          name?: string
          trip_currency?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      invite_send_log: {
        Row: {
          channel: string
          invited_by: string
          sent_at: string
          target: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          invited_by: string
          sent_at?: string
          target?: string | null
        }
        Update: {
          channel?: string
          invited_by?: string
          sent_at?: string
          target?: string | null
        }
        Relationships: []
      }
      ledger_entries: {
        Row: {
          amount_minor: number
          base_currency: string | null
          category: string | null
          counterparty_user_id: string | null
          created_at: string
          created_by: string
          currency: string
          description: string
          entry_kind: string
          exchange_rate_micros: number
          friend_link_id: string | null
          group_id: string | null
          id: string
          idempotency_key: string
          payers_json: NonNullable<Json>
          received_at: string
          recurring_rule_id: string | null
          split_type: string | null
          splits_json: NonNullable<Json>
          target_entry_id: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          base_currency?: string | null
          category?: string | null
          counterparty_user_id?: string | null
          created_at?: string
          created_by: string
          currency: string
          description: string
          entry_kind: string
          exchange_rate_micros?: number
          friend_link_id?: string | null
          group_id?: string | null
          id: string
          idempotency_key: string
          payers_json?: NonNullable<Json>
          received_at?: string
          recurring_rule_id?: string | null
          split_type?: string | null
          splits_json?: NonNullable<Json>
          target_entry_id?: string | null
          version?: number
        }
        Update: {
          amount_minor?: number
          base_currency?: string | null
          category?: string | null
          counterparty_user_id?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          description?: string
          entry_kind?: string
          exchange_rate_micros?: number
          friend_link_id?: string | null
          group_id?: string | null
          id?: string
          idempotency_key?: string
          payers_json?: NonNullable<Json>
          received_at?: string
          recurring_rule_id?: string | null
          split_type?: string | null
          splits_json?: NonNullable<Json>
          target_entry_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_friend_link_id_fkey"
            columns: ["friend_link_id"]
            isOneToOne: false
            referencedRelation: "friends"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ledger_entries_target_entry_id_fkey"
            columns: ["target_entry_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      merchant_rules: {
        Row: {
          category: string
          default_decision: string
          hit_count: number
          id: string
          normalized_merchant: string
          owner_user_id: string
          target_group_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          default_decision: string
          hit_count?: number
          id: string
          normalized_merchant: string
          owner_user_id: string
          target_group_id?: string | null
          updated_at?: string
        }
        Update: {
          category?: string
          default_decision?: string
          hit_count?: number
          id?: string
          normalized_merchant?: string
          owner_user_id?: string
          target_group_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merchant_rules_target_group_id_fkey"
            columns: ["target_group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_entries: {
        Row: {
          amount_minor: number
          category: string
          created_at: string
          currency: string
          id: string
          idempotency_key: string
          is_month_closing: boolean
          is_reimbursable: boolean
          kind: string
          merchant: string
          month_key: string
          owner_user_id: string
          paid_from: string | null
          received_at: string
          reimbursement_status: string
          space_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          category?: string
          created_at?: string
          currency: string
          id?: string
          idempotency_key: string
          is_month_closing?: boolean
          is_reimbursable?: boolean
          kind?: string
          merchant?: string
          month_key: string
          owner_user_id: string
          paid_from?: string | null
          received_at?: string
          reimbursement_status?: string
          space_id: string
        }
        Update: {
          amount_minor?: number
          category?: string
          created_at?: string
          currency?: string
          id?: string
          idempotency_key?: string
          is_month_closing?: boolean
          is_reimbursable?: boolean
          kind?: string
          merchant?: string
          month_key?: string
          owner_user_id?: string
          paid_from?: string | null
          received_at?: string
          reimbursement_status?: string
          space_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_entries_space_id_fkey"
            columns: ["space_id"]
            isOneToOne: false
            referencedRelation: "personal_spaces"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_spaces: {
        Row: {
          created_at: string
          currency: string
          id: string
          kind: string
          name: string
          owner_user_id: string
          received_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string
          id: string
          kind?: string
          name: string
          owner_user_id: string
          received_at?: string
        }
        Update: {
          created_at?: string
          currency?: string
          id?: string
          kind?: string
          name?: string
          owner_user_id?: string
          received_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar: string | null
          avatar_viewers: string[]
          avatar_visibility: string
          created_at: string
          default_currency: string
          deleted_at: string | null
          display_name: string
          id: string
        }
        ComputedFields: never
        Insert: {
          avatar?: string | null
          avatar_viewers?: string[]
          avatar_visibility?: string
          created_at?: string
          default_currency?: string
          deleted_at?: string | null
          display_name: string
          id: string
        }
        Update: {
          avatar?: string | null
          avatar_viewers?: string[]
          avatar_visibility?: string
          created_at?: string
          default_currency?: string
          deleted_at?: string | null
          display_name?: string
          id?: string
        }
        Relationships: []
      }
      recurring_expenses: {
        Row: {
          active: boolean
          amount_minor: number
          created_at: string
          created_by: string
          currency: string
          description: string
          frequency: string
          friend_link_id: string | null
          group_id: string | null
          id: string
          last_generated_ms: number | null
          next_due_ms: number
          participant_ids_json: NonNullable<Json>
          payer_id: string
          split_type: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_minor: number
          created_at?: string
          created_by: string
          currency: string
          description: string
          frequency: string
          friend_link_id?: string | null
          group_id?: string | null
          id: string
          last_generated_ms?: number | null
          next_due_ms: number
          participant_ids_json?: NonNullable<Json>
          payer_id: string
          split_type?: string
        }
        Update: {
          active?: boolean
          amount_minor?: number
          created_at?: string
          created_by?: string
          currency?: string
          description?: string
          frequency?: string
          friend_link_id?: string | null
          group_id?: string | null
          id?: string
          last_generated_ms?: number | null
          next_due_ms?: number
          participant_ids_json?: NonNullable<Json>
          payer_id?: string
          split_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_expenses_friend_link_id_fkey"
            columns: ["friend_link_id"]
            isOneToOne: false
            referencedRelation: "friends"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_expenses_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
        ]
      }
      schema_health: {
        Row: {
          created_at: string
          id: number
          phase: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: number
          phase?: string
        }
        Update: {
          created_at?: string
          id?: number
          phase?: string
        }
        Relationships: []
      }
      user_preferences: {
        Row: {
          digest_hour: number
          digest_mode: boolean
          owner_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          digest_hour?: number
          digest_mode?: boolean
          owner_user_id: string
          updated_at?: string
        }
        Update: {
          digest_hour?: number
          digest_mode?: boolean
          owner_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accept_friend_invite: { Args: { p_token: string }; Returns: string }
      accept_group_invite: { Args: { p_token: string }; Returns: string }
      accept_group_invite_by_id: {
        Args: { p_invite_id: string }
        Returns: string
      }
      account_display_name: { Args: { p_uid: string }; Returns: string }
      assert_group_has_room: {
        Args: { gid: string; max_members?: number }
        Returns: undefined
      }
      block_inviter: { Args: { p_invite_id: string }; Returns: undefined }
      can_see_avatar: { Args: { p_owner: string }; Returns: boolean }
      can_see_avatar_file: { Args: { p_name: string }; Returns: boolean }
      create_friend_invite: { Args: { p_friend_id: string }; Returns: string }
      create_group_invite: {
        Args: {
          p_channel: string
          p_group_id: string
          p_member_id?: string
          p_target?: string
        }
        Returns: string
      }
      decline_group_invite_by_id: {
        Args: { p_invite_id: string }
        Returns: undefined
      }
      delete_and_anonymize_account: {
        Args: { target_uid: string }
        Returns: undefined
      }
      delete_my_personal_data: { Args: never; Returns: undefined }
      delete_invites_for_account: {
        Args: { target_uid: string }
        Returns: undefined
      }
      get_readonly_balance_link: {
        Args: { p_token: string }
        Returns: {
          created_at: string
          currency: string
          summary_json: Json
          title: string
        }[]
      }
      group_is_empty: { Args: { gid: string }; Returns: boolean }
      invite_token_hash: { Args: { p_token: string }; Returns: string }
      import_batch: { Args: { payload: Json }; Returns: number }
      is_group_member: {
        Args: { target_group_id: string; target_user_id: string }
        Returns: boolean
      }
      join_from_invite: {
        Args: {
          inv: Omit<
            Database["divitap"]["Tables"]["group_invites"]["Row"],
            Database["divitap"]["Tables"]["group_invites"]["ComputedFields"]
          >
        }
        Returns: string
      }
      member_is_settled: { Args: { p_member_id: string }; Returns: boolean }
      my_invitations: {
        Args: Record<PropertyKey, never>
        Returns: {
          expires_at: string
          group_name: string
          invite_id: string
          inviter_name: string
        }[]
      }
      new_invite_token: { Args: Record<PropertyKey, never>; Returns: string }
      normalize_invite_target: {
        Args: { p_channel: string; p_target: string }
        Returns: string
      }
      preview_invite_link: {
        Args: { p_token: string }
        Returns: {
          expires_at: string
          group_name: string
          inviter_name: string
        }[]
      }
      purge_expired_invites: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      remove_my_phone: { Args: Record<PropertyKey, never>; Returns: undefined }
      safe_label: { Args: { max_len?: number; p: string }; Returns: string }
      share_token_hash: { Args: { p_token: string }; Returns: string }
      save_my_profile: {
        Args: {
          p_avatar?: string
          p_name: string
          p_viewers?: string[]
          p_visibility?: string
        }
        Returns: undefined
      }
      shared_avatars: {
        Args: never
        Returns: {
          avatar: string
          user_id: string
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  divitap: {
    Enums: {},
  },
} as const
