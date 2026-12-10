
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "access_requests": {
                  Row: {
                    "approved_user_id": string | null,"clinic_id": string,"designation": string | null,"email": string,"full_name": string,"id": string,"rejection_reason": string | null,"requested_at": string,"reviewed_at": string | null,"reviewed_by": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_user_id"?: string | null,"clinic_id"?: string,"designation"?: string | null,"email": string,"full_name": string,"id"?: string,"rejection_reason"?: string | null,"requested_at"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string
                  }
                  Update: {
                    "approved_user_id"?: string | null,"clinic_id"?: string,"designation"?: string | null,"email"?: string,"full_name"?: string,"id"?: string,"rejection_reason"?: string | null,"requested_at"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "access_requests_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"appointments": {
                  Row: {
                    "created_at": string,"end_at": string,"google_calendar_id": string | null,"google_event_id": string | null,"google_sync_error": string | null,"google_sync_revision": number,"google_sync_status": string | null,"google_synced_at": string | null,"id": string,"notes": string | null,"patient_id": string,"reason": string | null,"start_at": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_at": string,"google_calendar_id"?: string | null,"google_event_id"?: string | null,"google_sync_error"?: string | null,"google_sync_revision"?: number,"google_sync_status"?: string | null,"google_synced_at"?: string | null,"id"?: string,"notes"?: string | null,"patient_id": string,"reason"?: string | null,"start_at": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"end_at"?: string,"google_calendar_id"?: string | null,"google_event_id"?: string | null,"google_sync_error"?: string | null,"google_sync_revision"?: number,"google_sync_status"?: string | null,"google_synced_at"?: string | null,"id"?: string,"notes"?: string | null,"patient_id"?: string,"reason"?: string | null,"start_at"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    }
                  ]
                },"clinic_members": {
                  Row: {
                    "clinic_id": string,"created_at": string,"deactivated_at": string | null,"deactivated_by": string | null,"id": string,"joined_at": string,"role": string,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clinic_id"?: string,"created_at"?: string,"deactivated_at"?: string | null,"deactivated_by"?: string | null,"id"?: string,"joined_at"?: string,"role": string,"status"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "clinic_id"?: string,"created_at"?: string,"deactivated_at"?: string | null,"deactivated_by"?: string | null,"id"?: string,"joined_at"?: string,"role"?: string,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clinic_members_clinic_id_fkey"
      columns: ["clinic_id"]
isOneToOne: false
      referencedRelation: "clinics"
      referencedColumns: ["id"]
    }
                  ]
                },"clinics": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"patient_files": {
                  Row: {
                    "archived_at": string | null,"archived_by": string | null,"category": string,"created_at": string,"description": string | null,"file_size": number,"finalized_at": string | null,"id": string,"mime_type": string,"operation_id": string | null,"original_file_name": string,"patient_id": string,"reserved_at": string | null,"staged_at": string | null,"storage_path": string,"upload_status": string,"uploaded_by": string | null,"visit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"category": string,"created_at"?: string,"description"?: string | null,"file_size": number,"finalized_at"?: string | null,"id"?: string,"mime_type": string,"operation_id"?: string | null,"original_file_name": string,"patient_id": string,"reserved_at"?: string | null,"staged_at"?: string | null,"storage_path": string,"upload_status"?: string,"uploaded_by"?: string | null,"visit_id"?: string | null
                  }
                  Update: {
                    "archived_at"?: string | null,"archived_by"?: string | null,"category"?: string,"created_at"?: string,"description"?: string | null,"file_size"?: number,"finalized_at"?: string | null,"id"?: string,"mime_type"?: string,"operation_id"?: string | null,"original_file_name"?: string,"patient_id"?: string,"reserved_at"?: string | null,"staged_at"?: string | null,"storage_path"?: string,"upload_status"?: string,"uploaded_by"?: string | null,"visit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "patient_files_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "patient_files_visit_patient_fk"
      columns: ["visit_id","patient_id"]
isOneToOne: false
      referencedRelation: "visits"
      referencedColumns: ["id","patient_id"]
    }
                  ]
                },"patients": {
                  Row: {
                    "address": string | null,"age_recorded_at": string | null,"age_years": number | null,"archived_at": string | null,"archived_by": string | null,"blood_group": string | null,"created_at": string,"date_of_birth": string | null,"email": string | null,"full_name": string,"general_notes": string | null,"id": string,"medical_alerts": string | null,"op_number": string,"phone": string | null,"phone_secondary": string | null,"revision": number,"sex": string | null,"updated_at": string,"effective_age_years": number | null
                  }
                  ComputedFields: "effective_age_years"
                  Insert: {
                    "address"?: string | null,"age_recorded_at"?: string | null,"age_years"?: number | null,"archived_at"?: string | null,"archived_by"?: string | null,"blood_group"?: string | null,"created_at"?: string,"date_of_birth"?: string | null,"email"?: string | null,"full_name": string,"general_notes"?: string | null,"id"?: string,"medical_alerts"?: string | null,"op_number": string,"phone"?: string | null,"phone_secondary"?: string | null,"revision"?: number,"sex"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"age_recorded_at"?: string | null,"age_years"?: number | null,"archived_at"?: string | null,"archived_by"?: string | null,"blood_group"?: string | null,"created_at"?: string,"date_of_birth"?: string | null,"email"?: string | null,"full_name"?: string,"general_notes"?: string | null,"id"?: string,"medical_alerts"?: string | null,"op_number"?: string,"phone"?: string | null,"phone_secondary"?: string | null,"revision"?: number,"sex"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"treatment_sessions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"patient_id": string,"performed_at": string,"session_notes": string | null,"treatment_id": string,"visit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"patient_id": string,"performed_at"?: string,"session_notes"?: string | null,"treatment_id": string,"visit_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"patient_id"?: string,"performed_at"?: string,"session_notes"?: string | null,"treatment_id"?: string,"visit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "treatment_sessions_treatment_patient_fk"
      columns: ["treatment_id","patient_id"]
isOneToOne: false
      referencedRelation: "treatments"
      referencedColumns: ["id","patient_id"]
    },{
      foreignKeyName: "treatment_sessions_visit_patient_fk"
      columns: ["visit_id","patient_id"]
isOneToOne: false
      referencedRelation: "visits"
      referencedColumns: ["id","patient_id"]
    }
                  ]
                },"treatments": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"description": string | null,"estimated_date": string | null,"id": string,"notes": string | null,"patient_id": string,"status": string,"tooth_numbers": (string)[] | null,"treatment_date": string | null,"treatment_type": string,"updated_at": string,"visit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"description"?: string | null,"estimated_date"?: string | null,"id"?: string,"notes"?: string | null,"patient_id": string,"status"?: string,"tooth_numbers"?: (string)[] | null,"treatment_date"?: string | null,"treatment_type": string,"updated_at"?: string,"visit_id"?: string | null
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"description"?: string | null,"estimated_date"?: string | null,"id"?: string,"notes"?: string | null,"patient_id"?: string,"status"?: string,"tooth_numbers"?: (string)[] | null,"treatment_date"?: string | null,"treatment_type"?: string,"updated_at"?: string,"visit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "treatments_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "treatments_visit_patient_fk"
      columns: ["visit_id","patient_id"]
