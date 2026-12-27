import React, { useState } from 'react';

interface BranchItem {
  repoName: string;
  branchName: string;
  isHidden: boolean;
}

interface BranchBulkDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  repoData: { repoName: string; branches: BranchItem[] };
}

const BranchBulkDeleteModal: React.FC<BranchBulkDeleteModalProps> = ({ isOpen, onClose, repoData }) => {
  const [selectedBranches, setSelectedBranches] = useState<BranchItem[]>([]);
  const [confirming, setConfirming] = useState(false);

  const handleToggle = (branch: BranchItem) => {
    setSelectedBranches(prev =>
      prev.includes(branch)
        ? prev.filter(item => item !== branch)
        : [...prev, branch]
    );
  };

  const handleDelete = async () => {
    if (selectedBranches.length === 0) return;
    setConfirming(true);
    try {
      await fetch('/api/repos/bulk-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ branches: selectedBranches.map(b => b.branchName) })
      });
      onClose();
    } catch (error) {
      console.error('Bulk delete failed', error);
    } finally {
      setConfirming(false);
    }
  };

  const handleConfirm = () => handleDelete();

  const handleCancel = () => {
    setSelectedBranches([]);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center" onClick={handleCancel}>
      <div
        className="relative bg-white rounded-lg shadow-lg w-full max-w-md mx-4 p-6"
        onClick={e => e.stopPropagation()}
      >
        <button
          className="absolute top-3 right-3 text-gray-500 hover:text-gray-700"
          onClick={handleCancel}
        >
          ×
        </button>
        <h2 className="text-xl font-semibold mb-4">Bulk Delete Stale Branches</h2>
        <div className="space-y-2">
          {repoData.branches.map((branch, branchIndex) => (
            <label key={`branch-${branchIndex}`} className="flex items-center">
              <input
                type="checkbox"
                checked={selectedBranches.includes(branch)}
                onChange={() => handleToggle(branch)}
                className="mr-2"
              />
              <span>{branch.branchName}{branch.isHidden && ' (hidden)'}</span>
            </label>
          ))}
        </div>
        <div className="flex justify-end mt-6">
          <button
            onClick={handleCancel}
            className="mr-2 text-gray-600"
          >
            Cancel
          </button>
          <button
            onClick={confirming ? undefined : handleConfirm}
            disabled={confirming}
            className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700 disabled:opacity-50"
          >
            {confirming ? 'Deleting...' : 'Confirm Delete'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default BranchBulkDeleteModal;