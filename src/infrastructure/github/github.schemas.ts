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

export const GitHubReleasesSchema = z.array(GitHubReleaseSchema);
export const GitHubCommitsSchema = z.array(GitHubCommitSchema);
