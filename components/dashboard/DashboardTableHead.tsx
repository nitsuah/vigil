"use client";

import React from 'react';
import type { SortField, SortDirection } from '@/lib/repo-sort';

interface DashboardTableHeadProps {
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
}

export function DashboardTableHead({
  sortField,
  sortDirection,
  onSort,
}: DashboardTableHeadProps) {
  return (
    <thead className="bg-slate-800/50 border-b border-slate-700">
      <tr>
        <th
          className="px-3 md:px-6 py-3 md:py-4 text-left text-sm font-semibold text-slate-300"
          aria-sort={sortField === 'name' || sortField === 'tier' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
        >
          {/* The tier badge lives in this cell, so tier sorts from here too. */}
          <div className="flex items-center gap-4">
            <button
              onClick={() => onSort('name')}
              className="flex items-center gap-2 hover:text-purple-400 transition-colors"
            >
              Repository
              {sortField === 'name' && (
                <span className="text-purple-400">{sortDirection === 'asc' ? '↑' : '↓'}</span>
              )}
            </button>
            <button
              onClick={() => onSort('tier')}
              className="flex items-center gap-2 text-xs text-slate-400 hover:text-purple-400 transition-colors"
            >
              Tier
              {sortField === 'tier' && (
                <span className="text-purple-400">{sortDirection === 'asc' ? '↑' : '↓'}</span>
              )}
            </button>
          </div>
        </th>
        <th className="px-3 md:px-6 py-3 md:py-4 text-left text-sm font-semibold text-slate-300 hidden xl:table-cell">
          Description
        </th>
        <th
          className="px-3 md:px-6 py-3 md:py-4 text-left text-sm font-semibold text-slate-300"
          aria-sort={sortField === 'health' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
        >
          <button
            onClick={() => onSort('health')}
            className="flex items-center gap-2 hover:text-purple-400 transition-colors"
          >
            Health
            {sortField === 'health' && (
              <span className="text-purple-400">{sortDirection === 'asc' ? '↑' : '↓'}</span>
            )}
          </button>
        </th>
        <th className="px-3 md:px-6 py-3 md:py-4 text-left text-sm font-semibold text-slate-300 hidden sm:table-cell">
          Docs
        </th>
        <th className="px-3 md:px-6 py-3 md:py-4 text-left text-sm font-semibold text-slate-300">
          Actions
        </th>
      </tr>
    </thead>
  );
}