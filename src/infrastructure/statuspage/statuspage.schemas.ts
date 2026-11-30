import * as z from "zod/v4";

export const StatusPageSummarySchema = z.object({
  page: z.object({
    name: z.string(),
    url: z.url()
  }),
  status: z.object({
    indicator: z.string(),
    description: z.string()
  }),
  components: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string(),
      updated_at: z.string().optional().nullable()
    })
  ),
  incidents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string(),
      impact: z.string().optional().nullable(),
      created_at: z.string(),
      updated_at: z.string(),
      shortlink: z.url().optional().nullable()
    })
  )
});

export type StatusPageSummary = z.infer<typeof StatusPageSummarySchema>;