isOneToOne: false
      referencedRelation: "visits"
      referencedColumns: ["id","patient_id"]
    }
                  ]
                },"users": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"designation": string | null,"full_name": string,"id": string,"last_login_at": string | null,"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"designation"?: string | null,"full_name": string,"id": string,"last_login_at"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"designation"?: string | null,"full_name"?: string,"id"?: string,"last_login_at"?: string | null,"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"visit_revisions": {
                  Row: {
                    "amended_at": string,"amended_by": string | null,"amendment_reason": string,"id": string,"patient_id": string,"previous_data": NonNullable<Json>,"revision_number": number,"visit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amended_at"?: string,"amended_by"?: string | null,"amendment_reason": string,"id"?: string,"patient_id": string,"previous_data": NonNullable<Json>,"revision_number": number,"visit_id": string
                  }
                  Update: {
                    "amended_at"?: string,"amended_by"?: string | null,"amendment_reason"?: string,"id"?: string,"patient_id"?: string,"previous_data"?: NonNullable<Json>,"revision_number"?: number,"visit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "visit_revisions_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "visit_revisions_visit_id_fkey"
      columns: ["visit_id"]
isOneToOne: false
      referencedRelation: "visits"
      referencedColumns: ["id"]
    }
                  ]
                },"visits": {
                  Row: {
                    "amended_at": string | null,"amended_by": string | null,"amendment_reason": string | null,"appointment_id": string | null,"chief_complaint": string | null,"clinical_findings": string | null,"clinical_notes": string | null,"consent_details": string | null,"created_at": string,"created_by": string | null,"diagnosis": string | null,"finalized_at": string | null,"id": string,"patient_id": string,"procedures_performed": string | null,"updated_at": string,"visited_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amended_at"?: string | null,"amended_by"?: string | null,"amendment_reason"?: string | null,"appointment_id"?: string | null,"chief_complaint"?: string | null,"clinical_findings"?: string | null,"clinical_notes"?: string | null,"consent_details"?: string | null,"created_at"?: string,"created_by"?: string | null,"diagnosis"?: string | null,"finalized_at"?: string | null,"id"?: string,"patient_id": string,"procedures_performed"?: string | null,"updated_at"?: string,"visited_at"?: string
                  }
                  Update: {
                    "amended_at"?: string | null,"amended_by"?: string | null,"amendment_reason"?: string | null,"appointment_id"?: string | null,"chief_complaint"?: string | null,"clinical_findings"?: string | null,"clinical_notes"?: string | null,"consent_details"?: string | null,"created_at"?: string,"created_by"?: string | null,"diagnosis"?: string | null,"finalized_at"?: string | null,"id"?: string,"patient_id"?: string,"procedures_performed"?: string | null,"updated_at"?: string,"visited_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "visits_appointment_patient_fk"
      columns: ["appointment_id","patient_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id","patient_id"]
    },{
      foreignKeyName: "visits_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "admin_change_staff":
{ Args: { "p_action": string,"p_actor_id": string,"p_target_id": string }; Returns: Json
                           },
"admin_finish_staff":
{ Args: { "p_actor_id": string,"p_claim_id": string,"p_user_id": string }; Returns: Json
                           },
"admin_prepare_staff":
{ Args: { "p_actor_id": string,"p_designation"?: string,"p_email"?: string,"p_full_name"?: string,"p_request_id"?: string }; Returns: Json
                           },
"admin_reject_access_request":
{ Args: { "p_actor_id": string,"p_reason"?: string,"p_request_id": string }; Returns: Json
                           },
"amend_visit":
{ Args: { "p_chief_complaint"?: string,"p_clinical_findings"?: string,"p_clinical_notes"?: string,"p_consent_details"?: string,"p_diagnosis"?: string,"p_procedures_performed"?: string,"p_reason"?: string,"p_visit_id": string }; Returns: {
              "amended_at": string | null,
"amended_by": string | null,
"amendment_reason": string | null,
"appointment_id": string | null,
"chief_complaint": string | null,
"clinical_findings": string | null,
"clinical_notes": string | null,
"consent_details": string | null,
"created_at": string,
"created_by": string | null,
"diagnosis": string | null,
"finalized_at": string | null,
"id": string,
"patient_id": string,
"procedures_performed": string | null,
"updated_at": string,
"visited_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: true
        isSetofReturn: false
      } },
"archive_patient_file":
{ Args: { "p_file_id": string,"p_reason"?: string }; Returns: Json
                           },
"claim_google_calendar_sync_jobs":
{ Args: { "p_limit"?: number }; Returns: {
              "appointment_id": string,"attempts": number,"connection_generation": number,"id": string,"operation": string,"revision": number,"worker_token": string
            }[]
                           },
"claim_patient_file_deletion_jobs":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"file_id": string,"id": string,"patient_id": string,"storage_path": string,"worker_token": string
            }[]
                           },
