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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      advisor_snapshots: {
        Row: {
          assessment: Json | null
          created_at: string
          done: boolean
          id: string
          period: string
          period_order: number
          program: Json | null
          source_upload_id: string | null
          timeline_title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessment?: Json | null
          created_at?: string
          done?: boolean
          id?: string
          period: string
          period_order: number
          program?: Json | null
          source_upload_id?: string | null
          timeline_title: string
          updated_at?: string
        }
        Update: {
          assessment?: Json | null
          created_at?: string
          done?: boolean
          id?: string
          period?: string
          period_order?: number
          program?: Json | null
          source_upload_id?: string | null
          timeline_title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "advisor_snapshots_source_upload_id_fkey"
            columns: ["source_upload_id"]
            isOneToOne: true
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          changed_at: string
          changed_by: string | null
          changed_fields: string[] | null
          id: string
          import_batch_id: string | null
          new_data: Json | null
          old_data: Json | null
          org_id: string | null
          reason: string | null
          record_id: string | null
          submission_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          changed_at?: string
          changed_by?: string | null
          changed_fields?: string[] | null
          id?: string
          import_batch_id?: string | null
          new_data?: Json | null
          old_data?: Json | null
          org_id?: string | null
          reason?: string | null
          record_id?: string | null
          submission_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          changed_at?: string
          changed_by?: string | null
          changed_fields?: string[] | null
          id?: string
          import_batch_id?: string | null
          new_data?: Json | null
          old_data?: Json | null
          org_id?: string | null
          reason?: string | null
          record_id?: string | null
          submission_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      document_extractions: {
        Row: {
          approval_reason: string | null
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          created_at: string
          entities: Json | null
          entity_code: string | null
          file_name: string
          file_path: string
          fiscal_year_type: string
          id: string
          kind: string
          numbers_found: Json | null
          org_mentions: Json | null
          payload: Json | null
          summary: string | null
          text_preview: string | null
          upload_id: string | null
        }
        ComputedFields: never
        Insert: {
          approval_reason?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          entities?: Json | null
          entity_code?: string | null
          file_name: string
          file_path: string
          fiscal_year_type?: string
          id?: string
          kind?: string
          numbers_found?: Json | null
          org_mentions?: Json | null
          payload?: Json | null
          summary?: string | null
          text_preview?: string | null
          upload_id?: string | null
        }
        Update: {
          approval_reason?: string | null
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          entities?: Json | null
          entity_code?: string | null
          file_name?: string
          file_path?: string
          fiscal_year_type?: string
          id?: string
          kind?: string
          numbers_found?: Json | null
          org_mentions?: Json | null
          payload?: Json | null
          summary?: string | null
          text_preview?: string | null
          upload_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_extractions_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_advisor_state: {
        Row: {
          archived: boolean
          changed_by: string | null
          id: string
          reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived?: boolean
          changed_by?: string | null
          id?: string
          reason?: string | null
          updated_at?: string
        }
        Update: {
          archived?: boolean
          changed_by?: string | null
          id?: string
          reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      fin_cash: {
        Row: {
          account_no: string | null
          bank_name: string
          deposits: number | null
          id: string
          opening: number | null
          report_id: string
          seq: number
          withdrawals: number | null
        }
        ComputedFields: never
        Insert: {
          account_no?: string | null
          bank_name?: string
          deposits?: number | null
          id?: string
          opening?: number | null
          report_id: string
          seq: number
          withdrawals?: number | null
        }
        Update: {
          account_no?: string | null
          bank_name?: string
          deposits?: number | null
          id?: string
          opening?: number | null
          report_id?: string
          seq?: number
          withdrawals?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_cash_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "fin_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_lines: {
        Row: {
          actual: number | null
          funding_type: string | null
          id: string
          label: string
          partner_id: string | null
          planned: number | null
          report_id: string
          section: string
          seq: number
          standard_key: string | null
        }
        ComputedFields: never
        Insert: {
          actual?: number | null
          funding_type?: string | null
          id?: string
          label?: string
          partner_id?: string | null
          planned?: number | null
          report_id: string
          section: string
          seq: number
          standard_key?: string | null
        }
        Update: {
          actual?: number | null
          funding_type?: string | null
          id?: string
          label?: string
          partner_id?: string | null
          planned?: number | null
          report_id?: string
          section?: string
          seq?: number
          standard_key?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_lines_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_lines_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "fin_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_notes: {
        Row: {
          action: string | null
          challenge: string | null
          id: string
          recommendation: string | null
          report_id: string
          seq: number
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          challenge?: string | null
          id?: string
          recommendation?: string | null
          report_id: string
          seq: number
        }
        Update: {
          action?: string | null
          challenge?: string | null
          id?: string
          recommendation?: string | null
          report_id?: string
          seq?: number
        }
        Relationships: [
          {
            foreignKeyName: "fin_notes_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "fin_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_payables: {
        Row: {
          amount: number | null
          creditor: string | null
          description: string | null
          due_date: string | null
          id: string
          report_id: string
          seq: number
          status: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          creditor?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          report_id: string
          seq: number
          status?: string
        }
        Update: {
          amount?: number | null
          creditor?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          report_id?: string
          seq?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_payables_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "fin_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_receivables: {
        Row: {
          amount: number | null
          donor_name: string | null
          due_date: string | null
          id: string
          partner_id: string | null
          project_entity: string | null
          report_id: string
          seq: number
          status: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          donor_name?: string | null
          due_date?: string | null
          id?: string
          partner_id?: string | null
          project_entity?: string | null
          report_id: string
          seq: number
          status?: string
        }
        Update: {
          amount?: number | null
          donor_name?: string | null
          due_date?: string | null
          id?: string
          partner_id?: string | null
          project_entity?: string | null
          report_id?: string
          seq?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_receivables_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_receivables_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "fin_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_report_events: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_status: string
          id: string
          previous_snapshot: Json | null
          reason: string | null
          report_id: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_status: string
          id?: string
          previous_snapshot?: Json | null
          reason?: string | null
          report_id: string
          to_status: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_status?: string
          id?: string
          previous_snapshot?: Json | null
          reason?: string | null
          report_id?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_report_events_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "fin_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      fin_reports: {
        Row: {
          annual_budget: number | null
          approved_at: string | null
          approved_by: string | null
          created_at: string
          fiscal_type: string
          fiscal_year: number
          id: string
          institution_approved_by: string | null
          org_id: string
          prepared_by: string | null
          quarter: string
          reviewed_by: string | null
          snapshot: Json | null
          source_upload_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annual_budget?: number | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          fiscal_type: string
          fiscal_year: number
          id?: string
          institution_approved_by?: string | null
          org_id: string
          prepared_by?: string | null
          quarter: string
          reviewed_by?: string | null
          snapshot?: Json | null
          source_upload_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          annual_budget?: number | null
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          fiscal_type?: string
          fiscal_year?: number
          id?: string
          institution_approved_by?: string | null
          org_id?: string
          prepared_by?: string | null
          quarter?: string
          reviewed_by?: string | null
          snapshot?: Json | null
          source_upload_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fin_reports_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_reports_source_upload_id_fkey"
            columns: ["source_upload_id"]
            isOneToOne: false
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_reports: {
        Row: {
          actions: string | null
          actual_spending: number | null
          approved_budget: number | null
          challenges: string | null
          created_at: string
          created_by: string | null
          expenses: Json | null
          fiscal_type: string | null
          id: string
          notes: string | null
          org_id: string
          plan_year: number
          quarter: string
          revenues: Json | null
          status: string
          surplus_deficit: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actions?: string | null
          actual_spending?: number | null
          approved_budget?: number | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenses?: Json | null
          fiscal_type?: string | null
          id?: string
          notes?: string | null
          org_id: string
          plan_year?: number
          quarter: string
          revenues?: Json | null
          status?: string
          surplus_deficit?: number | null
          updated_at?: string
        }
        Update: {
          actions?: string | null
          actual_spending?: number | null
          approved_budget?: number | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          expenses?: Json | null
          fiscal_type?: string | null
          id?: string
          notes?: string | null
          org_id?: string
          plan_year?: number
          quarter?: string
          revenues?: Json | null
          status?: string
          surplus_deficit?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      gap_scores: {
        Row: {
          created_at: string
          domain_index: number
          domain_name: string
          id: string
          note: string | null
          org_id: string
          period: string
          score: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain_index: number
          domain_name: string
          id?: string
          note?: string | null
          org_id: string
          period?: string
          score: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          domain_index?: number
          domain_name?: string
          id?: string
          note?: string | null
          org_id?: string
          period?: string
          score?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      governance_policies: {
        Row: {
          created_at: string
          id: string
          note: string | null
          org_id: string
          policy_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          org_id: string
          policy_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          org_id?: string
          policy_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      import_batches: {
        Row: {
          accepted_rows: number
          at: string
          file_hash: string | null
          file_name: string | null
          id: string
          imported_by: string | null
          org_id: string | null
          rejected_rows: number
          reversal_data: NonNullable<Json>
          status: string
          upload_id: string | null
          upload_type: string
        }
        ComputedFields: never
        Insert: {
          accepted_rows?: number
          at?: string
          file_hash?: string | null
          file_name?: string | null
          id?: string
          imported_by?: string | null
          org_id?: string | null
          rejected_rows?: number
          reversal_data?: NonNullable<Json>
          status?: string
          upload_id?: string | null
          upload_type: string
        }
        Update: {
          accepted_rows?: number
          at?: string
          file_hash?: string | null
          file_name?: string | null
          id?: string
          imported_by?: string | null
          org_id?: string | null
          rejected_rows?: number
          reversal_data?: NonNullable<Json>
          status?: string
          upload_id?: string | null
          upload_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_batches_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "import_batches_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      initiatives: {
        Row: {
          code: string | null
          cost: string | null
          created_at: string
          created_by: string | null
          domain: string | null
          gap: string | null
          id: string
          notes: string | null
          objective: string | null
          org_ids: string[]
          orgs: string[]
          priority: string
          source: string
          status: string
          timeline: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          cost?: string | null
          created_at?: string
          created_by?: string | null
          domain?: string | null
          gap?: string | null
          id?: string
          notes?: string | null
          objective?: string | null
          org_ids?: string[]
          orgs?: string[]
          priority?: string
          source?: string
          status?: string
          timeline?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          code?: string | null
          cost?: string | null
          created_at?: string
          created_by?: string | null
          domain?: string | null
          gap?: string | null
          id?: string
          notes?: string | null
          objective?: string | null
          org_ids?: string[]
          orgs?: string[]
          priority?: string
          source?: string
          status?: string
          timeline?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      institutions: {
        Row: {
          address: string | null
          branch_staff_total: number | null
          branches: string | null
          branches_summary: string | null
          budget: number | null
          deputy_email: string | null
          deputy_name_ar: string | null
          deputy_name_en: string | null
          deputy_phone: string | null
          distinction_area: string | null
          excellence: string | null
          exec_email: string | null
          exec_name_ar: string | null
          exec_name_en: string | null
          exec_phone: string | null
          fields_of_work: string[]
          fields_of_work_other: string | null
          founded: string | null
          founded_on: string | null
          headquarters_address: string | null
          hq_staff_female: number | null
          hq_staff_male: number | null
          id: string
          license_expiry: string | null
          license_number: string | null
          logo_url: string | null
          name_ar: string
          name_en: string | null
          official_name_ar: string | null
          official_name_en: string | null
          operating_budget_3yr: number | null
          org_structure_attachment: string | null
          org_structure_status: string
          sector: string | null
          staff_female: number | null
          staff_male: number | null
          staff_total: number | null
          staff_updated_at: string | null
          updated_at: string | null
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          branch_staff_total?: number | null
          branches?: string | null
          branches_summary?: string | null
          budget?: number | null
          deputy_email?: string | null
          deputy_name_ar?: string | null
          deputy_name_en?: string | null
          deputy_phone?: string | null
          distinction_area?: string | null
          excellence?: string | null
          exec_email?: string | null
          exec_name_ar?: string | null
          exec_name_en?: string | null
          exec_phone?: string | null
          fields_of_work?: string[]
          fields_of_work_other?: string | null
          founded?: string | null
          founded_on?: string | null
          headquarters_address?: string | null
          hq_staff_female?: number | null
          hq_staff_male?: number | null
          id: string
          license_expiry?: string | null
          license_number?: string | null
          logo_url?: string | null
          name_ar: string
          name_en?: string | null
          official_name_ar?: string | null
          official_name_en?: string | null
          operating_budget_3yr?: number | null
          org_structure_attachment?: string | null
          org_structure_status?: string
          sector?: string | null
          staff_female?: number | null
          staff_male?: number | null
          staff_total?: number | null
          staff_updated_at?: string | null
          updated_at?: string | null
          website?: string | null
        }
        Update: {
          address?: string | null
          branch_staff_total?: number | null
          branches?: string | null
          branches_summary?: string | null
          budget?: number | null
          deputy_email?: string | null
          deputy_name_ar?: string | null
          deputy_name_en?: string | null
          deputy_phone?: string | null
          distinction_area?: string | null
          excellence?: string | null
          exec_email?: string | null
          exec_name_ar?: string | null
          exec_name_en?: string | null
          exec_phone?: string | null
          fields_of_work?: string[]
          fields_of_work_other?: string | null
          founded?: string | null
          founded_on?: string | null
          headquarters_address?: string | null
          hq_staff_female?: number | null
          hq_staff_male?: number | null
          id?: string
          license_expiry?: string | null
          license_number?: string | null
          logo_url?: string | null
          name_ar?: string
          name_en?: string | null
          official_name_ar?: string | null
          official_name_en?: string | null
          operating_budget_3yr?: number | null
          org_structure_attachment?: string | null
          org_structure_status?: string
          sector?: string | null
          staff_female?: number | null
          staff_male?: number | null
          staff_total?: number | null
          staff_updated_at?: string | null
          updated_at?: string | null
          website?: string | null
        }
        Relationships: []
      }
      kpi_goals: {
        Row: {
          created_at: string
          id: string
          name: string
          org_id: string
          perspective_id: string
          plan_year: number
          weight: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          org_id: string
          perspective_id: string
          plan_year: number
          weight?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          org_id?: string
          perspective_id?: string
          plan_year?: number
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "kpi_goals_perspective_id_fkey"
            columns: ["perspective_id"]
            isOneToOne: false
            referencedRelation: "kpi_perspectives"
            referencedColumns: ["id"]
          },
        ]
      }
      kpi_perspectives: {
        Row: {
          created_at: string
          id: string
          name: string
          name_en: string | null
          org_id: string
          plan_year: number
          weight: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          name_en?: string | null
          org_id: string
          plan_year: number
          weight?: number
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          name_en?: string | null
          org_id?: string
          plan_year?: number
          weight?: number
        }
        Relationships: []
      }
      kpis: {
        Row: {
          achievement_pct: number | null
          annual_target: number | null
          baseline: number | null
          calculation: string | null
          card_completed: boolean
          created_at: string
          data_sources: string | null
          department: string | null
          description: string | null
          enablers: string | null
          entity_code: string
          entity_name: string | null
          final_output: string | null
          fiscal_type: string | null
          fiscal_year_type: string
          frequency: string | null
          goal_id: string | null
          id: string
          indicator_role: string | null
          indicator_type: string | null
          input_lang: string | null
          is_baseline: boolean | null
          kpi_code: string
          kpi_name: string | null
          kpi_type: string | null
          measurement_nature: string | null
          objective: string | null
          overall_pct: number | null
          period: string
          plan_year: number | null
          polarity: string | null
          q1_actual: number | null
          q1_planned: number | null
          q2_actual: number | null
          q2_planned: number | null
          q3_actual: number | null
          q3_planned: number | null
          q4_actual: number | null
          q4_planned: number | null
          raw: Json | null
          related_goal: string | null
          related_kpis: string | null
          sector: string | null
          threshold_green: string | null
          threshold_red: string | null
          threshold_yellow: string | null
          total_actual: number | null
          total_planned: number | null
          unit: string | null
          updated_at: string
          upload_id: string | null
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          achievement_pct?: number | null
          annual_target?: number | null
          baseline?: number | null
          calculation?: string | null
          card_completed?: boolean
          created_at?: string
          data_sources?: string | null
          department?: string | null
          description?: string | null
          enablers?: string | null
          entity_code: string
          entity_name?: string | null
          final_output?: string | null
          fiscal_type?: string | null
          fiscal_year_type?: string
          frequency?: string | null
          goal_id?: string | null
          id?: string
          indicator_role?: string | null
          indicator_type?: string | null
          input_lang?: string | null
          is_baseline?: boolean | null
          kpi_code: string
          kpi_name?: string | null
          kpi_type?: string | null
          measurement_nature?: string | null
          objective?: string | null
          overall_pct?: number | null
          period?: string
          plan_year?: number | null
          polarity?: string | null
          q1_actual?: number | null
          q1_planned?: number | null
          q2_actual?: number | null
          q2_planned?: number | null
          q3_actual?: number | null
          q3_planned?: number | null
          q4_actual?: number | null
          q4_planned?: number | null
          raw?: Json | null
          related_goal?: string | null
          related_kpis?: string | null
          sector?: string | null
          threshold_green?: string | null
          threshold_red?: string | null
          threshold_yellow?: string | null
          total_actual?: number | null
          total_planned?: number | null
          unit?: string | null
          updated_at?: string
          upload_id?: string | null
          weight?: number | null
        }
        Update: {
          achievement_pct?: number | null
          annual_target?: number | null
          baseline?: number | null
          calculation?: string | null
          card_completed?: boolean
          created_at?: string
          data_sources?: string | null
          department?: string | null
          description?: string | null
          enablers?: string | null
          entity_code?: string
          entity_name?: string | null
          final_output?: string | null
          fiscal_type?: string | null
          fiscal_year_type?: string
          frequency?: string | null
          goal_id?: string | null
          id?: string
          indicator_role?: string | null
          indicator_type?: string | null
          input_lang?: string | null
          is_baseline?: boolean | null
          kpi_code?: string
          kpi_name?: string | null
          kpi_type?: string | null
          measurement_nature?: string | null
          objective?: string | null
          overall_pct?: number | null
          period?: string
          plan_year?: number | null
          polarity?: string | null
          q1_actual?: number | null
          q1_planned?: number | null
          q2_actual?: number | null
          q2_planned?: number | null
          q3_actual?: number | null
          q3_planned?: number | null
          q4_actual?: number | null
          q4_planned?: number | null
          raw?: Json | null
          related_goal?: string | null
          related_kpis?: string | null
          sector?: string | null
          threshold_green?: string | null
          threshold_red?: string | null
          threshold_yellow?: string | null
          total_actual?: number | null
          total_planned?: number | null
          unit?: string | null
          updated_at?: string
          upload_id?: string | null
          weight?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "kpis_goal_id_fkey"
            columns: ["goal_id"]
            isOneToOne: false
            referencedRelation: "kpi_goals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kpis_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_decisions: {
        Row: {
          assigned_to: string | null
          converted: boolean
          created_at: string
          decision: string
          due_date: string | null
          id: string
          meeting_id: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          converted?: boolean
          created_at?: string
          decision: string
          due_date?: string | null
          id?: string
          meeting_id: string
          task_id?: string | null
        }
        Update: {
          assigned_to?: string | null
          converted?: boolean
          created_at?: string
          decision?: string
          due_date?: string | null
          id?: string
          meeting_id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meeting_decisions_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_decisions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "office_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          attendees: NonNullable<Json>
          created_at: string
          created_by: string | null
          date: string
          duration: string | null
          id: string
          location: string | null
          meeting_type: string
          minutes: string | null
          objective: string | null
          org_id: string | null
          outputs: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attendees?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          date: string
          duration?: string | null
          id?: string
          location?: string | null
          meeting_type?: string
          minutes?: string | null
          objective?: string | null
          org_id?: string | null
          outputs?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          attendees?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          date?: string
          duration?: string | null
          id?: string
          location?: string | null
          meeting_type?: string
          minutes?: string | null
          objective?: string | null
          org_id?: string | null
          outputs?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          dedupe_key: string | null
          id: string
          link: string | null
          org_id: string | null
          params: NonNullable<Json>
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          link?: string | null
          org_id?: string | null
          params?: NonNullable<Json>
          read_at?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          dedupe_key?: string | null
          id?: string
          link?: string | null
          org_id?: string | null
          params?: NonNullable<Json>
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      office_plans: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          objective: string | null
          quarter: string | null
          status: string
          title: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          objective?: string | null
          quarter?: string | null
          status?: string
          title: string
          updated_at?: string
          year?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          objective?: string | null
          quarter?: string | null
          status?: string
          title?: string
          updated_at?: string
          year?: number
        }
        Relationships: []
      }
      office_tasks: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          org_id: string | null
          priority: string
          section_ref: string | null
          source_ref: string | null
          source_type: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          org_id?: string | null
          priority?: string
          section_ref?: string | null
          source_ref?: string | null
          source_type?: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          org_id?: string | null
          priority?: string
          section_ref?: string | null
          source_ref?: string | null
          source_type?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      org_accreditations: {
        Row: {
          attachment_path: string | null
          created_at: string
          deactivation_reason: string | null
          expires_on: string | null
          id: string
          is_active: boolean
          issued_on: string | null
          issuing_authority: string | null
          name: string
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachment_path?: string | null
          created_at?: string
          deactivation_reason?: string | null
          expires_on?: string | null
          id?: string
          is_active?: boolean
          issued_on?: string | null
          issuing_authority?: string | null
          name: string
          org_id: string
          updated_at?: string
        }
        Update: {
          attachment_path?: string | null
          created_at?: string
          deactivation_reason?: string | null
          expires_on?: string | null
          id?: string
          is_active?: boolean
          issued_on?: string | null
          issuing_authority?: string | null
          name?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_accreditations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_active_years: {
        Row: {
          active_year: number
          fiscal_type: string
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_year: number
          fiscal_type?: string
          org_id: string
          updated_at?: string
        }
        Update: {
          active_year?: number
          fiscal_type?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      org_branches: {
        Row: {
          created_at: string
          deactivation_reason: string | null
          id: string
          is_active: boolean
          kind: string
          location: string | null
          name: string
          notes: string | null
          org_id: string
          staff_count: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deactivation_reason?: string | null
          id?: string
          is_active?: boolean
          kind: string
          location?: string | null
          name: string
          notes?: string | null
          org_id: string
          staff_count?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          deactivation_reason?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          location?: string | null
          name?: string
          notes?: string | null
          org_id?: string
          staff_count?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_branches_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_licenses: {
        Row: {
          attachment_path: string | null
          created_at: string
          deactivation_reason: string | null
          expires_on: string | null
          id: string
          is_active: boolean
          issued_on: string | null
          issuing_authority: string | null
          license_number: string | null
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attachment_path?: string | null
          created_at?: string
          deactivation_reason?: string | null
          expires_on?: string | null
          id?: string
          is_active?: boolean
          issued_on?: string | null
          issuing_authority?: string | null
          license_number?: string | null
          org_id: string
          updated_at?: string
        }
        Update: {
          attachment_path?: string | null
          created_at?: string
          deactivation_reason?: string | null
          expires_on?: string | null
          id?: string
          is_active?: boolean
          issued_on?: string | null
          issuing_authority?: string | null
          license_number?: string | null
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_licenses_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_memberships: {
        Row: {
          created_at: string
          deactivation_reason: string | null
          id: string
          is_active: boolean
          joined_year: number | null
          kind: string
          name: string
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deactivation_reason?: string | null
          id?: string
          is_active?: boolean
          joined_year?: number | null
          kind: string
          name: string
          org_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deactivation_reason?: string | null
          id?: string
          is_active?: boolean
          joined_year?: number | null
          kind?: string
          name?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_memberships_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_profile_attachments: {
        Row: {
          approved: boolean
          created_at: string
          file_name: string
          file_path: string
          id: string
          org_id: string
          submission_id: string | null
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          approved?: boolean
          created_at?: string
          file_name: string
          file_path: string
          id?: string
          org_id: string
          submission_id?: string | null
          uploaded_by?: string
        }
        Update: {
          approved?: boolean
          created_at?: string
          file_name?: string
          file_path?: string
          id?: string
          org_id?: string
          submission_id?: string | null
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_profile_attachments_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_profile_attachments_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      org_social_links: {
        Row: {
          created_at: string
          deactivation_reason: string | null
          id: string
          is_active: boolean
          org_id: string
          platform: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deactivation_reason?: string | null
          id?: string
          is_active?: boolean
          org_id: string
          platform: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          deactivation_reason?: string | null
          id?: string
          is_active?: boolean
          org_id?: string
          platform?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_social_links_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          abbr: string
          aliases: string[]
          color: string
          created_at: string
          fiscal_type: string
          id: string
          is_test: boolean
          name_ar: string
          name_en: string
          sort_order: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          abbr?: string
          aliases?: string[]
          color?: string
          created_at?: string
          fiscal_type?: string
          id: string
          is_test?: boolean
          name_ar: string
          name_en?: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Update: {
          abbr?: string
          aliases?: string[]
          color?: string
          created_at?: string
          fiscal_type?: string
          id?: string
          is_test?: boolean
          name_ar?: string
          name_en?: string
          sort_order?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      partners: {
        Row: {
          aliases: string[]
          background: string | null
          city: string | null
          country: string | null
          created_at: string
          id: string
          name_ar: string | null
          name_en: string | null
          network_org_id: string | null
          review_flags: NonNullable<Json>
          sector: string | null
          type: string
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          background?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          name_ar?: string | null
          name_en?: string | null
          network_org_id?: string | null
          review_flags?: NonNullable<Json>
          sector?: string | null
          type?: string
          updated_at?: string
          website?: string | null
        }
        Update: {
          aliases?: string[]
          background?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          name_ar?: string | null
          name_en?: string | null
          network_org_id?: string | null
          review_flags?: NonNullable<Json>
          sector?: string | null
          type?: string
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partners_network_org_id_fkey"
            columns: ["network_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      partnership_assessments: {
        Row: {
          assessor: string | null
          challenges: string | null
          created_at: string
          final_recommendation: string | null
          id: string
          lessons: string | null
          partnership_id: string
          period_from: string | null
          period_text: string | null
          period_to: string | null
          project: string | null
          reason: string | null
          recommendations: string | null
          results: string | null
          review_flags: NonNullable<Json>
          s01: number | null
          s02: number | null
          s03: number | null
          s04: number | null
          s05: number | null
          s06: number | null
          s07: number | null
          s08: number | null
          s09: number | null
          s10: number | null
          s11: number | null
          s12: number | null
          s13: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assessor?: string | null
          challenges?: string | null
          created_at?: string
          final_recommendation?: string | null
          id?: string
          lessons?: string | null
          partnership_id: string
          period_from?: string | null
          period_text?: string | null
          period_to?: string | null
          project?: string | null
          reason?: string | null
          recommendations?: string | null
          results?: string | null
          review_flags?: NonNullable<Json>
          s01?: number | null
          s02?: number | null
          s03?: number | null
          s04?: number | null
          s05?: number | null
          s06?: number | null
          s07?: number | null
          s08?: number | null
          s09?: number | null
          s10?: number | null
          s11?: number | null
          s12?: number | null
          s13?: number | null
          updated_at?: string
        }
        Update: {
          assessor?: string | null
          challenges?: string | null
          created_at?: string
          final_recommendation?: string | null
          id?: string
          lessons?: string | null
          partnership_id?: string
          period_from?: string | null
          period_text?: string | null
          period_to?: string | null
          project?: string | null
          reason?: string | null
          recommendations?: string | null
          results?: string | null
          review_flags?: NonNullable<Json>
          s01?: number | null
          s02?: number | null
          s03?: number | null
          s04?: number | null
          s05?: number | null
          s06?: number | null
          s07?: number | null
          s08?: number | null
          s09?: number | null
          s10?: number | null
          s11?: number | null
          s12?: number | null
          s13?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partnership_assessments_partnership_id_fkey"
            columns: ["partnership_id"]
            isOneToOne: false
            referencedRelation: "partnerships"
            referencedColumns: ["id"]
          },
        ]
      }
      partnership_counters: {
        Row: {
          last_value: number
          org_id: string
        }
        ComputedFields: never
        Insert: {
          last_value?: number
          org_id: string
        }
        Update: {
          last_value?: number
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partnership_counters_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      partnership_followups: {
        Row: {
          actions: string | null
          activity: string | null
          challenges: string | null
          created_at: string
          focal_person: string | null
          followup_date: string | null
          id: string
          next_followup_date: string | null
          partnership_id: string
          progress: number | null
          project: string | null
          recommendations: string | null
          review_flags: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actions?: string | null
          activity?: string | null
          challenges?: string | null
          created_at?: string
          focal_person?: string | null
          followup_date?: string | null
          id?: string
          next_followup_date?: string | null
          partnership_id: string
          progress?: number | null
          project?: string | null
          recommendations?: string | null
          review_flags?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          actions?: string | null
          activity?: string | null
          challenges?: string | null
          created_at?: string
          focal_person?: string | null
          followup_date?: string | null
          id?: string
          next_followup_date?: string | null
          partnership_id?: string
          progress?: number | null
          project?: string | null
          recommendations?: string | null
          review_flags?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partnership_followups_partnership_id_fkey"
            columns: ["partnership_id"]
            isOneToOne: false
            referencedRelation: "partnerships"
            referencedColumns: ["id"]
          },
        ]
      }
      partnership_results: {
        Row: {
          challenges: string | null
          created_at: string
          description: string | null
          end_date: string | null
          focal_person: string | null
          id: string
          impact: string | null
          lessons: string | null
          partnership_id: string
          project: string | null
          recommendations: string | null
          result: string | null
          review_flags: NonNullable<Json>
          start_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          challenges?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          focal_person?: string | null
          id?: string
          impact?: string | null
          lessons?: string | null
          partnership_id: string
          project?: string | null
          recommendations?: string | null
          result?: string | null
          review_flags?: NonNullable<Json>
          start_date?: string | null
          updated_at?: string
        }
        Update: {
          challenges?: string | null
          created_at?: string
          description?: string | null
          end_date?: string | null
          focal_person?: string | null
          id?: string
          impact?: string | null
          lessons?: string | null
          partnership_id?: string
          project?: string | null
          recommendations?: string | null
          result?: string | null
          review_flags?: NonNullable<Json>
          start_date?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partnership_results_partnership_id_fkey"
            columns: ["partnership_id"]
            isOneToOne: false
            referencedRelation: "partnerships"
            referencedColumns: ["id"]
          },
        ]
      }
      partnerships: {
        Row: {
          areas_of_cooperation: string | null
          code: string | null
          contact: string | null
          contact_email: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_position: string | null
          created_at: string
          description: string | null
          donor_funder: string | null
          end_date: string | null
          expires_on: string | null
          focal_person: string | null
          geographic_coverage: string | null
          geography: string | null
          has_mou: boolean | null
          id: string
          legacy_code: string | null
          linked_orgs: string[]
          mou_no: string | null
          name: string
          name_en: string | null
          notes: string | null
          org_id: string | null
          outcomes: string[] | null
          partner_id: string | null
          programs_of_interest: string | null
          remarks: string | null
          review_flags: NonNullable<Json>
          role: string
          signed_on: string | null
          signed_on_precision: string
          source_upload_id: string | null
          start_date: string | null
          status: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          areas_of_cooperation?: string | null
          code?: string | null
          contact?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_position?: string | null
          created_at?: string
          description?: string | null
          donor_funder?: string | null
          end_date?: string | null
          expires_on?: string | null
          focal_person?: string | null
          geographic_coverage?: string | null
          geography?: string | null
          has_mou?: boolean | null
          id?: string
          legacy_code?: string | null
          linked_orgs?: string[]
          mou_no?: string | null
          name: string
          name_en?: string | null
          notes?: string | null
          org_id?: string | null
          outcomes?: string[] | null
          partner_id?: string | null
          programs_of_interest?: string | null
          remarks?: string | null
          review_flags?: NonNullable<Json>
          role?: string
          signed_on?: string | null
          signed_on_precision?: string
          source_upload_id?: string | null
          start_date?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Update: {
          areas_of_cooperation?: string | null
          code?: string | null
          contact?: string | null
          contact_email?: string | null
          contact_name?: string | null
          contact_phone?: string | null
          contact_position?: string | null
          created_at?: string
          description?: string | null
          donor_funder?: string | null
          end_date?: string | null
          expires_on?: string | null
          focal_person?: string | null
          geographic_coverage?: string | null
          geography?: string | null
          has_mou?: boolean | null
          id?: string
          legacy_code?: string | null
          linked_orgs?: string[]
          mou_no?: string | null
          name?: string
          name_en?: string | null
          notes?: string | null
          org_id?: string | null
          outcomes?: string[] | null
          partner_id?: string | null
          programs_of_interest?: string | null
          remarks?: string | null
          review_flags?: NonNullable<Json>
          role?: string
          signed_on?: string | null
          signed_on_precision?: string
          source_upload_id?: string | null
          start_date?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partnerships_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partnerships_partner_id_fkey"
            columns: ["partner_id"]
            isOneToOne: false
            referencedRelation: "partners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partnerships_source_upload_id_fkey"
            columns: ["source_upload_id"]
            isOneToOne: false
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      perf_activities: {
        Row: {
          achieved: number | null
          activity_type: string
          beneficiaries: number | null
          id: string
          implementer: string | null
          kpi_code: string | null
          kpi_id: string | null
          notes: string | null
          plan_id: string
          planned: number | null
          quarter: string
          target_group: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          achieved?: number | null
          activity_type: string
          beneficiaries?: number | null
          id?: string
          implementer?: string | null
          kpi_code?: string | null
          kpi_id?: string | null
          notes?: string | null
          plan_id: string
          planned?: number | null
          quarter: string
          target_group?: string | null
          title: string
        }
        Update: {
          achieved?: number | null
          activity_type?: string
          beneficiaries?: number | null
          id?: string
          implementer?: string | null
          kpi_code?: string | null
          kpi_id?: string | null
          notes?: string | null
          plan_id?: string
          planned?: number | null
          quarter?: string
          target_group?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "perf_activities_kpi_id_fkey"
            columns: ["kpi_id"]
            isOneToOne: false
            referencedRelation: "perf_kpis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perf_activities_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "perf_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      perf_corrections: {
        Row: {
          changed_at: string
          changed_by: string | null
          field: string
          id: string
          new_value: Json | null
          old_value: Json | null
          period: string
          plan_id: string
          reason: string
          record_id: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          field: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          period: string
          plan_id: string
          reason: string
          record_id?: string | null
          table_name: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          field?: string
          id?: string
          new_value?: Json | null
          old_value?: Json | null
          period?: string
          plan_id?: string
          reason?: string
          record_id?: string | null
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "perf_corrections_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "perf_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      perf_kpis: {
        Row: {
          annual_target: number | null
          baseline: number | null
          calc_formula_approved_at: string | null
          calc_formula_approved_by: string | null
          calc_formula_status: string
          calc_method: string
          calculation_formula: string | null
          code: string
          data_sources: string | null
          department: string | null
          description: string | null
          enablers: string | null
          id: string
          measurement: string
          name: string
          notes: string | null
          objective: string
          perspective: string
          plan_id: string
          polarity: string
          q1_actual: number | null
          q1_plan: number | null
          q2_actual: number | null
          q2_plan: number | null
          q3_actual: number | null
          q3_plan: number | null
          q4_actual: number | null
          q4_plan: number | null
          related_kpis: string | null
          role: string
          seq: number
          unit: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          annual_target?: number | null
          baseline?: number | null
          calc_formula_approved_at?: string | null
          calc_formula_approved_by?: string | null
          calc_formula_status?: string
          calc_method: string
          calculation_formula?: string | null
          code: string
          data_sources?: string | null
          department?: string | null
          description?: string | null
          enablers?: string | null
          id?: string
          measurement: string
          name: string
          notes?: string | null
          objective?: string
          perspective: string
          plan_id: string
          polarity: string
          q1_actual?: number | null
          q1_plan?: number | null
          q2_actual?: number | null
          q2_plan?: number | null
          q3_actual?: number | null
          q3_plan?: number | null
          q4_actual?: number | null
          q4_plan?: number | null
          related_kpis?: string | null
          role: string
          seq: number
          unit: string
          weight: number
        }
        Update: {
          annual_target?: number | null
          baseline?: number | null
          calc_formula_approved_at?: string | null
          calc_formula_approved_by?: string | null
          calc_formula_status?: string
          calc_method?: string
          calculation_formula?: string | null
          code?: string
          data_sources?: string | null
          department?: string | null
          description?: string | null
          enablers?: string | null
          id?: string
          measurement?: string
          name?: string
          notes?: string | null
          objective?: string
          perspective?: string
          plan_id?: string
          polarity?: string
          q1_actual?: number | null
          q1_plan?: number | null
          q2_actual?: number | null
          q2_plan?: number | null
          q3_actual?: number | null
          q3_plan?: number | null
          q4_actual?: number | null
          q4_plan?: number | null
          related_kpis?: string | null
          role?: string
          seq?: number
          unit?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "perf_kpis_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "perf_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      perf_plan_events: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_status: string
          id: string
          plan_id: string
          reason: string | null
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_status: string
          id?: string
          plan_id: string
          reason?: string | null
          to_status: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_status?: string
          id?: string
          plan_id?: string
          reason?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "perf_plan_events_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "perf_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      perf_plans: {
        Row: {
          approved_by: string | null
          created_at: string
          fiscal_type: string
          id: string
          matrix_approved_at: string | null
          matrix_approved_by: string | null
          objectives_approved_at: string | null
          objectives_approved_by: string | null
          org_id: string
          plan_year: number
          prepared_by: string | null
          source_upload_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          fiscal_type: string
          id?: string
          matrix_approved_at?: string | null
          matrix_approved_by?: string | null
          objectives_approved_at?: string | null
          objectives_approved_by?: string | null
          org_id: string
          plan_year: number
          prepared_by?: string | null
          source_upload_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          fiscal_type?: string
          id?: string
          matrix_approved_at?: string | null
          matrix_approved_by?: string | null
          objectives_approved_at?: string | null
          objectives_approved_by?: string | null
          org_id?: string
          plan_year?: number
          prepared_by?: string | null
          source_upload_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "perf_plans_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "perf_plans_source_upload_id_fkey"
            columns: ["source_upload_id"]
            isOneToOne: false
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      perf_report_events: {
        Row: {
          changed_at: string
          changed_by: string | null
          from_status: string
          id: string
          previous_snapshot: Json | null
          reason: string | null
          report_id: string
          to_status: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          from_status: string
          id?: string
          previous_snapshot?: Json | null
          reason?: string | null
          report_id: string
          to_status: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          from_status?: string
          id?: string
          previous_snapshot?: Json | null
          reason?: string | null
          report_id?: string
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "perf_report_events_report_id_fkey"
            columns: ["report_id"]
            isOneToOne: false
            referencedRelation: "perf_reports"
            referencedColumns: ["id"]
          },
        ]
      }
      perf_reports: {
        Row: {
          achievements: NonNullable<Json>
          annual_stats: NonNullable<Json>
          approved_at: string | null
          approved_by: string | null
          challenges: NonNullable<Json>
          executive_summary: string | null
          id: string
          office_comment: string | null
          period: string
          plan_id: string
          planned_beneficiaries: number | null
          proposals: NonNullable<Json>
          snapshot: Json | null
          status: string
          submitted_at: string | null
        }
        ComputedFields: never
        Insert: {
          achievements?: NonNullable<Json>
          annual_stats?: NonNullable<Json>
          approved_at?: string | null
          approved_by?: string | null
          challenges?: NonNullable<Json>
          executive_summary?: string | null
          id?: string
          office_comment?: string | null
          period: string
          plan_id: string
          planned_beneficiaries?: number | null
          proposals?: NonNullable<Json>
          snapshot?: Json | null
          status?: string
          submitted_at?: string | null
        }
        Update: {
          achievements?: NonNullable<Json>
          annual_stats?: NonNullable<Json>
          approved_at?: string | null
          approved_by?: string | null
          challenges?: NonNullable<Json>
          executive_summary?: string | null
          id?: string
          office_comment?: string | null
          period?: string
          plan_id?: string
          planned_beneficiaries?: number | null
          proposals?: NonNullable<Json>
          snapshot?: Json | null
          status?: string
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "perf_reports_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "perf_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_activities: {
        Row: {
          assigned_to: string | null
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          plan_id: string
          status: string
          task_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          plan_id: string
          status?: string
          task_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          plan_id?: string
          status?: string
          task_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_activities_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "office_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_activities_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "office_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      quarterly_reports: {
        Row: {
          achieved: string | null
          beneficiaries: string | null
          created_at: string
          fiscal_year_type: string
          id: string
          is_baseline: boolean | null
          kpi_code: string | null
          org_id: string
          pct: number | null
          plan_year: number | null
          quarter: string
          raw: Json | null
          report_type: string | null
          status: string | null
          target: string | null
          title: string
          updated_at: string
          upload_id: string | null
          year: number
        }
        ComputedFields: never
        Insert: {
          achieved?: string | null
          beneficiaries?: string | null
          created_at?: string
          fiscal_year_type?: string
          id?: string
          is_baseline?: boolean | null
          kpi_code?: string | null
          org_id: string
          pct?: number | null
          plan_year?: number | null
          quarter?: string
          raw?: Json | null
          report_type?: string | null
          status?: string | null
          target?: string | null
          title: string
          updated_at?: string
          upload_id?: string | null
          year?: number
        }
        Update: {
          achieved?: string | null
          beneficiaries?: string | null
          created_at?: string
          fiscal_year_type?: string
          id?: string
          is_baseline?: boolean | null
          kpi_code?: string | null
          org_id?: string
          pct?: number | null
          plan_year?: number | null
          quarter?: string
          raw?: Json | null
          report_type?: string | null
          status?: string | null
          target?: string | null
          title?: string
          updated_at?: string
          upload_id?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "quarterly_reports_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      section_order: {
        Row: {
          id: string
          sections: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          sections?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          id?: string
          sections?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      submission_items: {
        Row: {
          action: string
          base_updated_at: string | null
          base_values: NonNullable<Json>
          conflict: boolean
          created_at: string
          id: string
          import_batch_id: string | null
          item_note: string | null
          new_id: string | null
          payload: NonNullable<Json>
          record_id: string | null
          submission_id: string
          table_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action: string
          base_updated_at?: string | null
          base_values?: NonNullable<Json>
          conflict?: boolean
          created_at?: string
          id?: string
          import_batch_id?: string | null
          item_note?: string | null
          new_id?: string | null
          payload?: NonNullable<Json>
          record_id?: string | null
          submission_id: string
          table_name: string
          updated_at?: string
        }
        Update: {
          action?: string
          base_updated_at?: string | null
          base_values?: NonNullable<Json>
          conflict?: boolean
          created_at?: string
          id?: string
          import_batch_id?: string | null
          item_note?: string | null
          new_id?: string | null
          payload?: NonNullable<Json>
          record_id?: string | null
          submission_id?: string
          table_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "submission_items_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submission_items_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      submissions: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          import_batch_id: string | null
          module: string
          org_id: string
          origin: string
          record_id: string | null
          request_note: string | null
          resolution: string | null
          response_note: string | null
          return_note: string | null
          returned_at: string | null
          returned_by: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_at: string | null
          submitted_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          import_batch_id?: string | null
          module?: string
          org_id: string
          origin: string
          record_id?: string | null
          request_note?: string | null
          resolution?: string | null
          response_note?: string | null
          return_note?: string | null
          returned_at?: string | null
          returned_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          import_batch_id?: string | null
          module?: string
          org_id?: string
          origin?: string
          record_id?: string | null
          request_note?: string | null
          resolution?: string | null
          response_note?: string | null
          return_note?: string | null
          returned_at?: string | null
          returned_by?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string | null
          submitted_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "submissions_import_batch_id_fkey"
            columns: ["import_batch_id"]
            isOneToOne: false
            referencedRelation: "import_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "submissions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      terminology: {
        Row: {
          ar: string
          category: string
          created_at: string
          en: string
          id: string
          key: string
          notes: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          ar: string
          category?: string
          created_at?: string
          en: string
          id?: string
          key: string
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          ar?: string
          category?: string
          created_at?: string
          en?: string
          id?: string
          key?: string
          notes?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      timeline_entries: {
        Row: {
          domain: string
          fiscal_year_type: string
          id: string
          note: string | null
          org_id: string
          period: string
          period_order: number
          recorded_at: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          domain: string
          fiscal_year_type?: string
          id?: string
          note?: string | null
          org_id: string
          period: string
          period_order: number
          recorded_at?: string | null
          value: number
        }
        Update: {
          domain?: string
          fiscal_year_type?: string
          id?: string
          note?: string | null
          org_id?: string
          period?: string
          period_order?: number
          recorded_at?: string | null
          value?: number
        }
        Relationships: []
      }
      translations_cache: {
        Row: {
          created_at: string
          field_name: string | null
          id: string
          record_id: string | null
          source_lang: string
          source_text: string
          table_name: string | null
          target_lang: string
          translated: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          field_name?: string | null
          id?: string
          record_id?: string | null
          source_lang: string
          source_text: string
          table_name?: string | null
          target_lang: string
          translated: string
        }
        Update: {
          created_at?: string
          field_name?: string | null
          id?: string
          record_id?: string | null
          source_lang?: string
          source_text?: string
          table_name?: string | null
          target_lang?: string
          translated?: string
        }
        Relationships: []
      }
      uploads: {
        Row: {
          created_at: string
          data_type: string
          error_message: string | null
          extracted_summary: Json | null
          file_name: string
          file_path: string
          file_size: number | null
          id: string
          mime_type: string | null
          org_id: string
          period: string
          progress: Json | null
          rows_extracted: number | null
          status: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_type?: string
          error_message?: string | null
          extracted_summary?: Json | null
          file_name: string
          file_path: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          org_id?: string
          period?: string
          progress?: Json | null
          rows_extracted?: number | null
          status?: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          data_type?: string
          error_message?: string | null
          extracted_summary?: Json | null
          file_name?: string
          file_path?: string
          file_size?: number | null
          id?: string
          mime_type?: string | null
          org_id?: string
          period?: string
          progress?: Json | null
          rows_extracted?: number | null
          status?: string
          uploaded_by?: string | null
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          created_by: string | null
          display_name: string | null
          expires_at: string | null
          id: string
          is_active: boolean
          must_change_password: boolean
          org_id: string | null
          preferred_lang: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          must_change_password?: boolean
          org_id?: string | null
          preferred_lang?: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          expires_at?: string | null
          id?: string
          is_active?: boolean
          must_change_password?: boolean
          org_id?: string | null
          preferred_lang?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_section_access: {
        Row: {
          access: string
          id: string
          section_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access: string
          id?: string
          section_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access?: string
          id?: string
          section_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      visit_gaps: {
        Row: {
          action: string | null
          converted: boolean
          created_at: string
          due_date: string | null
          gap: string
          id: string
          priority: string
          task_id: string | null
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          converted?: boolean
          created_at?: string
          due_date?: string | null
          gap: string
          id?: string
          priority?: string
          task_id?: string | null
          visit_id: string
        }
        Update: {
          action?: string | null
          converted?: boolean
          created_at?: string
          due_date?: string | null
          gap?: string
          id?: string
          priority?: string
          task_id?: string | null
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visit_gaps_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "office_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_gaps_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id"]
          },
        ]
      }
      visits: {
        Row: {
          best_practices: string | null
          challenges: string | null
          created_at: string
          created_by: string | null
          date: string
          discipline: string | null
          general_work: string | null
          guidance: string | null
          id: string
          notes: string | null
          objective: string | null
          oid_delegate: string | null
          org_delegate: string | null
          org_id: string
          outputs: string | null
          performance: string
          prev_followups: string | null
          readiness: string | null
          status: string
          updated_at: string
          visit_type: string
          visual_identity: string | null
        }
        ComputedFields: never
        Insert: {
          best_practices?: string | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          date: string
          discipline?: string | null
          general_work?: string | null
          guidance?: string | null
          id?: string
          notes?: string | null
          objective?: string | null
          oid_delegate?: string | null
          org_delegate?: string | null
          org_id: string
          outputs?: string | null
          performance?: string
          prev_followups?: string | null
          readiness?: string | null
          status?: string
          updated_at?: string
          visit_type?: string
          visual_identity?: string | null
        }
        Update: {
          best_practices?: string | null
          challenges?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          discipline?: string | null
          general_work?: string | null
          guidance?: string | null
          id?: string
          notes?: string | null
          objective?: string | null
          oid_delegate?: string | null
          org_delegate?: string | null
          org_id?: string
          outputs?: string | null
          performance?: string
          prev_followups?: string | null
          readiness?: string | null
          status?: string
          updated_at?: string
          visit_type?: string
          visual_identity?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_approve_perf_plan: { Args: { p_plan: string }; Returns: undefined }
      apply_submission: { Args: { p_id: string }; Returns: Json }
      approve_institution_profile: {
        Args: { p_id: string; p_resolutions?: Json }
        Returns: Json
      }
      approve_perf_document: {
        Args: { p_id: string; p_snapshot?: Json }
        Returns: string
      }
      approve_perf_report: {
        Args: { p_period: string; p_plan: string; p_snapshot: Json }
        Returns: string
      }
      approve_submission: {
        Args: { p_id: string; p_resolutions?: Json }
        Returns: Json
      }
      clear_password_change: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      commit_partnership_import: {
        Args: { p_payload: Json; p_revision: string; p_upload: string }
        Returns: undefined
      }
      commit_perf_import: {
        Args: {
          p_allow_definitions: boolean
          p_org: string
          p_payload: Json
          p_revision: string
          p_upload: string
          p_year: number
        }
        Returns: string
      }
      correct_fin_report: {
        Args: { p_reason: string; p_report: string; p_value: number }
        Returns: undefined
      }
      discard_submission_item: { Args: { p_item: string }; Returns: undefined }
      generate_perf_reminders: { Args: { p_today?: string }; Returns: number }
      generate_phase3_reminders: { Args: { p_today?: string }; Returns: number }
      generate_phase4_reminders: { Args: { p_today?: string }; Returns: number }
      import_translation_keys: {
        Args: { p_rows: Json; p_upload: string }
        Returns: string
      }
      mark_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      merge_partners: {
        Args: { p_keep: string; p_remove: string }
        Returns: undefined
      }
      mutate_perf_kpis: {
        Args: { p_plan: string; p_revision: string; p_rows: Json }
        Returns: Json
      }
      my_finance_alert_source: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_section_access: { Args: Record<PropertyKey, never>; Returns: Json }
      open_notification: { Args: { p_id: string }; Returns: Json }
      partner_other_orgs_count: { Args: { p_partner: string }; Returns: number }
      partnership_revision: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      perf_correct: {
        Args: {
          p_field: string
          p_period: string
          p_plan: string
          p_reason: string
          p_record: string
          p_table: string
          p_value: Json
        }
        Returns: string
      }
      perf_quarter_locked: {
        Args: { p_plan: string; p_quarter: string }
        Returns: boolean
      }
      reopen_perf_report: {
        Args: { p_reason: string; p_report: string }
        Returns: undefined
      }
      reorder_perf_kpis: {
        Args: { p_ids: string[]; p_plan: string }
        Returns: undefined
      }
      request_perf_correction: {
        Args: { p_reason: string; p_report: string }
        Returns: string
      }
      resolve_correction_request: {
        Args: { p_decision: string; p_id: string; p_note: string }
        Returns: undefined
      }
      resolve_partner_review: {
        Args: { p_accept: boolean; p_flag: Json; p_id: string }
        Returns: undefined
      }
      return_submission: {
        Args: { p_id: string; p_item_notes?: Json; p_note: string }
        Returns: undefined
      }
      revert_import_batch: { Args: { p_batch: string }; Returns: undefined }
      review_submission: { Args: { p_id: string }; Returns: undefined }
      save_fin_report: {
        Args: { p_data: Json; p_revision?: string }
        Returns: string
      }
      save_perf_actuals: {
        Args: { p_plan: string; p_quarter: number; p_rows: Json }
        Returns: undefined
      }
      save_user_sections: {
        Args: { p_sections: Json; p_user: string }
        Returns: undefined
      }
      search_partners: {
        Args: { q: string }
        Returns: {
          id: string
          name_ar: string
          name_en: string
        }[]
      }
      set_extraction_approval: {
        Args: { p_decision: string; p_reason: string; p_upload: string }
        Returns: number
      }
      set_fin_advisor_archive: {
        Args: { p_archived: boolean; p_reason?: string }
        Returns: undefined
      }
      set_my_language: { Args: { p_lang: string }; Returns: undefined }
      stage_institution_profile: {
        Args: { p_org: string; p_rows: Json }
        Returns: string
      }
      stage_submission_item: {
        Args: { p_batch?: string; p_org: string; p_row: Json; p_table: string }
        Returns: string
      }
      stage_submission_rows: {
        Args: { p_org: string; p_rows: Json }
        Returns: string
      }
      submission_reviewer_changes: {
        Args: { p_id: string }
        Returns: {
          changed_at: string
          changed_by: string
          changed_by_name: string
          changed_fields: string[]
          new_data: Json
          old_data: Json
          record_id: string
          table_name: string
        }[]
      }
      submit_office_fin_report: { Args: { p_record: string }; Returns: string }
      submit_perf_document: {
        Args: { p_module: string; p_record: string }
        Returns: string
      }
      submit_submission: { Args: { p_id: string }; Returns: string }
      transition_fin_report: {
        Args: {
          p_approve: boolean
          p_id: string
          p_reason?: string
          p_revision: string
          p_snapshot?: Json
        }
        Returns: undefined
      }
      transition_perf_plan: {
        Args: { p_plan: string; p_reason?: string; p_status: string }
        Returns: undefined
      }
      write_partnership_row: {
        Args: { p_row: Json; p_table: string }
        Returns: string
      }
    }
    Enums: {
      app_role:
        | "admin"
        | "developer"
        | "viewer"
        | "staff"
        | "org_manager"
        | "org_entry"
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
  public: {
    Enums: {
      app_role: [
        "admin",
        "developer",
        "viewer",
        "staff",
        "org_manager",
        "org_entry",
      ],
    },
  },
} as const
