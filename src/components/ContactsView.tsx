import { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2, Upload, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { Contact, ContactList } from '../shared/types.ts';

export function ContactsView() {
  const [lists, setLists] = useState<ContactList[]>([]);
  const [selectedListId, setSelectedListId] = useState<number | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // New list form
  const [showNewList, setShowNewList] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [newListDesc, setNewListDesc] = useState('');
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<number | null>(null);

  // Manual contact form
  const [showAddContact, setShowAddContact] = useState(false);
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cCompany, setCCompany] = useState('');
  const [cCity, setCCity] = useState('');

  // CSV Import
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState(
    'Name,Phone,Email,Company,City,Plan\nNadia Patel,+919820001234,nadia@orbit.example,Orbit Retail,Pune,Growth\nLiam Carter,+14155550199,liam@northbeam.example,Northbeam Inc,Austin,Enterprise',
  );

  const loadLists = async (preserveId?: number) => {
    const res = await apiRequest<{ lists: ContactList[] }>('/api/contact-lists');
    setLists(res.lists);
    const targetId = preserveId ?? (res.lists.some((l) => l.id === selectedListId) ? selectedListId : null) ?? res.lists[0]?.id ?? null;
    if (targetId) {
      setSelectedListId(targetId);
      const detail = await apiRequest<{ list: ContactList; contacts: Contact[] }>(
        `/api/contact-lists/${targetId}/contacts`,
      );
      setContacts(detail.contacts);
    } else {
      setSelectedListId(null);
      setContacts([]);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadLists()
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load contacts.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectList = async (id: number) => {
    setSelectedListId(id);
    setError('');
    setNotice('');
    try {
      const detail = await apiRequest<{ list: ContactList; contacts: Contact[] }>(
        `/api/contact-lists/${id}/contacts`,
      );
      setContacts(detail.contacts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load list contacts.');
    }
  };

  const handleCreateList = async () => {
    if (!newListName.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<{ list: ContactList }>('/api/contact-lists', {
        method: 'POST',
        body: JSON.stringify({ name: newListName, description: newListDesc }),
      });
      setNewListName('');
      setNewListDesc('');
      setShowNewList(false);
      setNotice(`Created list "${res.list.name}".`);
      await loadLists(res.list.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create list.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddContact = async () => {
    if (!selectedListId) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/contact-lists/${selectedListId}/contacts`, {
        method: 'POST',
        body: JSON.stringify({
          name: cName,
          phone: cPhone,
          email: cEmail,
          company: cCompany,
          city: cCity,
        }),
      });
      setCName('');
      setCPhone('');
      setCEmail('');
      setCCompany('');
      setCCity('');
      setShowAddContact(false);
      setNotice('Contact added.');
      await loadLists(selectedListId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add contact.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteContact = async (id: number) => {
    if (!selectedListId) return;
    try {
      await apiRequest(`/api/contacts/${id}`, { method: 'DELETE' });
      await loadLists(selectedListId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleDeleteList = async (list: ContactList) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/contact-lists/${list.id}`, { method: 'DELETE' });
      setConfirmDeleteListId(null);
      setNotice(`Deleted list "${list.name}".`);
      setSelectedListId(null);
      await loadLists();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete contact list.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportCsv = async () => {
    if (!selectedListId) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<{ importedCount: number; list: ContactList }>(
        `/api/contact-lists/${selectedListId}/import-csv`,
        {
          method: 'POST',
          body: JSON.stringify({ csvText }),
        },
      );
      setShowImport(false);
      setNotice(`Imported ${res.importedCount} contact(s) into "${res.list.name}".`);
      await loadLists(selectedListId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCsvFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setShowImport(true);
  };

  const activeList = lists.find((l) => l.id === selectedListId);

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <Loader2 className="w-4 h-4 animate-spin" />
        Loading contact lists...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            Contacts & Lists
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
            Import CSV files or manage contacts with custom fields usable as merge tags in campaigns.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewList((v) => !v)}
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New List
          </button>
          <button
            type="button"
            onClick={() => setShowAddContact((v) => !v)}
            className="btn-secondary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Add Contact
          </button>
          <button
            type="button"
            onClick={() => setShowImport((v) => !v)}
            className="btn-primary rounded-lg px-3.5 py-2 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(239,68,68,0.1)', borderColor: 'rgba(239,68,68,0.35)', color: 'var(--status-err)' }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="text-sm px-4 py-3 rounded-lg border" style={{ backgroundColor: 'rgba(34,197,94,0.1)', borderColor: 'rgba(34,197,94,0.35)', color: 'var(--status-ok)' }}>
          {notice}
        </div>
      )}

      {showNewList && (
        <div className="surface-panel rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>List Name</label>
            <input className="input-field w-full rounded-lg px-3 py-2 text-sm" value={newListName} onChange={(e) => setNewListName(e.target.value)} placeholder="Enterprise Leads" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>Description</label>
            <input className="input-field w-full rounded-lg px-3 py-2 text-sm" value={newListDesc} onChange={(e) => setNewListDesc(e.target.value)} placeholder="Optional note" />
          </div>
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy} onClick={handleCreateList} className="btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer">
              Create List
            </button>
            <button type="button" onClick={() => setShowNewList(false)} className="btn-secondary rounded-lg px-3 py-2 text-xs font-medium cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}

      {showAddContact && activeList && (
        <div className="surface-panel rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            Add Contact to {activeList.name}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
            <input className="input-field rounded-lg px-3 py-2 text-sm" placeholder="Full Name" value={cName} onChange={(e) => setCName(e.target.value)} />
            <input className="input-field rounded-lg px-3 py-2 text-sm font-mono" placeholder="+919820..." value={cPhone} onChange={(e) => setCPhone(e.target.value)} />
            <input className="input-field rounded-lg px-3 py-2 text-sm" placeholder="email@domain.com" value={cEmail} onChange={(e) => setCEmail(e.target.value)} />
            <input className="input-field rounded-lg px-3 py-2 text-sm" placeholder="Company" value={cCompany} onChange={(e) => setCCompany(e.target.value)} />
            <input className="input-field rounded-lg px-3 py-2 text-sm" placeholder="City" value={cCity} onChange={(e) => setCCity(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy} onClick={handleAddContact} className="btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer">
              Save Contact
            </button>
            <button type="button" onClick={() => setShowAddContact(false)} className="btn-secondary rounded-lg px-3 py-2 text-xs font-medium cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}

      {showImport && activeList && (
        <div className="surface-panel rounded-xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Import CSV into {activeList.name}
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                Header row columns are auto-detected (Name, Phone, Email, Company, City + any custom merge-tag columns).
              </p>
            </div>
            <label className="btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer">
              Choose CSV File
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => handleCsvFile(e.target.files?.[0])} />
            </label>
          </div>
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="input-field w-full rounded-lg p-3 text-xs font-mono"
          />
          <div className="flex items-center gap-2">
            <button type="button" disabled={busy} onClick={handleImportCsv} className="btn-primary rounded-lg px-4 py-2 text-xs font-medium cursor-pointer">
              Run Import
            </button>
            <button type="button" onClick={() => setShowImport(false)} className="btn-secondary rounded-lg px-3 py-2 text-xs font-medium cursor-pointer">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Lists column */}
        <div className="surface-panel rounded-xl overflow-hidden self-start">
          <div className="px-4 py-3 border-b text-xs font-medium" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
            Contact Lists ({lists.length})
          </div>
          <div className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
            {lists.map((list) => {
              const selected = list.id === selectedListId;
              return (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => selectList(list.id)}
                  className="w-full text-left px-4 py-3 transition-colors cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                      {list.name}
                    </span>
                    <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {list.contactCount}
                    </span>
                  </div>
                  <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                    {list.columns.join(' · ')}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Contacts Table */}
        <div className="lg:col-span-3 surface-panel rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--border-hairline)' }}>
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                {activeList?.name || 'Contacts'}
              </h2>
              <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {contacts.length} row(s)
              </span>
            </div>
            {activeList && (
              <div className="flex items-center gap-2">
                {confirmDeleteListId === activeList.id ? (
                  <>
                    <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Delete list & contacts?
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeleteList(activeList)}
                      className="rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer border"
                      style={{
                        color: 'var(--status-err)',
                        borderColor: 'rgba(239,68,68,0.45)',
                        backgroundColor: 'rgba(239,68,68,0.1)',
                      }}
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteListId(null)}
                      className="btn-secondary rounded-md px-2.5 py-1 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteListId(activeList.id)}
                    className="btn-secondary rounded-md px-2.5 py-1 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    style={{ color: 'var(--status-err)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete List
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs text-left" style={{ borderColor: 'var(--border-hairline)', color: 'var(--text-muted)' }}>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Phone</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Company</th>
                  <th className="px-4 py-3 font-medium">City</th>
                  <th className="px-4 py-3 font-medium">Custom Fields</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--border-hairline)' }}>
                {contacts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                      No contacts in this list yet. Import a CSV or add a contact manually.
                    </td>
                  </tr>
                ) : (
                  contacts.map((c) => (
                    <tr key={c.id}>
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                        {c.name || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {c.phone || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {c.email || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {c.company || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                        {c.city || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                        {Object.entries(c.customFields)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' · ') || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteContact(c.id)}
                          aria-label={`Delete ${c.name}`}
                          className="p-1.5 rounded cursor-pointer hover:opacity-80"
                          style={{ color: 'var(--status-err)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