"complete_account_setup_tx":
{ Args: { "p_actor_id": string,"p_designation": string,"p_full_name": string,"p_phone": string }; Returns: Json
                           },
"complete_appointment_with_visit":
{ Args: { "p_appointment_id": string,"p_chief_complaint"?: string,"p_clinical_findings"?: string,"p_clinical_notes"?: string,"p_consent_details"?: string,"p_diagnosis"?: string,"p_finalize"?: boolean,"p_procedures_performed"?: string,"p_visited_at"?: string }; Returns: {
              "amended_at": string | null,
"amended_by": string | null,
"amendment_reason": string | null,
"appointment_id": string | null,
"chief_complaint": string | null,
"clinical_findings": string | null,
"clinical_notes": string | null,
"consent_details": string | null,
"created_at": string,
"created_by": string | null,
"diagnosis": string | null,
"finalized_at": string | null,
"id": string,
"patient_id": string,
"procedures_performed": string | null,
"updated_at": string,
"visited_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "visits"
        isOneToOne: true
        isSetofReturn: false
      } },
"complete_google_calendar_sync_job":
{ Args: { "p_appointment_id": string,"p_calendar_id"?: string,"p_event_id"?: string,"p_job_id": string,"p_revision": number,"p_status": string,"p_sync_error"?: string,"p_synced_at"?: string,"p_worker_token": string }; Returns: boolean
                           } |
{ Args: { "p_appointment_id": string,"p_calendar_id"?: string,"p_connection_generation"?: number,"p_event_id"?: string,"p_job_id": string,"p_revision": number,"p_status": string,"p_sync_error"?: string,"p_synced_at"?: string,"p_worker_token": string }; Returns: boolean
                           },
