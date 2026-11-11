import React, { useState, useEffect } from 'react';
import { useAuth } from '../lib/auth';
import { useToast } from '../components/Toast';
import { apiFetch } from '../lib/api';
import { AdminUser, AdminNote, AdminStats } from '../types';
import { Users, FileText, BarChart3, Search, Shield, Ban, CheckCircle, EyeOff, Trash2, Activity } from 'lucide-react';
import { Link } from 'react-router-dom';

export const Admin: React.FC = () => {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'users' | 'notes' | 'stats'>('users');

  // Users tab state
  const [usersList, setUsersList] = useState<AdminUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(false);

  // Notes tab state
  const [notesList, setNotesList] = useState<AdminNote[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'unpublished'>('all');
  const [loadingNotes, setLoadingNotes] = useState(false);

  // Stats tab state
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  // Fetch Users
  const loadUsers = async () => {
    setLoadingUsers(true);
    try {
      const data = await apiFetch<{ users: AdminUser[] }>(`/api/admin/users?q=${encodeURIComponent(userSearch)}`);
      setUsersList(data.users);
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to load users' });
    } finally {
      setLoadingUsers(false);
    }
  };

  // Fetch Notes
  const loadNotes = async () => {
    setLoadingNotes(true);
    try {
      const url = statusFilter === 'all' ? '/api/admin/notes' : `/api/admin/notes?status=${statusFilter}`;
      const data = await apiFetch<{ notes: AdminNote[] }>(url);
      setNotesList(data.notes);
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to load notes' });
    } finally {
      setLoadingNotes(false);
    }
  };

  // Fetch Stats
  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const data = await apiFetch<AdminStats>('/api/admin/stats');
      setStats(data);
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to load stats' });
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'users') loadUsers();
    if (activeTab === 'notes') loadNotes();
    if (activeTab === 'stats') loadStats();
  }, [activeTab, statusFilter]);

  const handleUpdateUser = async (targetId: string, role?: 'user' | 'admin', status?: 'active' | 'banned') => {
    try {
      await apiFetch(`/api/admin/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role, status }),
      });
      showToast({ type: 'success', message: 'User updated successfully' });
      loadUsers();
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to update user' });
    }
  };

  const handleUpdateNoteStatus = async (noteId: string, newStatus: 'active' | 'unpublished') => {
    try {
      await apiFetch(`/api/admin/notes/${noteId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      showToast({ type: 'success', message: `Note status updated to ${newStatus}` });
      loadNotes();
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to update note status' });
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!window.confirm('Are you sure you want to permanently delete this public note?')) return;
    try {
      await apiFetch(`/api/admin/notes/${noteId}`, { method: 'DELETE' });
      showToast({ type: 'success', message: 'Note permanently deleted' });
      loadNotes();
    } catch (err: any) {
      showToast({ type: 'error', message: err.message || 'Failed to delete note' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      {/* Top Banner */}
      <div className="bg-white border-b border-sky-100 py-6 px-4 sm:px-6 lg:px-8 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-sky-500 rounded-xl text-white shadow-md shadow-sky-500/20">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Admin Moderation Console</h1>
              <p className="text-xs text-sky-700 font-medium">Manage users, moderate public notes, and monitor AI usage</p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              onClick={() => setActiveTab('users')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                activeTab === 'users' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4 text-sky-600" />
              <span>Users</span>
            </button>

            <button
              onClick={() => setActiveTab('notes')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                activeTab === 'notes' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4 text-sky-600" />
              <span>Notes</span>
            </button>

            <button
              onClick={() => setActiveTab('stats')}
              className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all ${
                activeTab === 'stats' ? 'bg-white text-sky-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4 text-sky-600" />
              <span>AI Stats</span>
            </button>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        {/* USERS TAB */}
        {activeTab === 'users' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadUsers();
                }}
                className="flex gap-2 w-full sm:max-w-md"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search users by name or email..."
                    className="w-full pl-10 pr-4 py-2 text-xs bg-white border border-slate-200 rounded-xl shadow-xs focus:outline-none focus:border-sky-400"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 font-semibold text-xs rounded-xl"
                >
                  Search
                </button>
              </form>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              {loadingUsers ? (
                <div className="p-8 text-center text-xs text-slate-400 animate-pulse">Loading users list...</div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="p-4">User</th>
                      <th className="p-4">Role</th>
                      <th className="p-4">Status</th>
                      <th className="p-4">Joined</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {usersList.map((u) => (
                      <tr key={u.id} className="hover:bg-sky-50/40 transition-colors">
                        <td className="p-4 flex items-center gap-3">
                          {u.avatar_url ? (
                            <img src={u.avatar_url} alt="" className="w-8 h-8 rounded-full border border-sky-200" />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-sky-100 text-sky-700 font-bold flex items-center justify-center text-xs">
                              {u.name.charAt(0)}
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-slate-900">{u.name}</div>
                            <div className="text-[11px] text-slate-500">{u.email}</div>
                          </div>
                        </td>
                        <td className="p-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              u.role === 'admin' ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td className="p-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              u.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td className="p-4 text-slate-500">
                          {new Date(u.created_at * 1000).toLocaleDateString()}
                        </td>
                        <td className="p-4 text-right space-x-2">
                          {u.id !== user?.id ? (
                            <>
                              <button
                                onClick={() =>
                                  handleUpdateUser(u.id, u.role === 'admin' ? 'user' : 'admin', u.status)
                                }
                                className="px-2.5 py-1 bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-700 font-semibold rounded text-[11px] transition-colors"
                              >
                                {u.role === 'admin' ? 'Demote' : 'Make Admin'}
                              </button>

                              <button
                                onClick={() =>
                                  handleUpdateUser(u.id, u.role, u.status === 'active' ? 'banned' : 'active')
                                }
                                className={`px-2.5 py-1 font-semibold rounded text-[11px] transition-colors ${
                                  u.status === 'active'
                                    ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                    : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                }`}
                              >
                                {u.status === 'active' ? 'Ban' : 'Unban'}
                              </button>
                            </>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">You</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* NOTES TAB */}
        {activeTab === 'notes' && (
          <div className="space-y-6">
            <div className="flex items-center gap-2 bg-white p-1 rounded-xl border border-slate-200 self-start w-fit">
              {(['all', 'active', 'unpublished'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-all ${
                    statusFilter === s
                      ? 'bg-sky-500 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              {loadingNotes ? (
                <div className="p-8 text-center text-xs text-slate-400 animate-pulse">Loading notes list...</div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      <th className="p-4">Title & Excerpt</th>
                      <th className="p-4">Author</th>
                      <th className="p-4">Status</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                    {notesList.map((n) => (
                      <tr key={n.id} className="hover:bg-sky-50/40 transition-colors">
                        <td className="p-4 max-w-xs">
                          <Link to={`/n/${n.id}`} className="font-bold text-slate-900 hover:text-sky-600 line-clamp-1">
                            {n.title}
                          </Link>
                          <p className="text-[11px] text-slate-500 line-clamp-1">{n.excerpt}</p>
                        </td>
                        <td className="p-4">
                          <div className="font-semibold text-slate-800">{n.owner_name}</div>
                          <div className="text-[11px] text-slate-400">{n.owner_email}</div>
                        </td>
                        <td className="p-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              n.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {n.status}
                          </span>
                        </td>
                        <td className="p-4 text-right space-x-2">
                          <button
                            onClick={() =>
                              handleUpdateNoteStatus(n.id, n.status === 'active' ? 'unpublished' : 'active')
                            }
                            className="px-2.5 py-1 bg-slate-100 hover:bg-sky-50 text-slate-700 hover:text-sky-700 font-semibold rounded text-[11px] transition-colors"
                          >
                            {n.status === 'active' ? 'Unpublish' : 'Publish'}
                          </button>

                          <button
                            onClick={() => handleDeleteNote(n.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                            title="Delete note"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* STATS TAB */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            {loadingStats ? (
              <div className="p-8 text-center text-xs text-slate-400 animate-pulse">Loading stats...</div>
            ) : stats ? (
              <>
                {/* Metric Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                    <div className="text-xs text-slate-500 font-medium">Total Registered Users</div>
                    <div className="text-3xl font-extrabold text-slate-900">{stats.usersCount}</div>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                    <div className="text-xs text-slate-500 font-medium">Notes Created</div>
                    <div className="text-3xl font-extrabold text-slate-900">
                      {stats.notes.public + stats.notes.private}
                    </div>
                    <div className="text-[11px] text-sky-600 font-medium">
                      {stats.notes.public} Public / {stats.notes.private} Private
                    </div>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                    <div className="text-xs text-slate-500 font-medium">AI Calls Today</div>
                    <div className="text-3xl font-extrabold text-sky-600">{stats.aiUsage.todayCalls}</div>
                    <div className="text-[11px] text-slate-400">
                      {(stats.aiUsage.todayInputChars / 1000).toFixed(1)}k input / {(stats.aiUsage.todayOutputChars / 1000).toFixed(1)}k output chars
                    </div>
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-1">
                    <div className="text-xs text-slate-500 font-medium">AI Calls (7 Days)</div>
                    <div className="text-3xl font-extrabold text-slate-900">{stats.aiUsage.last7DaysCalls}</div>
                  </div>
                </div>

                {/* Top AI Users */}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                    <Activity className="w-4 h-4 text-sky-500" /> Top AI Power Users
                  </h3>

                  <div className="divide-y divide-slate-100">
                    {stats.topUsers.map((u, i) => (
                      <div key={u.id} className="py-3 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-slate-400 w-4">#{i + 1}</span>
                          <div>
                            <div className="font-bold text-slate-800">{u.name}</div>
                            <div className="text-[11px] text-slate-400">{u.email}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-extrabold text-sky-600">{u.total_calls} calls</div>
                          <div className="text-[11px] text-slate-400">{u.total_chars.toLocaleString()} chars processed</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        )}
      </main>
    </div>
  );
};
