import { z } from "zod";
const text = z.string().max(20000).nullable(),
  amount = z.number().finite().nullable(),
  positive = z.number().finite().nonnegative().nullable(),
  seq = z.number().int().positive(),
  uuid = z.string().uuid().nullable();
export const financeSchema = z.object({
  org_id: z.string().min(1),
  fiscal_year: z.number().int().min(2000).max(2100),
  quarter: z.enum(["Q1", "Q2", "Q3", "Q4"]),
  fiscal_type: z.enum(["calendar", "academic"]),
  prepared_by: text,
  reviewed_by: text,
  institution_approved_by: text,
  annual_budget: positive,
  lines: z
    .array(
      z.object({
        id: z.string().uuid().nullable().optional(),
        seq,
        section: z.enum(["revenue", "operational", "project"]),
        label: z.string().max(2000),
        standard_key: z
          .enum(["salaries", "rent_utilities", "communication", "admin", "travel", "training"])
          .nullable(),
        partner_id: uuid,
        funding_type: z
          .enum(["restricted", "unrestricted", "self_generated", "endowment"])
          .nullable(),
        planned: positive,
        actual: positive,
      }),
    )
    .max(1000),
  cash: z
    .array(
      z.object({
        id: z.string().uuid().nullable().optional(),
        seq,
        bank_name: z.string().max(2000),
        account_no: text,
        opening: amount,
        deposits: positive,
        withdrawals: positive,
      }),
    )
    .max(1000),
  receivables: z
    .array(
      z.object({
        id: z.string().uuid().nullable().optional(),
        seq,
        project_entity: text,
        donor_name: text,
        partner_id: uuid,
        amount: positive,
        due_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
        status: z.enum(["pending", "partial", "collected"]),
      }),
    )
    .max(1000),
  payables: z
    .array(
      z.object({
        id: z.string().uuid().nullable().optional(),
        seq,
        creditor: text,
        description: text,
        amount: positive,
        due_date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable(),
        status: z.enum(["unpaid", "partial", "paid"]),
      }),
    )
    .max(1000),
  notes: z.array(z.object({ id: z.string().uuid().nullable().optional(), seq, challenge: text, action: text, recommendation: text })).max(1000),
});
