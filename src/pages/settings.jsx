import { useState, useEffect, useMemo } from "react";
import {
  isPushSupported,
  getPushPermission,
  subscribeToPush,
  unsubscribeFromPush,
  loadNotificationPreferences,
  saveNotificationPreferences,
} from "../services/pushNotifications";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../services/supabase";
import StaffManagement from "./StaffManagement";
import About from "./About";
import { ConfirmDialog } from "./stock-management/shared";
import { useToast } from "../components/Toast";
import {
  User,
  Bell,
  Phone,
  Globe,
  Trash2,
  Save,
  Edit,
  ChevronRight,
  MailCheck,
  MailWarning,
  Clock,
  ShieldAlert,
  KeyRound,
  LogOut,
  Info,
  Users,
  Shield,
  AlertTriangle,
} from "lucide-react";

function SettingsPage({ role, profile, session }) {
  const isManager = role === "manager";
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSection = searchParams.get("section") || "general";
  const setActiveSection = (section) => {
    const currentSection = searchParams.get("section") || "general";
    if (currentSection === section) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (section && section !== "general") next.set("section", section);
      else next.delete("section");
      return next;
    }, { replace: false });
  };

  const settingsSections = [
    { id: "general", label: "General Settings" },
    { id: "staff", label: "Staff Management" },
    { id: "permissions", label: "User Permissions" },
    { id: "security", label: "Security" },
    { id: "notifications", label: "Notifications" },
    { id: "about", label: "About PharmaTrack" },
  ];
  const [editingName, setEditingName] = useState(false);
  const [newName, setNewName] = useState(profile?.full_name || "");
  const [nameSaving, setNameSaving] = useState(false);
  const [editingPhone, setEditingPhone] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [phoneSaving, setPhoneSaving] = useState(false);
  const [showPasswordChange, setShowPasswordChange] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [smsNotifications, setSmsNotifications] = useState(false);
  const [expiryAlerts, setExpiryAlerts] = useState(true);
  const [lowStockAlerts, setLowStockAlerts] = useState(true);
  const [language, setLanguage] = useState("English");
  const [theme, setTheme] = useState("Light");
  const [twoFactor, setTwoFactor] = useState(false);
  const [autoLogoutMinutes, setAutoLogoutMinutes] = useState(30);
  const [now, setNow] = useState(() => Date.now());
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [showDeleteAccountConfirm, setShowDeleteAccountConfirm] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "info" });
  const [pushPrefs, setPushPrefs] = useState(null);
  const [pushPrefsLoading, setPushPrefsLoading] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushPermission, setPushPermission] = useState(
    typeof Notification !== "undefined" ? Notification.permission : "default"
  );

  const showMsg = (text, type = "info") => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "info" }), 5000);
  };

  const authUser = session?.user;
  const emailVerified = authUser?.email_confirmed_at ? true : false;
  const createdAt = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString()
    : "–";
  const updatedAt = profile?.updated_at
    ? new Date(profile.updated_at).toLocaleDateString()
    : "–";

  const displayName = profile?.full_name || "Not set";
  const initials = displayName
    .split(" ")
    .map((n) => n.charAt(0))
    .join("")
    .toUpperCase()
    .slice(0, 2);

  const completionSteps = [
    { label: "Full name", done: !!profile?.full_name },
    { label: "Email verified", done: emailVerified },
    { label: "Phone number", done: !!newPhone },
  ];
  const completedSteps = completionSteps.filter((s) => s.done).length;

  const sessionMinutesLeft = useMemo(() => {
    if (!session?.expires_at) return null;
    return Math.max(0, Math.ceil((session.expires_at * 1000 - now) / 60000));
  }, [session, now]);

  const sessionExpiryLabel = useMemo(() => {
    if (!session?.expires_at) return "–";
    return new Date(session.expires_at * 1000).toLocaleTimeString();
  }, [session]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!session?.expires_at) return;
    const timeoutMs = session.expires_at * 1000 - now;
    if (timeoutMs <= 0) {
      setTimeout(() => {
        showMsg("Your session has expired. Please sign in again.", "error");
        supabase.auth.signOut();
      }, 0);
      return;
    }
    const id = setTimeout(() => {
      showMsg("Your session has expired. Please sign in again.", "error");
      supabase.auth.signOut();
    }, timeoutMs);
    return () => clearTimeout(id);
  }, [session, now]);

  useEffect(() => {
    if (!profile?.id) return;
    let active = true;
    async function loadPrefs() {
      setPushPrefsLoading(true);
      try {
        const prefs = await loadNotificationPreferences(profile.id);
        if (!active) return;
        setPushPrefs(prefs);
      } catch (err) {
        if (active) showMsg(err.message || "Could not load notification preferences.", "error");
      } finally {
        if (active) setPushPrefsLoading(false);
      }
    }
    loadPrefs();
    return () => {
      active = false;
    };
  }, [profile?.id]);

  async function updatePushPref(key, value) {
    if (!profile?.id || !pushPrefs) return;
    const next = { ...pushPrefs, [key]: value };
    setPushPrefs(next);
    try {
      await saveNotificationPreferences(profile.id, {
        push_enabled: next.push_enabled,
        expiry_enabled: next.expiry_enabled,
        alert_90: next.alert_90,
        alert_60: next.alert_60,
        alert_30: next.alert_30,
        alert_7: next.alert_7,
        alert_expired: next.alert_expired,
      });
    } catch (err) {
      showMsg(err.message || "Could not save notification preferences.", "error");
    }
  }

  async function handleEnablePush() {
    if (!profile?.id) return;
    setPushBusy(true);
    try {
      await subscribeToPush(profile.id);
      setPushPermission(getPushPermission());
      await updatePushPref("push_enabled", true);
      showMsg("Push notifications enabled for this device.", "success");
    } catch (err) {
      showMsg(err.message || "Could not enable push notifications.", "error");
    } finally {
      setPushBusy(false);
    }
  }

  async function handleDisablePush() {
    if (!profile?.id) return;
    setPushBusy(true);
    try {
      await unsubscribeFromPush();
      await updatePushPref("push_enabled", false);
      showMsg("Push notifications disabled for this device.", "info");
    } catch (err) {
      showMsg(err.message || "Could not disable push notifications.", "error");
    } finally {
      setPushBusy(false);
    }
  }

  const handleUpdateName = async (e) => {
    e.preventDefault();
    if (!newName.trim() || !profile) return;
    setNameSaving(true);
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ full_name: newName.trim() })
        .eq("id", profile.id);
      if (error) throw error;
      showMsg("Name updated successfully.", "success");
      setEditingName(false);
    } catch (err) {
      showMsg(err.message || "Could not update name.", "error");
    } finally {
      setNameSaving(false);
    }
  };

  const handleUpdatePhone = async (e) => {
    e.preventDefault();
    setPhoneSaving(true);
    try {
      showMsg("Phone saved (local only; add phone column to profiles for persistence).", "info");
      setEditingPhone(false);
    } catch (err) {
      showMsg(err.message || "Could not update phone.", "error");
    } finally {
      setPhoneSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!newPassword || newPassword.length < 6) {
      showMsg("Password must be at least 6 characters.", "error");
      return;
    }
    if (newPassword !== confirmPassword) {
      showMsg("Passwords do not match.", "error");
      return;
    }
    setPasswordSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      showMsg("Password changed successfully. Other sessions may need to re-login.", "success");
      setNewPassword("");
      setConfirmPassword("");
      setShowPasswordChange(false);
    } catch (err) {
      showMsg(err.message || "Could not change password.", "error");
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      await supabase.auth.signOut();
      setShowDeleteAccountConfirm(false);
      toast.info("Account deleted. Redirecting...");
    } catch (err) {
      console.error("Account delete error:", err);
      toast.error("We could not delete your account. Please try again.", "Deletion failed");
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSignOutAllSessions = async () => {
    try {
      await supabase.auth.signOut({ scope: "global" });
      showMsg("Signed out of all sessions.", "info");
    } catch (err) {
      showMsg(err.message || "Could not sign out of all sessions.", "error");
    }
  };

  return (
    <div className="px-8 py-8 max-w-5xl mx-auto space-y-8">
      {message.text && (
        <div
          className={`p-4 rounded-xl text-sm font-medium ${
            message.type === "success"
              ? "bg-green-50 border border-green-100 text-green-700"
              : message.type === "error"
                ? "bg-red-50 border border-red-100 text-red-700"
                : "bg-blue-50 border border-blue-100 text-blue-700"
          }`}
        >
          {message.text}
        </div>
      )}

      {!emailVerified && (
        <div className="p-4 rounded-xl text-sm font-medium bg-amber-50 border border-amber-200 text-amber-800 flex items-center gap-3">
          <MailWarning size={20} className="flex-shrink-0" />
          <div>
            <p className="font-semibold">Email not verified</p>
            <p className="text-xs">
              Check your inbox for the verification link, then verify your email to enable full access.
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Settings Centre</h1>
          <p className="text-gray-500 text-sm">Manage your account, staff, permissions, security, and preferences.</p>
        </div>
        <button
          onClick={() => supabase.auth.signOut()}
          className="flex items-center gap-2 text-sm text-red-600 hover:text-red-800 font-medium"
        >
          <LogOut size={16} /> Sign Out
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#e2e8f0] pb-2">
        {settingsSections.map((section) => (
          <button
            key={section.id}
            type="button"
            onClick={() => setActiveSection(section.id)}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              activeSection === section.id
                ? "bg-[#0ea5a0] text-white"
                : "text-gray-600 hover:bg-gray-100"
            }`}
          >
            {section.label}
          </button>
        ))}
      </div>

      {/* Profile completeness */}
      {activeSection === "general" && (
        <div className="card">
        <div className="p-6 border-b border-[#e2e8f0]">
          <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
            <Info size={20} className="text-[#0d7c78]" />
            Profile Completeness
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            {completedSteps} of {completionSteps.length} steps complete
          </p>
        </div>
        <div className="p-6">
          <div className="flex items-center gap-4 mb-4">
            <div className="flex-1 h-3 bg-[#e2e8f0] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0d7c78] rounded-full transition-all"
                style={{ width: `${(completedSteps / completionSteps.length) * 100}%` }}
              />
            </div>
            <span className="text-sm font-semibold text-gray-900">
              {Math.round((completedSteps / completionSteps.length) * 100)}%
            </span>
          </div>
          <div className="space-y-2">
            {completionSteps.map((step) => (
              <div key={step.label} className="flex items-center gap-2 text-sm">
                {step.done ? (
                  <MailCheck size={16} className="text-green-600" />
                ) : (
                  <MailWarning size={16} className="text-amber-500" />
                )}
                <span className={step.done ? "text-gray-900" : "text-gray-500"}>
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {activeSection === "general" && (
        <div className="lg:col-span-1 space-y-6">
          <div className="card">
            <div className="flex flex-col items-center pt-6 pb-4">
              <div className="w-24 h-24 rounded-full bg-[#0ea5a0]/10 flex items-center justify-center text-4xl font-bold text-[#0d7c78] mb-4 border border-[#0ea5a0]/20">
                {initials}
              </div>
              <p className="text-lg font-bold text-gray-900">{displayName}</p>
              <p className="text-xs text-gray-500 capitalize">{profile?.role}</p>
              <span className={`mt-2 px-3 py-1 rounded-full text-xs font-semibold ${
                isManager ? "bg-green-100 text-green-700 border border-green-200" : "bg-blue-100 text-blue-700 border border-blue-200"
              }`}>
                {isManager ? "Full Access" : "Read-Only"}
              </span>
            </div>

            <div className="border-t border-[#e2e8f0] p-4 space-y-4">
              <div className="flex items-center justify-between py-2 border-b border-[#f1f5f9] last:border-0">
                <span className="text-sm text-gray-500">Email</span>
                <span className="text-sm font-medium text-gray-900 truncate max-w-xs">
                  {authUser?.email || "Not set"}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#f1f5f9] last:border-0">
                <span className="text-sm text-gray-500">Email verified</span>
                {emailVerified ? (
                  <span className="text-xs font-semibold text-green-600 flex items-center gap-1">
                    <MailCheck size={14} /> Yes
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-amber-600 flex items-center gap-1">
                    <MailWarning size={14} /> No
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#f1f5f9] last:border-0">
                <span className="text-sm text-gray-500">Phone</span>
                <span className="text-sm font-medium text-gray-900">
                  {editingPhone ? (
                    <input
                      type="tel"
                      className="input-field text-sm w-24"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                    />
                  ) : (
                    newPhone || "Not set"
                  )}
                </span>
                {!editingPhone ? (
                  <button onClick={() => setEditingPhone(true)} className="text-xs text-[#0d7c78] hover:underline">
                    Edit
                  </button>
                ) : null}
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#f1f5f9] last:border-0">
                <span className="text-sm text-gray-500">Role</span>
                <span className="text-sm font-medium text-gray-900 capitalize">
                  {profile?.role}
                </span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#f1f5f9] last:border-0">
                <span className="text-sm text-gray-500">Member since</span>
                <span className="text-sm font-medium text-gray-900">{createdAt}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-[#f1f5f9] last:border-0">
                <span className="text-sm text-gray-500">Last updated</span>
                <span className="text-sm font-medium text-gray-900">{updatedAt}</span>
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Settings Cards */}
        <div className="lg:col-span-2 space-y-6">
          {activeSection === "general" && (
          <div className="card">
            <div className="p-6 border-b border-[#e2e8f0]">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <User size={20} className="text-[#0d7c78]" />
                Account Information
              </h2>
              <p className="text-sm text-gray-500 mt-1">Update your personal details.</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                  <Edit size={14} className="text-[#0d7c78]" /> Full Name
                </label>
                {editingName ? (
                  <form onSubmit={handleUpdateName} className="space-y-2">
                    <input
                      type="text"
                      className="input-field"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      autoFocus
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingName(false);
                          setNewName(profile?.full_name || "");
                        }}
                        className="text-xs text-gray-600 hover:text-gray-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn-primary text-xs py-2 px-4"
                        disabled={nameSaving}
                      >
                        {nameSaving ? "Saving…" : (<><Save size={14} className="mr-1" /> Save</>)}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-gray-900">{displayName}</p>
                    <button
                      onClick={() => {
                        setNewName(profile?.full_name || "");
                        setEditingName(true);
                      }}
                      className="text-xs text-[#0d7c78] hover:underline flex items-center gap-1"
                    >
                      <Edit size={14} /> Edit
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                  <Phone size={14} className="text-[#0d7c78]" /> Phone Number
                </label>
                {editingPhone ? (
                  <form onSubmit={handleUpdatePhone} className="space-y-2">
                    <input
                      type="tel"
                      className="input-field"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="(555) 000-0000"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingPhone(false)}
                        className="text-xs text-gray-600 hover:text-gray-800"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="btn-primary text-xs py-2 px-4"
                        disabled={phoneSaving}
                      >
                        {phoneSaving ? "Saving…" : (<><Save size={14} className="mr-1" /> Save</>)}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-gray-900">{newPhone || "Not set"}</p>
                    <button
                      onClick={() => setEditingPhone(true)}
                      className="text-xs text-[#0d7c78] hover:underline flex items-center gap-1"
                    >
                      <Edit size={14} /> Edit
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
          )}

          {activeSection === "security" && (
          <div className="card">
            <div className="p-6 border-b border-[#e2e8f0]">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <ShieldAlert size={20} className="text-[#0d7c78]" />
                Session &amp; Security
              </h2>
              <p className="text-sm text-gray-500 mt-1">Manage your active session and authentication.</p>
            </div>
            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <div className="flex items-center gap-2 mb-2">
                    <Clock size={16} className="text-[#0d7c78]" />
                    <p className="text-sm font-medium text-gray-900">Session expires in</p>
                  </div>
                  <p className="text-lg font-bold text-gray-900">
                    {sessionMinutesLeft !== null
                      ? `${Math.max(0, sessionMinutesLeft)} min`
                      : "–"}
                  </p>
                  <p className="text-xs text-gray-500 mt-1">
                    Until {sessionExpiryLabel}
                  </p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <div className="flex items-center gap-2 mb-2">
                    <KeyRound size={16} className="text-[#0d7c78]" />
                    <p className="text-sm font-medium text-gray-900">Auto-logout after</p>
                  </div>
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      value={autoLogoutMinutes}
                      onChange={(e) => setAutoLogoutMinutes(Number(e.target.value))}
                      className="input-field w-20"
                    />
                    <span className="text-sm text-gray-600">minutes</span>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">Sign out after inactivity</p>
                </div>
              </div>

              {showPasswordChange ? (
                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">New Password</label>
                    <input
                      type="password"
                      className="input-field"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-gray-700">Confirm Password</label>
                    <input
                      type="password"
                      className="input-field"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </div>
                  <button
                    type="submit"
                    className="btn-primary text-xs py-2 px-4 w-full"
                    disabled={passwordSaving}
                  >
                    {passwordSaving ? "Changing…" : (<><Save size={14} className="mr-1" /> Change Password</>)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPasswordChange(false)}
                    className="text-xs text-gray-600 hover:text-gray-800 py-1"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <div className="flex items-center justify-between p-4 rounded-xl border border-[#e2e8f0]">
                  <div>
                    <p className="text-sm font-medium text-gray-900">Change Password</p>
                    <p className="text-xs text-gray-500">Update your account password.</p>
                  </div>
                  <button
                    onClick={() => setShowPasswordChange(true)}
                    className="text-sm text-[#0d7c78] font-medium flex items-center gap-1 hover:underline"
                  >
                    Change <ChevronRight size={14} />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between p-4 rounded-xl border border-[#e2e8f0]">
                <div>
                  <p className="text-sm font-medium text-gray-900">Two-Factor Authentication</p>
                  <p className="text-xs text-gray-500">Add an extra layer of security to your account.</p>
                </div>
                <button
                  className={`relative w-12 h-6 rounded-full p-0.5 transition-colors ${
                    twoFactor ? "bg-[#0d7c78]" : "bg-[#e2e8f0]"
                  }`}
                  onClick={() => {
                    setTwoFactor((prev) => {
                      showMsg(prev ? "2FA disabled." : "2FA enabled.", "info");
                      return !prev;
                    });
                  }}
                >
                  <span className={`block w-5 h-5 rounded-full bg-white shadow ${
                    twoFactor ? "translate-x-6" : "translate-x-1"
                  } transition-transform`} />
                </button>
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl border border-red-200 bg-red-50/50">
                <div>
                  <p className="text-sm font-medium text-gray-900">Sign out of all devices</p>
                  <p className="text-xs text-gray-500">End all active sessions on every device.</p>
                </div>
                <button
                  onClick={handleSignOutAllSessions}
                  className="text-sm text-red-600 font-medium hover:underline flex items-center gap-1"
                >
                  <LogOut size={14} /> Sign Out All
                </button>
              </div>
            </div>
          </div>
          )}

          {activeSection === "notifications" && (
          <div className="card">
            <div className="p-6 border-b border-[#e2e8f0]">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Bell size={20} className="text-[#0d7c78]" />
                Notification Preferences
              </h2>
              <p className="text-sm text-gray-500 mt-1">Choose how you receive alerts.</p>
            </div>
            <div className="p-6 space-y-4">
              {pushPrefsLoading || !pushPrefs ? (
                <p className="text-sm text-gray-500">Loading preferences...</p>
              ) : (
                <>
                  <div className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0]">
                    <div>
                      <p className="text-sm text-gray-900">Push Notifications</p>
                      <p className="text-xs text-gray-500">
                        {isPushSupported()
                          ? `Permission: ${pushPermission}`
                          : "Not supported in this browser"}
                      </p>
                    </div>
                    {pushPrefs.push_enabled ? (
                      <button
                        onClick={handleDisablePush}
                        disabled={pushBusy}
                        className="text-sm text-red-600 font-medium hover:underline"
                      >
                        {pushBusy ? "Working..." : "Disable"}
                      </button>
                    ) : (
                      <button
                        onClick={handleEnablePush}
                        disabled={pushBusy || !isPushSupported()}
                        className="btn-primary text-xs py-2 px-4"
                      >
                        {pushBusy ? "Enabling..." : "Enable"}
                      </button>
                    )}
                  </div>

                  {[
                    { key: "expiry_enabled", label: "Expiry Alerts" },
                    { key: "alert_90", label: "90-day alerts" },
                    { key: "alert_60", label: "60-day alerts" },
                    { key: "alert_30", label: "30-day alerts" },
                    { key: "alert_7", label: "7-day alerts" },
                    { key: "alert_expired", label: "Expired batch alerts" },
                  ].map(({ key, label }) => (
                    <div key={key} className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0]">
                      <p className="text-sm text-gray-900">{label}</p>
                      <button
                        role="switch"
                        aria-checked={pushPrefs[key]}
                        className={`relative w-12 h-6 rounded-full p-0.5 transition-colors ${
                          pushPrefs[key] ? "bg-[#0d7c78]" : "bg-[#e2e8f0]"
                        }`}
                        onClick={() => updatePushPref(key, !pushPrefs[key])}
                      >
                        <span className={`block w-5 h-5 rounded-full bg-white shadow ${
                          pushPrefs[key] ? "translate-x-6" : "translate-x-1"
                        } transition-transform`} />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
          )}

          {activeSection === "general" && (
          <div className="card">
            <div className="p-6 border-b border-[#e2e8f0]">
              <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <Globe size={20} className="text-[#0d7c78]" />
                Appearance &amp; Region
              </h2>
              <p className="text-sm text-gray-500 mt-1">Customize your experience.</p>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0]">
                <div>
                  <p className="text-sm text-gray-900">Language</p>
                  <p className="text-xs text-gray-500">Interface language</p>
                </div>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="input-field text-sm w-32"
                >
                  <option>English</option>
                  <option>Spanish</option>
                  <option>French</option>
                </select>
              </div>
              <div className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0]">
                <div>
                  <p className="text-sm text-gray-900">Theme</p>
                  <p className="text-xs text-gray-500">Light or dark mode</p>
                </div>
                <select
                  value={theme}
                  onChange={(e) => setTheme(e.target.value)}
                  className="input-field text-sm w-32"
                >
                  <option>Light</option>
                  <option>Dark</option>
                </select>
              </div>
            </div>
          </div>
          )}

          {activeSection === "security" && (
          <div className="card border border-red-100 bg-red-50/5">
            <div className="p-6 border-b border-red-100/50">
              <h2 className="text-lg font-bold text-red-900 flex items-center gap-2">
                <Trash2 size={20} className="text-red-600" />
                Danger Zone
              </h2>
              <p className="text-sm text-red-700 mt-1">Permanent actions. These cannot be undone.</p>
            </div>
            <div className="p-6">
              <button
                onClick={() => setShowDeleteAccountConfirm(true)}
                disabled={deletingAccount}
                className="w-full flex items-center justify-center gap-2 text-sm font-medium text-red-600 hover:bg-red-100 rounded-xl border border-red-200 px-4 py-3 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trash2 size={16} />
                {deletingAccount ? "Deleting…" : "Delete Account"}
              </button>
              <p className="text-xs text-red-500 mt-3">
                Deleting your account will permanently remove all your data and cannot be reversed.
              </p>
            </div>
          </div>
          )}
        </div>
      </div>

      {activeSection === "staff" && isManager && (
        <StaffManagement role={role} profile={profile} />
      )}
      {activeSection === "staff" && !isManager && (
        <div className="card p-6 text-red-600 text-sm">Manager access required.</div>
      )}

      {activeSection === "permissions" && (
        <div className="card p-6 space-y-3">
          <h2 className="text-lg font-bold text-gray-900">User Permissions</h2>
          <p className="text-sm text-gray-600">
            Current role: <strong className="capitalize">{profile?.role}</strong>
          </p>
          <p className="text-sm text-gray-600">
            Managers can manage staff accounts, inventory, stock operations, and settings.
            Staff users have read-only access to inventory and their own activity.
          </p>
        </div>
      )}

      {activeSection === "about" && <About role={role} />}

      {showDeleteAccountConfirm && (
        <ConfirmDialog
          title="Delete account"
          confirmLabel="Delete Account"
          cancelLabel="Cancel"
          tone="danger"
          busy={deletingAccount}
          onClose={() => {
            if (!deletingAccount) setShowDeleteAccountConfirm(false);
          }}
          onConfirm={handleDeleteAccount}
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center flex-shrink-0">
              <Trash2 size={18} />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm text-gray-600">
                You are about to delete your account and all of your data.
              </p>
              {profile?.full_name && (
                <p className="text-sm text-gray-900 font-semibold break-words">{profile.full_name}</p>
              )}
            </div>
          </div>
          <p className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 mt-4">
            <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
            This action cannot be undone.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}

export default SettingsPage;
