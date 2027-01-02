import type { Request, Response } from 'express';
import axios from 'axios';
import { generateText, Output } from 'ai';
import { google } from '@ai-sdk/google';
import { z } from 'zod';

const RequestBodySchema = z.object({
  techStack: z.string().min(1),
  skillLevel: z.string().default('Intermediate'),
  assigneeFilter: z.enum(['unassigned', 'any']).default('unassigned'),
});

const CuratedIssuesSchema = z.object({
  ranked: z.array(
    z.object({
      issueNumber: z.number().int(),
      matchScore: z.number().int().min(0).max(100),
      difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
      reason: z.string().max(180),
    })
  ),
});

export const issueSortController = async (req: Request, res: Response) => {
  const { owner, repo } = req.params;
  if (!owner || !repo || typeof owner !="string" || typeof repo !="string") {
    return res.status(400).json({ ok: false, message: 'owner and repo are required' });
  }

  const parsed = RequestBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, issues: parsed.error.issues });
  }

  const { techStack, skillLevel, assigneeFilter } = parsed.data;
  const userToken = (req.user as { accessToken?: string } | undefined)?.accessToken;
  const token = userToken || process.env.GITHUB_TOKEN;

  try {
    // 1. Fetch live open issues for the clicked suggested repo
    const { data: rawItems } = await axios.get(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'OpenSource-Helper',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        params: {
          state: 'open',
          sort: 'updated',
          direction: 'desc',
          per_page: 30,
          ...(assigneeFilter === 'unassigned' ? { assignee: 'none' } : {}),
        },
        timeout: 8000,
      }
    );

    // 2. Strip PRs, locked issues, and (if chosen) assigned issues
    const validIssues = rawItems
      .filter((i: any) => !i.pull_request && !i.locked)
      .filter((i: any) => (assigneeFilter === 'unassigned' ? i.assignees.length === 0 : true))
      .slice(0, 15);

    if (validIssues.length === 0) {
      return res.status(200).json({ ok: true, repo: `${owner}/${repo}`, issues: [] });
    }

    // 3. Minimal payload (~600 tokens) to protect Gemini rate limits
    const minimalPayload = validIssues.map((i: any) => ({
      n: i.number,
      t: i.title,
      l: (i.labels || []).map((lb: any) => lb.name).slice(0, 4),
      b: (i.body || '').replace(/\s+/g, ' ').slice(0, 180),
    }));

    // 4. Rank via Vercel AI SDK (reads GOOGLE_GENERATIVE_AI_API_KEY from .env)
    const { output } = await generateText({
      model: google(process.env.MODEL_NAME || 'gemini-2.5-flash'),
      output: Output.object({ schema: CuratedIssuesSchema }),
      temperature: 0,
      abortSignal: AbortSignal.timeout(10_000),
      providerOptions: {
        google: { thinkingConfig: { thinkingBudget: 0 } },
      },
      prompt: `Rank the top 8 best-fit GitHub issues for a ${skillLevel} developer using ${techStack}.
Only use issue numbers from the input list. Keep "reason" to 1 short sentence.
Issues: ${JSON.stringify(minimalPayload)}`,
    });

    // 5. Merge AI scores back onto the real GitHub issue metadata
    const byNumber = new Map<number, any>(validIssues.map((i: any) => [i.number, i]));
    const issues = output.ranked
      .filter((r) => byNumber.has(r.issueNumber))
      .sort((a, b) => b.matchScore - a.matchScore)
      .map((r) => {
        const gh = byNumber.get(r.issueNumber);
        return {
          number: gh.number,
          title: gh.title,
          htmlUrl: gh.html_url,
          labels: (gh.labels || []).map((lb: any) => lb.name),
          assignees: (gh.assignees || []).map((a: any) => a.login),
          comments: gh.comments,
          matchScore: r.matchScore,
          difficulty: r.difficulty,
          reason: r.reason,
        };
      });

    return res.status(200).json({ ok: true, repo: `${owner}/${repo}`, issues });
  } catch (err: unknown) {
    const status = axios.isAxiosError(err) ? err.response?.status || 502 : 500;
    const message =
      status === 404
        ? `Repository ${owner}/${repo} not found on GitHub`
        : status === 403
          ? 'GitHub API rate limit reached'
          : 'Failed to fetch and sort repository issues';

    return res.status(status).json({ ok: false, message });
  }
};