"complete_my_account_setup":
{ Args: { "p_designation": string,"p_full_name": string,"p_phone": string }; Returns: Json
                           },
"complete_patient_file_deletion":
{ Args: { "p_job_id": string,"p_object_missing"?: boolean,"p_worker_token": string }; Returns: boolean
                           },
"consume_google_calendar_oauth_state":
{ Args: { "p_operation"?: string,"p_state_hash": string }; Returns: {
              "operation": string,"user_id": string
            }[]
                           },
"create_google_calendar_oauth_state":
{ Args: { "p_expires_at": string,"p_operation": string,"p_state_hash": string,"p_user_id": string }; Returns: undefined
                           },
"current_clinic_access":
{ Args: Record<PropertyKey, never>; Returns: {
              "access_request_status": string,"avatar_url": string,"clinic_id": string,"designation": string,"email": string,"full_name": string,"member_status": string,"phone": string,"role": string
            }[]
                           },
"delete_google_calendar_connection":
{ Args: { "p_actor_id"?: string }; Returns: undefined
                           },
"disconnect_google_calendar":
{ Args: { "p_actor_id"?: string }; Returns: undefined
                           },
"drop_stale_google_calendar_sync_job":
{ Args: { "p_job_id": string,"p_worker_token": string }; Returns: boolean
                           } |
{ Args: { "p_connection_generation"?: number,"p_job_id": string,"p_worker_token": string }; Returns: boolean
                           },
"effective_age_years":
{ Args: { "p": Omit<Database["public"]['Tables']["patients"]['Row'], Database["public"]['Tables']["patients"]['ComputedFields']> }; Returns: number
                           },
"enqueue_orphaned_patient_file_deletion":
{ Args: { "p_file_id": string,"p_grace_minutes"?: number,"p_patient_id": string,"p_reason": string,"p_requested_by": string,"p_storage_path": string }; Returns: string
                           },
"fail_google_calendar_sync_job":
{ Args: { "p_appointment_id": string,"p_error": string,"p_job_id": string,"p_revision": number,"p_worker_token": string }; Returns: boolean
                           } |
{ Args: { "p_appointment_id": string,"p_connection_generation"?: number,"p_error": string,"p_job_id": string,"p_revision": number,"p_worker_token": string }; Returns: boolean
                           },
"fail_patient_file_deletion_job":
{ Args: { "p_error": string,"p_job_id": string,"p_worker_token": string }; Returns: boolean
                           },
"finalize_patient_file":
{ Args: { "p_file_id": string }; Returns: Json
                           },
"find_patient_file_paths":
{ Args: { "p_paths": (string)[] }; Returns: {
              "storage_path": string
            }[]
                           },
"get_audit_logs":
{ Args: { "p_limit"?: number }; Returns: {
              "action": string,"actor_id": string,"actor_role": string,"entity_id": string,"entity_type": string,"id": string,"metadata": Json,"occurred_at": string
            }[]
                           },
"get_dashboard_snapshot":
{ Args: { "p_include_access_requests": boolean,"p_registered_since": string,"p_today_start": string,"p_tomorrow_start": string,"p_week_end": string }; Returns: Json
                           },
"get_google_calendar_connection":
{ Args: { "p_include_secret"?: boolean }; Returns: {
              "account_email": string,"backoff_until": string,"encrypted_refresh_token": string,"last_error": string,"last_synced_at": string,"status": string,"token_iv": string
            }[]
                           },
"get_google_calendar_status":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_operational_diagnostics":
{ Args: Record<PropertyKey, never>; Returns: Json
                           } |
{ Args: { "p_actor_id": string }; Returns: Json
                           },
"get_patient_file_reconciliation_state":
{ Args: { "p_scan_key": string }; Returns: {
              "cursor_id": string,"cursor_offset": number,"cursor_reserved_at": string,"cursor_text": string,"last_completed_at": string,"last_run_at": string,"scan_key": string
            }[]
                           },
"get_team_directory":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"has_clinic_member_email":
{ Args: { "p_email": string }; Returns: boolean
                           },
