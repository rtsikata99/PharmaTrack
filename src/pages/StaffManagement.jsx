import { useEffect, useState } from "react";
import { supabase } from "../services/supabase";
import { manageStaffAccount } from "../services/staffAccounts";
import { ConfirmModal } from "../components/ConfirmModal";
import {
  Users,
  UserPlus,
  ShieldCheck,
  Mail,
  Edit2,
  KeyRound,
  Power,
  PowerOff,
  CheckCircle2,
  XCircle,
  Eye,
  Activity,
} from "lucide-react";

function StaffManagement({ role, profile }) {
  const isManager = role === "manager";
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  
  const [password, setPassword] = useState("");

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editUsername, setEditUsername] = useState("");
  const [viewingStaff, setViewingStaff] = useState(null);
  const [pendingToggle, setPendingToggle] = useState(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const { data, error: loadError } = await supabase
        .from("profiles")
        .select("id, full_name, role, username, email, is_active, created_at, avatar_url")
        .order("created_at", { ascending: false });

      if (loadError) throw loadError;
      setRows((data || []).filter((row) => row.role === "staff"));
    } catch (err) {
      setError(err.message || "Could not load staff accounts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isManager) {
      load();
    } else {
      setLoading(false);
    }
  }, [isManager]);

  function showSuccess(message) {
    setSuccess(message);
    setTimeout(() => setSuccess(""), 4000);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");

    if (!fullName.trim()) {
      setError("Full name is required.");
      setSaving(false);
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username.trim())) {
      setError("Username must be 3 to 30 characters and use only letters, numbers, dots, underscores, or hyphens.");
      setSaving(false);
      return;
    }
    

    try {
      const result = await manageStaffAccount("create", {
        fullName: fullName.trim(),
        username: username.trim().toLowerCase(),
        password: password.trim() || undefined,
      });

      setFullName("");
      setUsername("");
      setPassword("");
      if (result.temporaryPassword) {
        setSuccess(
          `${result.message || "Staff account created."} Temporary password: ${result.temporaryPassword}`
        );
      } else {
        showSuccess(result.message || "Staff account created.");
      }
      await load();
    } catch (err) {
      setError(err.message || "Could not create the staff account.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(row) {
    setEditingId(row.id);
    setEditName(row.full_name || "");
    setEditUsername(row.username || "");
    setError("");
    setSuccess("");
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName("");
    setEditUsername("");
  }

  async function saveEdit(id) {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const result = await manageStaffAccount("update", {
        userId: id,
        fullName: editName.trim(),
        username: editUsername.trim().toLowerCase(),
      });
      cancelEdit();
      showSuccess(result.message || "Staff account updated.");
      await load();
    } catch (err) {
      setError(err.message || "Could not update the staff account.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(row) {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const action = row.is_active ? "deactivate" : "reactivate";
      const result = await manageStaffAccount(action, { userId: row.id });
      showSuccess(result.message || "Staff account updated.");
      await load();
    } catch (err) {
      setError(err.message || "Could not update the staff account.");
    } finally {
      setSaving(false);
      setPendingToggle(null);
    }
  }

  async function resetPassword(row) {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const result = await manageStaffAccount("reset-password", {
        userId: row.id,
      });
      if (result.temporaryPassword) {
        setSuccess(
          `${result.message || "Password reset successfully."} Temporary password: ${result.temporaryPassword}`
        );
      } else {
        showSuccess(result.message || "Password reset successfully.");
      }
    } catch (err) {
      setError(err.message || "Could not reset the password.");
    } finally {
      setSaving(false);
    }
  }

  if (!isManager) {
    return (
      <div className="px-8 py-8 max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Staff Management</h1>
        <p className="text-red-600 text-sm">Manager access required.</p>
      </div>
    );
  }

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Users size={24} className="text-[#0d7c78]" />
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Staff Management</h1>
          <p className="text-gray-500 text-sm">
            Create, update, deactivate, and reset staff accounts.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
            Total Staff
          </p>
          <p className="text-3xl font-bold text-gray-900">{rows.length}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
            Active Staff
          </p>
          <p className="text-3xl font-bold text-green-700">
            {rows.filter((row) => row.is_active !== false).length}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
            Deactivated Staff
          </p>
          <p className="text-3xl font-bold text-red-700">
            {rows.filter((row) => row.is_active === false).length}
          </p>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {success && <div className="alert-success">{success}</div>}

      <div className="card p-6">
        <div className="flex items-center gap-2 mb-4">
          <UserPlus size={20} className="text-[#0d7c78]" />
          <h2 className="text-lg font-bold text-gray-900">Create Staff Account</h2>
        </div>
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
              Full Name
            </label>
            <input
              type="text"
              className="input-field"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
              Username
            </label>
            <input
              type="text"
              className="input-field"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
              Temporary Password (optional)
            </label>
            <input
              type="password"
              className="input-field"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank to send setup email"
            />
          </div>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Creating..." : "Create Staff"}
          </button>
        </form>
        <p className="text-xs text-gray-500 mt-3">
          New accounts are created with the staff role. Managers cannot be created here.
        </p>
      </div>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Username</th>
              <th>Status</th>
              <th>Joined</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="5" className="text-center text-gray-400 py-8">
                  Loading...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan="5" className="text-center text-gray-400 py-8">
                  No staff accounts found.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    {editingId === row.id ? (
                      <input
                        type="text"
                        className="input-field"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                      />
                    ) : (
                      row.full_name || "Unnamed"
                    )}
                  </td>
                  <td>
                    {editingId === row.id ? (
                      <>
                        <input
                          type="text"
                          className="input-field"
                          value={editUsername}
                          onChange={(e) => setEditUsername(e.target.value)}
                        />
                      </>
                    ) : (
                      row.username || row.email || "-"
                    )}
                  </td>
                  <td>
                    {row.is_active === false ? (
                      <span className="badge badge-warning flex items-center gap-1">
                        <XCircle size={12} /> Inactive
                      </span>
                    ) : (
                      <span className="badge badge-success flex items-center gap-1">
                        <CheckCircle2 size={12} /> Active
                      </span>
                    )}
                  </td>
                  <td>
                    {row.created_at
                      ? new Date(row.created_at).toLocaleDateString()
                      : "-"}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      {editingId === row.id ? (
                        <>
                          <button
                            type="button"
                            className="btn-primary text-xs py-1 px-2"
                            disabled={saving}
                            onClick={() => saveEdit(row.id)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn-ghost text-xs py-1 px-2"
                            disabled={saving}
                            onClick={cancelEdit}
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn-ghost text-xs py-1 px-2 flex items-center gap-1"
                            disabled={saving}
                            onClick={() => setViewingStaff(row)}
                          >
                            <Eye size={12} /> View
                          </button>
                          <button
                            type="button"
                            className="btn-ghost text-xs py-1 px-2 flex items-center gap-1"
                            disabled={saving}
                            onClick={() => startEdit(row)}
                          >
                            <Edit2 size={12} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn-ghost text-xs py-1 px-2 flex items-center gap-1"
                            disabled={saving}
                            onClick={() => resetPassword(row)}
                          >
                            <KeyRound size={12} /> Reset
                          </button>
                          <button
                            type="button"
                            className={`text-xs py-1 px-2 rounded flex items-center gap-1 ${
                              row.is_active === false
                                ? "bg-green-100 text-green-700 hover:bg-green-200"
                                : "bg-red-100 text-red-700 hover:bg-red-200"
                            }`}
                            disabled={saving || row.id === profile?.id}
                            onClick={() => setPendingToggle(row)}
                          >
                            {row.is_active === false ? (
                              <>
                                <Power size={12} /> Activate
                              </>
                            ) : (
                              <>
                                <PowerOff size={12} /> Deactivate
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {viewingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">Staff Details</h2>
              <button
                type="button"
                className="text-gray-400 hover:text-gray-600"
                onClick={() => setViewingStaff(null)}
              >
                <XCircle size={20} />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Full Name</span>
                <span className="font-medium text-gray-900 text-right">
                  {viewingStaff.full_name || "Unnamed"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Username</span>
                <span className="font-medium text-gray-900 text-right">
                  {viewingStaff.username || viewingStaff.email || "-"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Role</span>
                <span className="font-medium text-gray-900 capitalize">
                  {viewingStaff.role || "staff"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Status</span>
                <span className="font-medium text-gray-900">
                  {viewingStaff.is_active === false ? "Inactive" : "Active"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Joined</span>
                <span className="font-medium text-gray-900">
                  {viewingStaff.created_at
                    ? new Date(viewingStaff.created_at).toLocaleString()
                    : "-"}
                </span>
              </div>
            </div>
            <button
              type="button"
              className="btn-primary w-full"
              onClick={() => setViewingStaff(null)}
            >
              Close
            </button>
          </div>
        </div>
      )}

      {pendingToggle && (
        <ConfirmModal
          title={pendingToggle.is_active === false ? "Reactivate staff account" : "Deactivate staff account"}
          description={
            pendingToggle.is_active === false
              ? "This staff member will be able to sign in again."
              : "This staff member will no longer be able to sign in."
          }
          itemName={
            [pendingToggle.full_name, pendingToggle.username || pendingToggle.email]
              .filter(Boolean)
              .join(" · ") || "This staff account"
          }
          warning={
            pendingToggle.is_active === false
              ? null
              : "You can reactivate this account later."
          }
          type={pendingToggle.is_active === false ? "general" : "warning"}
          confirmLabel={pendingToggle.is_active === false ? "Activate" : "Deactivate"}
          cancelLabel="Cancel"
          loading={saving}
          onCancel={() => {
            if (!saving) setPendingToggle(null);
          }}
          onConfirm={() => toggleActive(pendingToggle)}
        />
      )}

      <p className="text-xs text-gray-400 flex items-center gap-1">
        <ShieldCheck size={12} />
        Account creation, email changes, password resets, and activation are handled securely.
      </p>
    </div>
  );
}

export default StaffManagement;
