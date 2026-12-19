"use client";

import React from 'react';

interface EmptyRepoStateProps {
  hasRepos: boolean;
  isSignedIn: boolean;
  syncRunning: boolean;
  onSync: () => void;
}

export function EmptyRepoState({ hasRepos, isSignedIn, syncRunning, onSync }: EmptyRepoStateProps) {
  return (
    <div className="glass rounded-lg p-8 sm:p-12 text-center">
      <p className="text-slate-400 text-lg">No repositories found</p>
      <p className="text-slate-500 text-sm mt-2">
        {hasRepos
          ? 'No repositories match the current filters.'
          : isSignedIn
            ? 'Sync to fetch your GitHub repositories.'
            : 'Sign in with GitHub to track your own repositories.'}
      </p>
      {isSignedIn ? (
        <button
          type="button"
          onClick={onSync}
          disabled={syncRunning}
          className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {syncRunning ? 'Syncing...' : 'Sync repositories'}
        </button>
      ) : (
        <a href="/login" className="mt-4 inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500">
          Sign in with GitHub
        </a>
      )}
    </div>
  );
}