"list_clinic_directory":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_url": string,"created_at": string,"designation": string,"email": string,"full_name": string,"id": string,"last_login_at": string,"phone": string,"role": string,"status": string
            }[]
                           },
"list_clinic_directory_service":
{ Args: Record<PropertyKey, never>; Returns: {
              "avatar_url": string,"created_at": string,"designation": string,"email": string,"full_name": string,"id": string,"last_login_at": string,"phone": string,"role": string,"status": string
            }[]
                           },
"list_expired_patient_file_reservations":
{ Args: { "p_grace_minutes"?: number,"p_limit"?: number }; Returns: {
              "file_id": string,"patient_id": string,"reserved_at": string,"storage_path": string
            }[]
                           },
"list_expired_patient_file_reservations_paginated":
{ Args: { "p_cursor_id"?: string,"p_cursor_reserved_at"?: string,"p_grace_minutes"?: number,"p_limit"?: number }; Returns: {
              "file_id": string,"has_more": boolean,"patient_id": string,"reserved_at": string,"storage_path": string
            }[]
                           },
"list_patient_files_for_integrity":
{ Args: { "p_limit"?: number }; Returns: {
              "file_id": string,"finalized_at": string,"patient_id": string,"staged_at": string,"storage_path": string,"upload_status": string
            }[]
                           },
"mark_google_calendar_connection_expired":
{ Args: { "p_error": string }; Returns: undefined
                           },
"mark_patient_file_staged":
{ Args: { "p_file_id": string }; Returns: Json
                           },
"record_login_activity":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"record_worker_telemetry":
{ Args: { "p_component": string,"p_duration_ms"?: number,"p_error_class"?: string,"p_event": string,"p_metrics"?: Json,"p_outcome"?: string,"p_request_id"?: string,"p_severity"?: string }; Returns: string
                           },
"reject_clinic_access_request":
{ Args: { "p_reason"?: string,"p_request_id": string }; Returns: Json
                           },
"request_patient_file_deletion":
{ Args: { "p_file_id": string,"p_reason"?: string }; Returns: Json
                           },
"reschedule_google_calendar_sync_job":
{ Args: { "p_available_at": string,"p_job_id": string,"p_last_error": string,"p_worker_token": string }; Returns: boolean
                           } |
{ Args: { "p_available_at": string,"p_connection_generation"?: number,"p_job_id": string,"p_last_error": string,"p_worker_token": string }; Returns: boolean
                           },
"reserve_patient_file":
{ Args: { "p_category": string,"p_declared_size": number,"p_description"?: string,"p_mime_type": string,"p_operation_id": string,"p_original_file_name": string,"p_patient_id": string,"p_visit_id"?: string }; Returns: Json
                           },
"retry_failed_patient_file_deletion":
{ Args: { "p_job_id": string }; Returns: boolean
                           },
"retry_google_calendar_sync":
{ Args: { "p_appointment_id": string }; Returns: undefined
                           },
"retry_patient_file_deletion":
{ Args: { "p_actor_id": string,"p_job_id": string }; Returns: boolean
                           },
"save_patient_file_reconciliation_state":
{ Args: { "p_completed"?: boolean,"p_cursor_id"?: string,"p_cursor_offset"?: number,"p_cursor_reserved_at"?: string,"p_cursor_text"?: string,"p_scan_key": string }; Returns: undefined
                           },
"save_patient_tx":
{ Args: { "p_expected_revision"?: number,"p_input": Json,"p_operation_id": string,"p_patient_id"?: string,"p_treatments"?: Json }; Returns: Json
                           },
"search_active_patients":
{ Args: { "p_code_pattern": string,"p_limit": number,"p_name_pattern": string }; Returns: {
              "age_years": number,"created_at": string,"email": string,"full_name": string,"id": string,"op_number": string,"phone": string,"phone_secondary": string,"sex": string,"updated_at": string
            }[]
                           },
"set_google_calendar_backoff":
{ Args: { "p_until": string }; Returns: undefined
                           },
"set_patient_archived_tx":
{ Args: { "p_archived": boolean,"p_expected_revision": number,"p_patient_id": string }; Returns: Json
                           },
"transfer_super_admin_ownership":
{ Args: { "p_target_user_id": string }; Returns: undefined
                           },
"upsert_google_calendar_connection":
{ Args: { "p_account_email": string,"p_actor_id"?: string,"p_encrypted_refresh_token": string,"p_token_iv": string }; Returns: undefined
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
