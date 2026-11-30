import * as z from "zod/v4";

const GitHubReleaseSchema = z.object({
  tag_name: z.string(),
  name: z.string().nullable().optional(),
  body: z.string().nullable().optional(),
  html_url: z.url(),
  published_at: z.string().nullable().optional(),
  prerelease: z.boolean().optional()
});

const GitHubCommitSchema = z.object({
  sha: z.string(),
  html_url: z.url(),
  commit: z.object({
    message: z.string(),
    author: z
      .object({
        date: z.string().nullable().optional()
      })
      .nullable()
      .optional(),
    committer: z
      .object({
        date: z.string().nullable().optional()
      })
      .nullable()
      .optional()
  })
});

const GitHubWorkflowRunSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().nullable().optional(),
  display_title: z.string().nullable().optional(),
  path: z.string().nullable().optional(),
  event: z.string().min(1),
  status: z.string().min(1),
  conclusion: z.string().nullable().optional(),
  head_branch: z.string().nullable().optional(),
  head_sha: z.string().min(1),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
  html_url: z.url()
});

export const GitHubReleasesSchema = z.array(GitHubReleaseSchema);
export const GitHubCommitsSchema = z.array(GitHubCommitSchema);
export const GitHubWorkflowRunsEnvelopeSchema = z.object({
  total_count: z.number().int().min(0),
  workflow_runs: z.array(GitHubWorkflowRunSchema)
});
