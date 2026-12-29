// Add, hide, restore and delete tracked repositories.

export function createRepoManagementHandlers({
  refetchRepos,
  setAddingRepo,
  setToastMessage,
}: {
  refetchRepos: () => Promise<void>;
  setAddingRepo: (adding: boolean) => void;
  setToastMessage: (msg: string | null) => void;
}) {
  const handleAddRepo = async (url: string, type: string) => {
    try {
      setAddingRepo(true);
      const res = await fetch('/api/repos/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, type }),
      });
      if (res.ok) {
        const data = await res.json();
        setToastMessage(`Successfully added ${data.repo.fullName}`);
        await refetchRepos();
        return true;
      } else {
        const err = await res.json();
        setToastMessage(`Failed to add repo: ${err.error}`);
        return false;
      }
    } catch (error) {
      console.error('Failed to add repo:', error);
      setToastMessage('Failed to add repo');
      return false;
    } finally {
      setAddingRepo(false);
    }
  };

  const handleRemoveRepo = async (repoName: string) => {
    try {
      const res = await fetch(`/api/repos/${repoName}/hide`, { method: 'POST' });
      if (res.ok) {
        await refetchRepos();
        setToastMessage(`Successfully hid ${repoName}`);
      } else {
        const err = await res.json();
        setToastMessage(`Failed to hide repo: ${err.error}`);
      }
    } catch (error) {
      console.error('Failed to hide repo:', error);
      setToastMessage('Failed to hide repo');
    }
  };

  const handleRestoreRepo = async (repoName: string) => {
    try {
      const res = await fetch(`/api/repos/${repoName}/unhide`, { method: 'POST' });
      if (res.ok) {
        await refetchRepos();
        setToastMessage(`Successfully restored ${repoName}`);
      } else {
        const err = await res.json();
        setToastMessage(`Failed to restore repo: ${err.error}`);
      }
    } catch (error) {
      console.error('Failed to restore repo:', error);
      setToastMessage('Failed to restore repo');
    }
  };

  /**
   * Resolves to true if the repo's cached details should be dropped: it was
   * deleted, or the outcome can't be confirmed. A 404 or a lost response may
   * follow a delete that did happen, and the repo list can't settle it because
   * it also leaves out repos the caller has lost access to.
   */
  const handleDeleteRepo = async (repoName: string, fullName: string): Promise<boolean> => {
    const confirmed = window.confirm(
      `Permanently delete ${fullName} from Vigil?

Its stored health data, tasks and history are removed and cannot be recovered. The GitHub repository is not touched. A later sync can add it back as new.`
    );
    if (!confirmed) return false;
    let reason = 'no response';
    let unconfirmed = true;
    try {
      const res = await fetch(`/api/repos/${repoName}/delete?fullName=${encodeURIComponent(fullName)}`, { method: 'POST' });
      if (res.ok) {
        await refetchRepos();
        setToastMessage(`Deleted ${fullName} from Vigil`);
        return true;
      }
      unconfirmed = res.status === 404;
      reason = (await res.json()).error;
    } catch (error) {
      console.error('Failed to delete repo:', error);
    }
    if (!unconfirmed) {
      setToastMessage(`Failed to delete repo: ${reason}`);
      return false;
    }
    await refetchRepos();
    setToastMessage(`Could not confirm that ${fullName} was deleted (${reason}). The list has been refreshed.`);
    return true;
  };

  return { handleAddRepo, handleRemoveRepo, handleRestoreRepo, handleDeleteRepo };
}
