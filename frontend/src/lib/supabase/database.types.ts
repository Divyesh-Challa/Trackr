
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
            "ai_usage": {
                  Row: {
                    "cost_usd": number,"created_at": string,"feature": string,"id": string,"input_tokens": number,"model": string,"output_tokens": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_usd"?: number,"created_at"?: string,"feature": string,"id"?: string,"input_tokens"?: number,"model": string,"output_tokens"?: number,"user_id": string
                  }
                  Update: {
                    "cost_usd"?: number,"created_at"?: string,"feature"?: string,"id"?: string,"input_tokens"?: number,"model"?: string,"output_tokens"?: number,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"alert_sends": {
                  Row: {
                    "job_id": string,"sent_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "job_id": string,"sent_at"?: string,"user_id": string
                  }
                  Update: {
                    "job_id"?: string,"sent_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_sends_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "job_feed"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alert_sends_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"api_tokens": {
                  Row: {
                    "created_at": string,"id": string,"last_used_at": string | null,"name": string,"token_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"last_used_at"?: string | null,"name": string,"token_hash": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"last_used_at"?: string | null,"name"?: string,"token_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"application_contacts": {
                  Row: {
                    "application_id": string,"created_at": string,"email": string | null,"id": string,"linkedin_url": string | null,"name": string,"notes": string | null,"phone": string | null,"role_title": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"created_at"?: string,"email"?: string | null,"id"?: string,"linkedin_url"?: string | null,"name": string,"notes"?: string | null,"phone"?: string | null,"role_title"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "application_id"?: string,"created_at"?: string,"email"?: string | null,"id"?: string,"linkedin_url"?: string | null,"name"?: string,"notes"?: string | null,"phone"?: string | null,"role_title"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_contacts_application_id_user_id_fkey"
      columns: ["application_id","user_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"application_notes": {
                  Row: {
                    "application_id": string,"content": string,"created_at": string,"id": string,"title": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"content": string,"created_at"?: string,"id"?: string,"title"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "application_id"?: string,"content"?: string,"created_at"?: string,"id"?: string,"title"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_notes_application_id_user_id_fkey"
      columns: ["application_id","user_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"application_profiles": {
                  Row: {
                    "city": string,"country": string,"created_at": string,"disability": string | null,"earliest_start": string,"gender": string | null,"in_person_ok": boolean | null,"indigenous": string | null,"notes": string,"onboarded_at": string | null,"postal_code": string,"race_ethnicity": string | null,"region": string,"street": string,"tailoring": string,"updated_at": string,"user_id": string,"veteran": string | null,"willing_to_relocate": boolean | null,"work_auth": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string,"country"?: string,"created_at"?: string,"disability"?: string | null,"earliest_start"?: string,"gender"?: string | null,"in_person_ok"?: boolean | null,"indigenous"?: string | null,"notes"?: string,"onboarded_at"?: string | null,"postal_code"?: string,"race_ethnicity"?: string | null,"region"?: string,"street"?: string,"tailoring"?: string,"updated_at"?: string,"user_id"?: string,"veteran"?: string | null,"willing_to_relocate"?: boolean | null,"work_auth"?: NonNullable<Json>
                  }
                  Update: {
                    "city"?: string,"country"?: string,"created_at"?: string,"disability"?: string | null,"earliest_start"?: string,"gender"?: string | null,"in_person_ok"?: boolean | null,"indigenous"?: string | null,"notes"?: string,"onboarded_at"?: string | null,"postal_code"?: string,"race_ethnicity"?: string | null,"region"?: string,"street"?: string,"tailoring"?: string,"updated_at"?: string,"user_id"?: string,"veteran"?: string | null,"willing_to_relocate"?: boolean | null,"work_auth"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"application_state_transitions": {
                  Row: {
                    "application_id": string,"from_status": Database["public"]['Enums']["application_status"] | null,"id": string,"to_status": Database["public"]['Enums']["application_status"],"transitioned_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: string,"to_status": Database["public"]['Enums']["application_status"],"transitioned_at"?: string,"user_id": string
                  }
                  Update: {
                    "application_id"?: string,"from_status"?: Database["public"]['Enums']["application_status"] | null,"id"?: string,"to_status"?: Database["public"]['Enums']["application_status"],"transitioned_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_state_transitions_application_id_user_id_fkey"
      columns: ["application_id","user_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"application_submissions": {
                  Row: {
                    "answers": NonNullable<Json>,"application_id": string,"ats": string | null,"cover_letter": string | null,"id": string,"job_url": string | null,"resume_snapshot": Json | null,"source": string,"submitted_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"application_id": string,"ats"?: string | null,"cover_letter"?: string | null,"id"?: string,"job_url"?: string | null,"resume_snapshot"?: Json | null,"source"?: string,"submitted_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"application_id"?: string,"ats"?: string | null,"cover_letter"?: string | null,"id"?: string,"job_url"?: string | null,"resume_snapshot"?: Json | null,"source"?: string,"submitted_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_submissions_application_id_user_id_fkey"
      columns: ["application_id","user_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"application_tasks": {
                  Row: {
                    "application_id": string,"created_at": string,"due_date": string | null,"id": string,"is_completed": boolean,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "application_id": string,"created_at"?: string,"due_date"?: string | null,"id"?: string,"is_completed"?: boolean,"title": string,"user_id"?: string
                  }
                  Update: {
                    "application_id"?: string,"created_at"?: string,"due_date"?: string | null,"id"?: string,"is_completed"?: boolean,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "application_tasks_application_id_user_id_fkey"
      columns: ["application_id","user_id"]
isOneToOne: false
      referencedRelation: "applications"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"applications": {
                  Row: {
                    "applied_at": string | null,"company_name": string,"created_at": string,"deadline_at": string | null,"description": string | null,"follow_up_at": string | null,"id": string,"job_id": string | null,"job_url": string | null,"kit": Json | null,"location": string | null,"position": number,"role_title": string,"salary_text": string | null,"status": Database["public"]['Enums']["application_status"],"updated_at": string,"user_id": string,"work_model": Database["public"]['Enums']["work_model"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "applied_at"?: string | null,"company_name": string,"created_at"?: string,"deadline_at"?: string | null,"description"?: string | null,"follow_up_at"?: string | null,"id"?: string,"job_id"?: string | null,"job_url"?: string | null,"kit"?: Json | null,"location"?: string | null,"position"?: number,"role_title": string,"salary_text"?: string | null,"status"?: Database["public"]['Enums']["application_status"],"updated_at"?: string,"user_id"?: string,"work_model"?: Database["public"]['Enums']["work_model"] | null
                  }
                  Update: {
                    "applied_at"?: string | null,"company_name"?: string,"created_at"?: string,"deadline_at"?: string | null,"description"?: string | null,"follow_up_at"?: string | null,"id"?: string,"job_id"?: string | null,"job_url"?: string | null,"kit"?: Json | null,"location"?: string | null,"position"?: number,"role_title"?: string,"salary_text"?: string | null,"status"?: Database["public"]['Enums']["application_status"],"updated_at"?: string,"user_id"?: string,"work_model"?: Database["public"]['Enums']["work_model"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "applications_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "job_feed"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "applications_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "created_at": string,"id": number,"name": string,"props": NonNullable<Json>,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"name": string,"props"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"name"?: string,"props"?: NonNullable<Json>,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"feature_flag_overrides": {
                  Row: {
                    "enabled": boolean,"key": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled": boolean,"key": string,"user_id": string
                  }
                  Update: {
                    "enabled"?: boolean,"key"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feature_flag_overrides_key_fkey"
      columns: ["key"]
isOneToOne: false
      referencedRelation: "feature_flags"
      referencedColumns: ["key"]
    }
                  ]
                },"feature_flags": {
                  Row: {
                    "enabled": boolean,"key": string,"note": string | null,"rollout_percent": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"key": string,"note"?: string | null,"rollout_percent"?: number,"updated_at"?: string
                  }
                  Update: {
                    "enabled"?: boolean,"key"?: string,"note"?: string | null,"rollout_percent"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"feedback": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"message": string,"user_id": string,"wants_reply": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"message": string,"user_id"?: string,"wants_reply"?: boolean
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"message"?: string,"user_id"?: string,"wants_reply"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"ingest_runs": {
                  Row: {
                    "deactivated": number,"finished_at": string | null,"id": string,"inserted": number,"started_at": string,"stats": NonNullable<Json>,"status": string,"updated": number
                  }
                  ComputedFields: never
                  Insert: {
                    "deactivated"?: number,"finished_at"?: string | null,"id"?: string,"inserted"?: number,"started_at"?: string,"stats"?: NonNullable<Json>,"status"?: string,"updated"?: number
                  }
                  Update: {
                    "deactivated"?: number,"finished_at"?: string | null,"id"?: string,"inserted"?: number,"started_at"?: string,"stats"?: NonNullable<Json>,"status"?: string,"updated"?: number
                  }
                  Relationships: [
                    
                  ]
                },"ingest_shadow_keys": {
                  Row: {
                    "company_name": string,"first_run_id": string | null,"first_seen_at": string,"hash": string,"hash_changed_at": string | null,"key": string,"last_seen_at": string,"new_when_seen": boolean,"source": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "company_name": string,"first_run_id"?: string | null,"first_seen_at"?: string,"hash": string,"hash_changed_at"?: string | null,"key": string,"last_seen_at"?: string,"new_when_seen": boolean,"source": string,"title": string
                  }
                  Update: {
                    "company_name"?: string,"first_run_id"?: string | null,"first_seen_at"?: string,"hash"?: string,"hash_changed_at"?: string | null,"key"?: string,"last_seen_at"?: string,"new_when_seen"?: boolean,"source"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ingest_shadow_keys_first_run_id_fkey"
      columns: ["first_run_id"]
isOneToOne: false
      referencedRelation: "ingest_shadow_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"ingest_shadow_runs": {
                  Row: {
                    "finished_at": string | null,"id": string,"lane": string,"new_keys": number | null,"period_min": number,"seen": number | null,"shard": number,"shards": number,"started_at": string,"stats": NonNullable<Json>,"status": string,"wall_ms": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "finished_at"?: string | null,"id"?: string,"lane"?: string,"new_keys"?: number | null,"period_min"?: number,"seen"?: number | null,"shard"?: number,"shards"?: number,"started_at"?: string,"stats"?: NonNullable<Json>,"status"?: string,"wall_ms"?: number | null
                  }
                  Update: {
                    "finished_at"?: string | null,"id"?: string,"lane"?: string,"new_keys"?: number | null,"period_min"?: number,"seen"?: number | null,"shard"?: number,"shards"?: number,"started_at"?: string,"stats"?: NonNullable<Json>,"status"?: string,"wall_ms"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"ingest_workday_lease": {
                  Row: {
                    "held_until": string,"id": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "held_until"?: string,"id"?: boolean
                  }
                  Update: {
                    "held_until"?: string,"id"?: boolean
                  }
                  Relationships: [
                    
                  ]
                },"ingest_workday_sweeps": {
                  Row: {
                    "id": number,"period_min": number,"slug": string,"swept_at": string,"tier": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"period_min": number,"slug": string,"swept_at"?: string,"tier": string
                  }
                  Update: {
                    "id"?: never,"period_min"?: number,"slug"?: string,"swept_at"?: string,"tier"?: string
                  }
                  Relationships: [
                    
                  ]
                },"ingest_workday_tenants": {
                  Row: {
                    "last_swept_at": string,"slug": string,"sweeps": number
                  }
                  ComputedFields: never
                  Insert: {
                    "last_swept_at": string,"slug": string,"sweeps"?: number
                  }
                  Update: {
                    "last_swept_at"?: string,"slug"?: string,"sweeps"?: number
                  }
                  Relationships: [
                    
                  ]
                },"job_hides": {
                  Row: {
                    "created_at": string,"job_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"job_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"job_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_hides_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "job_feed"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "job_hides_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_reports": {
                  Row: {
                    "created_at": string,"id": string,"job_id": string,"note": string | null,"reason": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"job_id": string,"note"?: string | null,"reason": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"job_id"?: string,"note"?: string | null,"reason"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_reports_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "job_feed"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "job_reports_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "alerted_at": string | null,"citizenship_required": boolean,"city": string | null,"clearance_required": boolean,"company_domain": string | null,"company_name": string,"company_size": string | null,"created_at": string,"deadline_at": string | null,"description_md": string | null,"disciplines": (string)[],"first_seen_at": string,"id": string,"is_active": boolean,"is_repost": boolean,"job_type": Database["public"]['Enums']["job_type"] | null,"job_url": string,"job_url_canonical": string,"last_seen_at": string,"list_seen_at": string | null,"locations": (string)[],"min_gpa": number | null,"missed_runs": number,"posted_at": string | null,"province": string | null,"salary_currency": string,"salary_max": number | null,"salary_min": number | null,"salary_period": string | null,"salary_source": string | null,"search": unknown,"skills": (string)[],"skills_preferred": (string)[],"source": string,"source_id": string | null,"term": string | null,"terms": (string)[],"title": string,"updated_at": string,"work_model": Database["public"]['Enums']["work_model"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alerted_at"?: string | null,"citizenship_required"?: boolean,"city"?: string | null,"clearance_required"?: boolean,"company_domain"?: string | null,"company_name": string,"company_size"?: string | null,"created_at"?: string,"deadline_at"?: string | null,"description_md"?: string | null,"disciplines"?: (string)[],"first_seen_at"?: string,"id"?: string,"is_active"?: boolean,"is_repost"?: boolean,"job_type"?: Database["public"]['Enums']["job_type"] | null,"job_url": string,"job_url_canonical": string,"last_seen_at"?: string,"list_seen_at"?: string | null,"locations"?: (string)[],"min_gpa"?: number | null,"missed_runs"?: number,"posted_at"?: string | null,"province"?: string | null,"salary_currency"?: string,"salary_max"?: number | null,"salary_min"?: number | null,"salary_period"?: string | null,"salary_source"?: string | null,"search"?: never,"skills"?: (string)[],"skills_preferred"?: (string)[],"source": string,"source_id"?: string | null,"term"?: string | null,"terms"?: (string)[],"title": string,"updated_at"?: string,"work_model"?: Database["public"]['Enums']["work_model"] | null
                  }
                  Update: {
                    "alerted_at"?: string | null,"citizenship_required"?: boolean,"city"?: string | null,"clearance_required"?: boolean,"company_domain"?: string | null,"company_name"?: string,"company_size"?: string | null,"created_at"?: string,"deadline_at"?: string | null,"description_md"?: string | null,"disciplines"?: (string)[],"first_seen_at"?: string,"id"?: string,"is_active"?: boolean,"is_repost"?: boolean,"job_type"?: Database["public"]['Enums']["job_type"] | null,"job_url"?: string,"job_url_canonical"?: string,"last_seen_at"?: string,"list_seen_at"?: string | null,"locations"?: (string)[],"min_gpa"?: number | null,"missed_runs"?: number,"posted_at"?: string | null,"province"?: string | null,"salary_currency"?: string,"salary_max"?: number | null,"salary_min"?: number | null,"salary_period"?: string | null,"salary_source"?: string | null,"search"?: never,"skills"?: (string)[],"skills_preferred"?: (string)[],"source"?: string,"source_id"?: string | null,"term"?: string | null,"terms"?: (string)[],"title"?: string,"updated_at"?: string,"work_model"?: Database["public"]['Enums']["work_model"] | null
                  }
                  Relationships: [
                    
                  ]
                },"monitor_errors": {
                  Row: {
                    "created_at": string,"id": number,"message": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: never,"message": string,"source": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: never,"message"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"monitor_incidents": {
                  Row: {
                    "id": number,"key": string,"last_paged_at": string,"opened_at": string,"resolved_at": string | null,"summary": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: never,"key": string,"last_paged_at"?: string,"opened_at"?: string,"resolved_at"?: string | null,"summary": string
                  }
                  Update: {
                    "id"?: never,"key"?: string,"last_paged_at"?: string,"opened_at"?: string,"resolved_at"?: string | null,"summary"?: string
                  }
                  Relationships: [
                    
                  ]
                },"monitors": {
                  Row: {
                    "enabled": boolean,"key": string,"note": string,"threshold": number
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"key": string,"note": string,"threshold": number
                  }
                  Update: {
                    "enabled"?: boolean,"key"?: string,"note"?: string,"threshold"?: number
                  }
                  Relationships: [
                    
                  ]
                },"monthly_reports": {
                  Row: {
                    "built_at": string,"figures": NonNullable<Json>,"month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "built_at"?: string,"figures": NonNullable<Json>,"month": string
                  }
                  Update: {
                    "built_at"?: string,"figures"?: NonNullable<Json>,"month"?: string
                  }
                  Relationships: [
                    
                  ]
                },"practice_answers": {
                  Row: {
                    "answer": string,"created_at": string,"feedback": Json | null,"id": string,"question_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answer": string,"created_at"?: string,"feedback"?: Json | null,"id"?: string,"question_id": number,"user_id"?: string
                  }
                  Update: {
                    "answer"?: string,"created_at"?: string,"feedback"?: Json | null,"id"?: string,"question_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "practice_answers_question_id_fkey"
      columns: ["question_id"]
isOneToOne: false
      referencedRelation: "practice_questions"
      referencedColumns: ["id"]
    }
                  ]
                },"practice_questions": {
                  Row: {
                    "category": string,"discipline": string | null,"id": number,"prompt": string,"rubric": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"discipline"?: string | null,"id"?: never,"prompt": string,"rubric"?: string | null
                  }
                  Update: {
                    "category"?: string,"discipline"?: string | null,"id"?: never,"prompt"?: string,"rubric"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"digest_opt_in": boolean,"digest_sent_at": string | null,"email": string | null,"feed_defaults": string | null,"full_name": string,"github_url": string | null,"grad_term": string | null,"handle": string | null,"id": string,"leaderboard_opt_in": boolean,"linkedin_url": string | null,"location": string | null,"phone": string | null,"school": string,"target_provinces": (string)[],"target_roles": (string)[],"timezone": string | null,"toured_at": string | null,"updated_at": string,"website_url": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"digest_opt_in"?: boolean,"digest_sent_at"?: string | null,"email"?: string | null,"feed_defaults"?: string | null,"full_name"?: string,"github_url"?: string | null,"grad_term"?: string | null,"handle"?: string | null,"id": string,"leaderboard_opt_in"?: boolean,"linkedin_url"?: string | null,"location"?: string | null,"phone"?: string | null,"school"?: string,"target_provinces"?: (string)[],"target_roles"?: (string)[],"timezone"?: string | null,"toured_at"?: string | null,"updated_at"?: string,"website_url"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"digest_opt_in"?: boolean,"digest_sent_at"?: string | null,"email"?: string | null,"feed_defaults"?: string | null,"full_name"?: string,"github_url"?: string | null,"grad_term"?: string | null,"handle"?: string | null,"id"?: string,"leaderboard_opt_in"?: boolean,"linkedin_url"?: string | null,"location"?: string | null,"phone"?: string | null,"school"?: string,"target_provinces"?: (string)[],"target_roles"?: (string)[],"timezone"?: string | null,"toured_at"?: string | null,"updated_at"?: string,"website_url"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": string,"p256dh": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: string,"p256dh": string,"user_id"?: string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: string,"p256dh"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"rate_limits": {
                  Row: {
                    "bucket": string,"count": number,"user_id": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"count"?: number,"user_id": string,"window_start": string
                  }
                  Update: {
                    "bucket"?: string,"count"?: number,"user_id"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"referral_accounts": {
                  Row: {
                    "bonus_until": string | null,"code": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bonus_until"?: string | null,"code": string,"user_id": string
                  }
                  Update: {
                    "bonus_until"?: string | null,"code"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"referrals": {
                  Row: {
                    "created_at": string,"referee_id": string,"referrer_id": string,"rewarded_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"referee_id": string,"referrer_id": string,"rewarded_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"referee_id"?: string,"referrer_id"?: string,"rewarded_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"resume_bullets": {
                  Row: {
                    "content": string,"created_at": string,"entry_id": string | null,"heading": string,"id": string,"position": number,"section": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": string,"created_at"?: string,"entry_id"?: string | null,"heading"?: string,"id"?: string,"position"?: number,"section"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "content"?: string,"created_at"?: string,"entry_id"?: string | null,"heading"?: string,"id"?: string,"position"?: number,"section"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "resume_bullets_entry_fk"
      columns: ["entry_id","user_id"]
isOneToOne: false
      referencedRelation: "resume_entries"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"resume_entries": {
                  Row: {
                    "created_at": string,"details": string,"end_date": string,"id": string,"location": string,"organization": string,"position": number,"section": string,"start_date": string,"tech": string,"title": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string,"end_date"?: string,"id"?: string,"location"?: string,"organization"?: string,"position"?: number,"section": string,"start_date"?: string,"tech"?: string,"title": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string,"end_date"?: string,"id"?: string,"location"?: string,"organization"?: string,"position"?: number,"section"?: string,"start_date"?: string,"tech"?: string,"title"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"signup_sources": {
                  Row: {
                    "campaign": string | null,"created_at": string,"heard_from": string | null,"landing": string | null,"medium": string | null,"referrer": string | null,"source": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign"?: string | null,"created_at"?: string,"heard_from"?: string | null,"landing"?: string | null,"medium"?: string | null,"referrer"?: string | null,"source"?: string | null,"user_id": string
                  }
                  Update: {
                    "campaign"?: string | null,"created_at"?: string,"heard_from"?: string | null,"landing"?: string | null,"medium"?: string | null,"referrer"?: string | null,"source"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"skill_terms": {
                  Row: {
                    "pattern": string,"skill": string
                  }
                  ComputedFields: never
                  Insert: {
                    "pattern": string,"skill": string
                  }
                  Update: {
                    "pattern"?: string,"skill"?: string
                  }
                  Relationships: [
                    
                  ]
                },"subscriptions": {
                  Row: {
                    "cancel_at_period_end": boolean,"current_period_end": string | null,"price_lookup_key": string | null,"status": string,"stripe_customer_id": string | null,"stripe_subscription_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_at_period_end"?: boolean,"current_period_end"?: string | null,"price_lookup_key"?: string | null,"status"?: string,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "cancel_at_period_end"?: boolean,"current_period_end"?: string | null,"price_lookup_key"?: string | null,"status"?: string,"stripe_customer_id"?: string | null,"stripe_subscription_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"survey_responses": {
                  Row: {
                    "created_at": string,"disappointment": string,"improvement": string | null,"main_benefit": string | null,"user_id": string,"who_benefits": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"disappointment": string,"improvement"?: string | null,"main_benefit"?: string | null,"user_id": string,"who_benefits"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"disappointment"?: string,"improvement"?: string | null,"main_benefit"?: string | null,"user_id"?: string,"who_benefits"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"user_activity": {
                  Row: {
                    "day": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"user_id": string
                  }
                  Update: {
                    "day"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_memory": {
                  Row: {
                    "created_at": string,"fact": string,"id": string,"source": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"fact": string,"id"?: string,"source"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"fact"?: string,"id"?: string,"source"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "ingest_shadow_diff": {
                  Row: {
                    "company_name": string | null,"edge_lead_s": number | null,"edge_seen_at": string | null,"found_by": string | null,"key": string | null,"python_seen_at": string | null,"source": string | null,"title": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"ingest_shadow_health": {
                  Row: {
                    "day": string | null,"failed": number | null,"finished": number | null,"killed": number | null,"lane": string,"max_wall_ms": number | null,"missed_slots": number | null,"p95_wall_ms": number | null,"partial": number | null,"runs": number | null,"slots": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"ingest_workday_tiers": {
                  Row: {
                    "day": string | null,"late": number | null,"max_gap_min": number | null,"median_gap_min": number | null,"p95_gap_min": number | null,"period_min": number | null,"sweeps": number | null,"tier": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"job_feed": {
                  Row: {
                    "alerted_at": string | null,"citizenship_required": boolean,"city": string | null,"clearance_required": boolean,"company_domain": string | null,"company_name": string,"company_size": string | null,"created_at": string,"deadline_at": string | null,"description_md": string | null,"disciplines": (string)[],"first_seen_at": string,"hidden": boolean | null,"id": string,"is_active": boolean,"is_repost": boolean,"job_type": Database["public"]['Enums']["job_type"] | null,"job_url": string,"job_url_canonical": string,"last_seen_at": string,"list_seen_at": string | null,"locations": (string)[],"match_have": (string)[] | null,"match_percent": number | null,"min_gpa": number | null,"missed_runs": number,"posted_at": string | null,"posted_sort": string | null,"province": string | null,"rank_score": number | null,"salary_currency": string,"salary_max": number | null,"salary_min": number | null,"salary_period": string | null,"salary_source": string | null,"search": unknown,"skills": (string)[],"skills_preferred": (string)[],"source": string,"source_id": string | null,"term": string | null,"terms": (string)[],"title": string,"trackers_week": number | null,"updated_at": string,"work_model": Database["public"]['Enums']["work_model"] | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "ai_check":
{ Args: { "p_daily_budget_usd": number,"p_feature": string,"p_monthly_limit": number,"p_require_pro"?: boolean }; Returns: string
                           },
"ai_record":
{ Args: { "p_cost_usd": number,"p_feature": string,"p_input_tokens": number,"p_model": string,"p_output_tokens": number,"p_user": string }; Returns: undefined
                           },
"ai_usage_this_month":
{ Args: Record<PropertyKey, never>; Returns: {
              "feature": string,"used": number
            }[]
                           },
"am_i_pro":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"api_authenticate":
{ Args: { "p_token_hash": string }; Returns: {
              "allowed": boolean,"uid": string
            }[]
                           },
"build_monthly_report":
{ Args: { "p_month": string }; Returns: undefined
                           },
"claim_referral":
{ Args: { "p_code": string }; Returns: boolean
                           },
"company_index":
{ Args: Record<PropertyKey, never>; Returns: {
              "domain": string,"last_seen": string,"name": string,"open_count": number,"slug": string,"total_count": number
            }[]
                           },
"company_profile":
{ Args: { "p_slug": string }; Returns: {
              "domain": string,"first_seen": string,"median_days_open": number,"monthly": Json,"name": string,"names": (string)[],"open_count": number,"size": string,"slug": string,"speed_median_min": number,"speed_samples": number,"total_count": number
            }[]
                           },
"company_slug":
{ Args: { "name": string }; Returns: string
                           },
"consume_rate_limit":
{ Args: { "p_bucket": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"delete_my_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"digest_batch":
{ Args: Record<PropertyKey, never>; Returns: {
              "email": string,"full_name": string,"jobs": Json,"user_id": string
            }[]
                           },
"digest_unsubscribe":
{ Args: { "p_user": string }; Returns: undefined
                           },
"ensure_referral_account":
{ Args: { "p_user": string }; Returns: string
                           },
"extend_bonus":
{ Args: { "p_user": string }; Returns: undefined
                           },
"extract_skills":
{ Args: { "p_text": string }; Returns: (string)[]
                           },
"feed_pulse":
{ Args: Record<PropertyKey, never>; Returns: {
              "last_refresh": string,"new_today": number,"speed_median_min": number,"speed_samples": number,"trackers_week": number
            }[]
                           },
"hiring_now":
{ Args: { "p_limit"?: number }; Returns: {
              "domain": string,"name": string,"new_week": number,"slug": string
            }[]
                           },
"import_resume":
{ Args: { "p_replace": boolean,"p_resume": Json }; Returns: number
                           },
"ingest_active_ats_postings":
{ Args: { "p_after"?: string,"p_limit"?: number }; Returns: {
              "company_name": string,"company_size": string,"job_url": string,"key": string
            }[]
                           },
"ingest_claim_alerts":
{ Args: { "p_max_jobs"?: number }; Returns: {
              "auth": string,"company_name": string,"endpoint": string,"job_id": string,"p256dh": string,"place": string,"title": string
            }[]
                           },
"ingest_deactivate":
{ Args: { "p_canonical": (string)[] }; Returns: number
                           },
"ingest_described_keys":
{ Args: { "p_after"?: string,"p_limit"?: number }; Returns: {
              "key": string
            }[]
                           },
"ingest_drop_push":
{ Args: { "p_endpoint": string }; Returns: undefined
                           },
"ingest_expire":
{ Args: { "p_max_age_days"?: number }; Returns: number
                           },
"ingest_finish_run":
{ Args: { "p_deactivated"?: number,"p_id": string,"p_inserted"?: number,"p_stats"?: Json,"p_status": string,"p_updated"?: number }; Returns: undefined
                           },
"ingest_known_postings":
{ Args: { "p_after"?: string,"p_limit"?: number }; Returns: {
              "city": string,"company_name": string,"is_active": boolean,"job_url": string,"key": string,"province": string,"title": string
            }[]
                           },
"ingest_mark_missing":
{ Args: { "p_run_started": string,"p_skip_companies"?: (string)[],"p_sources": (string)[] }; Returns: number
                           },
"ingest_shadow_finish":
{ Args: { "p_id": string,"p_keys": Json,"p_stats": Json,"p_status": string }; Returns: undefined
                           },
"ingest_shadow_known_keys":
{ Args: { "p_after"?: string,"p_limit"?: number }; Returns: {
              "key": string
            }[]
                           },
"ingest_shadow_start":
{ Args: { "p_lane"?: string,"p_period_min"?: number,"p_shard"?: number,"p_shards"?: number }; Returns: {
              "id": string,"started_at": string
            }[]
                           },
"ingest_start_run":
{ Args: Record<PropertyKey, never>; Returns: {
              "id": string,"started_at": string
            }[]
                           },
"ingest_upsert_jobs":
{ Args: { "p_jobs": Json }; Returns: {
              "inserted": number,"updated": number
            }[]
                           },
"ingest_workday_claim":
{ Args: { "p_budget": number,"p_lease_s": number,"p_tenants": Json }; Returns: {
              "slug": string,"sweeps": number
            }[]
                           },
"ingest_workday_release":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"is_pro":
{ Args: { "p_user"?: string }; Returns: boolean
                           },
"job_trackers_week":
{ Args: { "p_job_id": string }; Returns: number
                           },
"launch_metrics":
{ Args: Record<PropertyKey, never>; Returns: {
              "cohort_week": string,"eligible": number,"retained_w2": number,"signups": number,"source": string
            }[]
                           },
"leaderboard_week":
{ Args: Record<PropertyKey, never>; Returns: {
              "answers": number,"applied": number,"handle": string,"is_me": boolean,"rank": number
            }[]
                           },
"monitor_checks":
{ Args: Record<PropertyKey, never>; Returns: {
              "breached": boolean,"key": string,"monitor": string,"summary": string,"threshold": number,"value": number
            }[]
                           },
"monitor_pager_subscriptions":
{ Args: Record<PropertyKey, never>; Returns: {
              "auth": string,"endpoint": string,"p256dh": string
            }[]
                           },
"monitor_tick":
{ Args: { "p_repage"?: string }; Returns: {
              "key": string,"kind": string,"summary": string
            }[]
                           },
"my_referral":
{ Args: Record<PropertyKey, never>; Returns: {
              "bonus_until": string,"code": string,"invited": number,"rewarded": number
            }[]
                           },
"my_streak":
{ Args: Record<PropertyKey, never>; Returns: {
              "active_today": boolean,"best_days": number,"current_days": number
            }[]
                           },
"record_signup_source":
{ Args: { "p_campaign": string,"p_landing": string,"p_medium": string,"p_referrer": string,"p_source": string }; Returns: undefined
                           },
"reward_referral":
{ Args: { "p_referee": string }; Returns: undefined
                           },
"set_heard_from":
{ Args: { "p_heard_from": string }; Returns: undefined
                           },
"split_posting":
{ Args: { "p_md": string }; Returns: Record<string, unknown>
                           },
"term_start":
{ Args: { "p_term": string }; Returns: string
                           },
"touch_activity":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           }
          }
          Enums: {
            "application_status": "wishlist"|"applied"|"oa"|"interviewing"|"offer"|"rejected"|"withdrawn","job_type": "internship"|"coop"|"new_grad"|"full_time","work_model": "remote"|"hybrid"|"onsite"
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
            "application_status": ["wishlist", "applied", "oa", "interviewing", "offer", "rejected", "withdrawn"],"job_type": ["internship", "coop", "new_grad", "full_time"],"work_model": ["remote", "hybrid", "onsite"]
          }
        }
} as const
