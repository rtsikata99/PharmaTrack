import { useEffect, useState } from "react";
import { supabase } from "../../services/supabase";
import { Bell, CheckCircle2 } from "lucide-react";

function Notifications({ profile }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const { data, error: e } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", profile?.id)
        .order("created_at", { ascending: false });
      if (e) throw e;
      setItems(data || []);
    } catch (err) {
      setError(err.message || "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (profile?.id) load();
  }, [profile?.id]);

  async function markRead(id) {
    try {
      await supabase.from("notifications").update({ read: true }).eq("id", id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err) {
      setError(err.message || "Could not update notification.");
    }
  }

  async function markAllRead() {
    try {
      await supabase.from("notifications").update({ read: true }).eq("user_id", profile?.id).eq("read", false);
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      setError(err.message || "Could not update notifications.");
    }
  }

  return (
    <div className="px-8 py-8 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Notifications</h1>
          <p className="text-gray-500 text-sm">Your alerts and updates.</p>
        </div>
        <button onClick={markAllRead} className="text-sm text-[#0d7c78] hover:underline flex items-center gap-1">
          <CheckCircle2 size={14} /> Mark all read
        </button>
      </div>
      {error && <div className="alert-error mb-4">{error}</div>}
      {loading ? (
        <div className="h-40 flex items-center justify-center text-gray-400 text-sm">Loading...</div>
      ) : items.length === 0 ? (
        <div className="h-40 flex flex-col items-center justify-center text-gray-400 text-sm">
          <Bell size={40} className="mb-2 text-gray-300" />
          No notifications.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div
              key={n.id}
              className={`p-4 rounded-2xl border ${n.read ? "border-[#e2e8f0] bg-white" : "border-[#0ea5a0]/30 bg-[#0ea5a0]/5"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-gray-900">{n.title}</p>
                  <p className="text-xs text-gray-500 mt-1">{n.body}</p>
                  <p className="text-xs text-gray-400 mt-1">{new Date(n.created_at).toLocaleString()}</p>
                </div>
                {!n.read && (
                  <button onClick={() => markRead(n.id)} className="text-xs text-[#0d7c78] hover:underline flex-shrink-0">
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default Notifications;
