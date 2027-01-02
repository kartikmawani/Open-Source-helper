import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

const startCrawl = async (repos: string) => {
  const { data } = await axios.post(
    `${API_BASE}/analyze/${repos}`,
    {},
    { withCredentials: true }
  );
  return data;
};

const fetchCuratedIssues = async ({
  repoName,
  techStack,
  skillLevel,
  assigneeFilter,
}: {
  repoName: string;
  techStack: string;
  skillLevel: string;
  assigneeFilter: 'unassigned' | 'any';
}) => {
  // Normalize in case Gemini returns a full URL instead of "owner/repo"
  const clean = repoName.replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
  const [owner, repo] = clean.split('/');

  const { data } = await axios.post(
    `${API_BASE}/suggested/${owner}/${repo}/issues`,
    { techStack, skillLevel, assigneeFilter },
    { withCredentials: true }
  );
  return data;
};

export const AnalysisView = () => {
  const { repos } = useParams<{ repos: string }>();
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [assigneeFilter, setAssigneeFilter] = useState<'unassigned' | 'any'>('unassigned');

  const { mutate, isPending, isSuccess, data, error } = useMutation({
    mutationFn: () => startCrawl(repos || ''),
  });

  const {
    data: curatedData,
    isLoading: isIssuesLoading,
    isError: isIssuesError,
  } = useQuery({
    queryKey: ['curated-issues', selectedRepo, assigneeFilter],
    queryFn: () =>
      fetchCuratedIssues({
        repoName: selectedRepo!,
        techStack: data.aiAnalysis.techStack || '',
        skillLevel: data.aiAnalysis.skillLevel || 'Intermediate',
        assigneeFilter,
      }),
    enabled: Boolean(selectedRepo && data?.aiAnalysis),
    staleTime: 1000 * 60 * 5,
  });

  return (
    <div className="min-h-screen bg-[#020617] p-10 font-mono">
      <div className="max-w-2xl mx-auto">
        <div className="rounded-[2.5rem] border border-slate-800 bg-slate-950 p-12 shadow-2xl">
          <div className="flex items-center justify-between mb-10 border-b border-slate-800 pb-6">
            <div className="space-y-1">
              <p className="text-slate-500 uppercase font-black text-[10px] tracking-widest">Active_Target</p>
              <h1 className="text-2xl text-white font-black tracking-tight">{repos}</h1>
            </div>
            <div className={`h-3 w-3 rounded-full ${isPending ? 'bg-amber-500 animate-pulse' : 'bg-blue-500'}`} />
          </div>

          <p className="text-slate-400 text-xs leading-relaxed mb-10">
            "Ready to perform a Deep-First Search crawl. This operation will map the repository architecture and identify contribution entry points."
          </p>

          <button
            onClick={() => mutate()}
            disabled={isPending}
            className={`w-full py-4 rounded-full border transition-all font-black uppercase tracking-[0.3em] text-[10px]
              ${isPending
                ? 'border-slate-800 bg-slate-900 text-slate-600 cursor-not-allowed'
                : 'border-blue-500/30 bg-blue-500/5 text-blue-400 hover:bg-blue-500/10 hover:border-blue-500'
              }`}
          >
            {isPending ? 'Crawl_In_Progress...' : 'Execute Deep Scan'}
          </button>

          <div className="mt-10 space-y-4">
            {isPending && (
              <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800 animate-pulse">
                <p className="text-[10px] text-amber-500 font-black uppercase">System_Status: Crawling_Filesystem...</p>
              </div>
            )}

            {isSuccess && data?.aiAnalysis && typeof data.aiAnalysis === 'object' ? (
              <div className="p-6 rounded-[2rem] bg-emerald-500/5 border border-emerald-500/20">
                <div className="flex items-center justify-between mb-6">
                  <p className="text-[10px] text-emerald-500 font-black uppercase tracking-widest">Analysis_Sync_Success</p>
                  <span className="text-[9px] text-slate-500 font-mono">v2.6.stable</span>
                </div>

                <div className="space-y-6">
                  <div>
                    <h2 className="text-white font-black text-xl italic tracking-tighter">
                      {data.aiAnalysis.techStack || 'Detecting Stack...'}
                    </h2>
                    <p className="text-blue-400 text-[10px] font-bold uppercase mt-1">
                      Rank: {data.aiAnalysis.skillLevel || 'Pending_Assessment'}
                    </p>

                    <div className="mt-4 space-y-4">
                      {data.aiAnalysis.recommendations?.map((Suggestion: any, idx: number) => {
                        const githubLink = `https://github.com/${Suggestion.repoName}`;
                        return (
                          <div key={idx} className="pt-4 border-t border-slate-800/80 space-y-2">
                            <div className="flex items-center justify-between gap-3">
                              <a
                                href={githubLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-blue-400 font-black text-sm tracking-tight hover:text-blue-300 hover:underline underline-offset-4 decoration-2 transition-colors"
                              >
                                {Suggestion.repoName} ↗
                              </a>

                              <button
                                onClick={() => setSelectedRepo(Suggestion.repoName)}
                                className="px-3 py-1.5 rounded-lg bg-blue-600/20 border border-blue-500/40 text-blue-300 text-[10px] font-bold uppercase tracking-wider hover:bg-blue-600/30 transition"
                              >
                                Curated Issues
                              </button>
                            </div>
                            <p className="text-slate-300 text-xs leading-relaxed">{Suggestion.reason}</p>
                          </div>
                        );
                      }) || <p className="text-xs text-slate-500">No repositories suggested</p>}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <h3 className="text-slate-500 font-black uppercase text-[8px] tracking-[0.3em]">Optimization_Sequence</h3>
                    <ul className="space-y-2">
                      {data.aiAnalysis.tips?.map((tip: string, i: number) => (
                        <li key={i} className="text-slate-300 text-[10px] leading-relaxed flex gap-3 italic">
                          <span className="text-emerald-500 font-bold">»</span> {tip}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : isSuccess ? (
              <div className="p-4 rounded-xl bg-amber-500/5 border border-amber-500/20 text-center">
                <p className="text-amber-500 text-[10px] font-black animate-pulse">
                  SCHEMA_MISMATCH: Clearing Legacy Data...
                </p>
              </div>
            ) : null}

            {error && (
              <div className="p-4 rounded-2xl bg-red-500/5 border border-red-500/20">
                <p className="text-[10px] text-red-500 font-black uppercase">
                  Critical_Failure: {(error as Error).message || 'Request_Failed'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Slide-Over Drawer for Curated Issues */}
      {selectedRepo && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-lg h-full bg-slate-950 border-l border-slate-800 p-6 overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <p className="text-[10px] text-slate-500 uppercase font-black">Curated Issues</p>
                <h2 className="text-white font-bold text-base">{selectedRepo}</h2>
              </div>
              <button
                onClick={() => setSelectedRepo(null)}
                className="text-slate-400 hover:text-white text-sm px-2 py-1"
              >
                ✕
              </button>
            </div>

            <div className="flex gap-2">
              {(['unassigned', 'any'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setAssigneeFilter(mode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                    assigneeFilter === mode
                      ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {mode === 'unassigned' ? 'Unassigned Only' : 'All Open Issues'}
                </button>
              ))}
            </div>

            {isIssuesLoading && (
              <p className="text-xs text-amber-400 animate-pulse">
                Fetching GitHub issues and ranking for your stack...
              </p>
            )}

            {isIssuesError && (
              <p className="text-xs text-red-400">
                Failed to load issues for {selectedRepo}.
              </p>
            )}

            {!isIssuesLoading && curatedData?.issues?.length === 0 && (
              <p className="text-xs text-slate-400">No matching open issues found.</p>
            )}

            <div className="space-y-3">
              {curatedData?.issues?.map((issue: any) => (
                <div
                  key={issue.number}
                  className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                      {issue.matchScore}% Match • {issue.difficulty}
                    </span>
                    <span className="text-[10px] text-slate-500">#{issue.number}</span>
                  </div>

                  <a
                    href={issue.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-sm font-semibold text-white hover:text-blue-400"
                  >
                    {issue.title} ↗
                  </a>

                  <p className="text-xs text-slate-400">{issue.reason}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};