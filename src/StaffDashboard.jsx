import { useEffect, useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "./services/supabase";
import { copyrightText, APP_VERSION_LABEL } from "./brand";
import {
  LayoutDashboard,
  Pill,
  Package,
  CalendarClock,
  Truck,
  Bell,
  AlertTriangle,
  Menu,
  LogOut,
  X,
  Edit3,
  Settings as SettingsIcon,
  User,
  Save,
  Trash2,
  ChevronDown,
  Mail,
  ShieldCheck,
  CheckCircle2,
  Camera,
  ClipboardList,
  Activity,
} from "lucide-react";

import Inventory from "./pages/inventory";
import StockManagement from "./pages/stock-management";
import ExpiryTracking from "./pages/expiry-tracking";
import Suppliers from "./pages/suppliers";
import IssueDispense from "./pages/stock-management/IssueDispense";
import MyActivity from "./pages/staff/MyActivity";
import Notifications from "./pages/staff/Notifications";
import About from "./pages/About";

function StaffHome({ profile, session, onNavigate }) {
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: pData, error: pErr } = await supabase
          .from("products")
          .select("*")
          .order("generic_name");
        if (pErr) throw pErr;
        const { data: bData, error: bErr } = await supabase
          .from("product_batches")
          .select("*");
        if (bErr) throw bErr;
        const { data: mData, error: mErr } = await supabase
          .from("stock_movements")
          .select("*")
          .eq("created_by", profile?.id)
          .order("created_at", { ascending: false })
          .limit(8);
        if (mErr) throw mErr;
        if (!active) return;
        setProducts(pData || []);
        setBatches(bData || []);
        setMovements(mData || []);
      } catch (err) {
        if (!active) return;
        setError(err.message || "Could not load dashboard data.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [profile?.id]);

  const isExpired = (d) => {
    if (!d) return false;
    return new Date(d + "T00:00:00") < new Date(new Date().toDateString());
  };

  const totalStock = batches
    .filter((b) => !isExpired(b.expiry_date))
    .reduce((t, b) => t + Number(b.quantity_on_hand || 0), 0);

  const lowStock = products.filter((p) => {
    const stock = batches
      .filter((b) => b.product_id === p.id && !isExpired(b.expiry_date))
      .reduce((t, b) => t + Number(b.quantity_on_hand || 0), 0);
    return stock > 0 && stock <= Number(p.reorder_level || 0);
  }).length;

  const today = new Date().toDateString();
  const issuedToday = movements.filter(
    (m) => m.movement_type === "dispensed" && new Date(m.created_at).toDateString() === today
  );
  const unitsIssuedToday = issuedToday.reduce((t, m) => t + Number(m.quantity || 0), 0);

  const displayName = profile?.full_name || "Staff";

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#0d7c78] mb-2">
          Staff Operations
        </p>
        <h1 className="text-3xl font-bold text-gray-900 tracking-tight">
          Welcome, {displayName}
        </h1>
        <p className="text-gray-500 text-sm mt-1">
          {new Date().toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
        </p>
      </div>

      {error && <div className="alert-error mx-6 mt-4">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
        {[
          { title: "Dispensing Today", value: loading ? "–" : issuedToday.length, subtitle: "Transactions", icon: ClipboardList, color: "text-[#0ea5a0] bg-[#0ea5a0]/10" },
          { title: "Units Issued Today", value: loading ? "–" : unitsIssuedToday.toLocaleString(), subtitle: "Units", icon: Package, color: "text-blue-600 bg-blue-50" },
          { title: "Low-Stock Medicines", value: loading ? "–" : lowStock.toLocaleString(), subtitle: "Need attention", icon: AlertTriangle, color: "text-red-600 bg-red-50" },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.title} className="stat-card">
              <div className="flex items-center justify-between mb-6">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">{stat.title}</span>
                <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-md ${stat.color}`}>
                  <Icon size={22} />
                </div>
              </div>
              <h2 className="text-3xl font-bold text-gray-900 mb-1">{stat.value}</h2>
              <p className="text-xs text-gray-500">{stat.subtitle}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="card-hover lg:col-span-2">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="text-lg font-bold text-gray-900">Recent Activity</h3>
              <p className="text-sm text-gray-500">Your recent transactions</p>
            </div>
          </div>
          {loading ? (
            <div className="h-40 flex items-center justify-center text-gray-400 text-sm">Loading...</div>
          ) : movements.length === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center text-gray-400 text-sm">
              <Activity size={40} className="mb-2 text-gray-300" />
              No transactions recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-gray-500 uppercase border-b">
                    <th className="py-2 pr-4">Medicine</th>
                    <th className="py-2 pr-4">Type</th>
                    <th className="py-2 pr-4">Qty</th>
                    <th className="py-2 pr-4">Reference</th>
                    <th className="py-2">When</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 text-gray-900">{(() => { const b = batches.find(x => x.id === m.batch_id); const p = b ? products.find(x => x.id === b.product_id) : null; return p ? `${p.generic_name} ${p.strength || ""}`.trim() : (m.batch_id || "-"); })()}</td>
                      <td className="py-2 pr-4 capitalize">{m.movement_type}</td>
                      <td className="py-2 pr-4">{m.quantity}</td>
                      <td className="py-2 pr-4">{m.reference_number || "-"}</td>
                      <td className="py-2 text-gray-500">{new Date(m.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card-hover">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Quick Actions</h3>
          <div className="space-y-3">
            {[
              { label: "Dispense Medicine", page: "Dispensing / Issue Stock" },
              { label: "Search Medicine", page: "Drug Inventory" },
              { label: "Check Batch Availability", page: "Drug Inventory" },
              { label: "Record Stock Return", page: "Stock Management" },
              { label: "Report Discrepancy", page: "Stock Management" },
            ].map((a) => (
              <button
                key={a.label}
                onClick={() => onNavigate && onNavigate(a.page)}
                className="w-full text-left px-4 py-3 rounded-xl border border-[#e2e8f0] hover:bg-[#f8fafc] text-sm font-medium text-gray-800"
              >
                {a.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400 mt-4">Use the sidebar to open each workspace.</p>
        </section>
      </div>
    </div>
  );
}

function StaffDashboard({ profile, setProfile, session }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const activePage = searchParams.get("view") || "Dashboard";
  const setActivePage = (page) => {
    const currentPage = searchParams.get("view") || "Dashboard";
    if (currentPage === page) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (page && page !== "Dashboard") next.set("view", page);
      else next.delete("view");
      return next;
    }, { replace: false });
  };
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileRef = useRef(null);

  const displayName = profile?.full_name || "Staff";
  const roleLabel = "Staff";
  const userEmail = session?.user?.email || "";

  useEffect(() => {
    function handleClickOutside(e) {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const menuItems = [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "Drug Inventory", icon: Pill },
    { name: "Dispensing / Issue Stock", icon: Package },
    { name: "Stock Management", icon: ClipboardList },
    { name: "Expiry Tracking", icon: CalendarClock },
    { name: "Suppliers", icon: Truck },
    { name: "My Activity", icon: Activity },
    { name: "Notifications", icon: Bell },
    { name: "My Profile", icon: User },
    { name: "About", icon: ShieldCheck },
  ];

  function renderPageContent() {
    if (activePage === "Drug Inventory") return <Inventory role="staff" />;
    if (activePage === "Dispensing / Issue Stock") return <IssueDispense onBack={() => setActivePage("Dashboard")} />;
    if (activePage === "Stock Management") return <StockManagement role="staff" onNavigateToInventory={() => setActivePage("Drug Inventory")} />;
    if (activePage === "Expiry Tracking") return <ExpiryTracking role="staff" />;
    if (activePage === "Suppliers") return <Suppliers role="staff" />;
    if (activePage === "My Activity") return <MyActivity profile={profile} session={session} />;
    if (activePage === "Notifications") return <Notifications profile={profile} session={session} />;
    if (activePage === "About") {
      return <About role="staff" />;
    }
    if (activePage === "My Profile") {
      return (
        <div className="px-8 py-8 max-w-3xl mx-auto">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">My Profile</h1>
          <div className="card p-6 space-y-3">
            <p><strong>Name:</strong> {displayName}</p>
            <p><strong>Email:</strong> {userEmail || "Not available"}</p>
            <p><strong>Role:</strong> Staff</p>
            <button
              onClick={() => supabase.auth.signOut()}
              className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg text-sm"
            >
              Sign Out
            </button>
          </div>
        </div>
      );
    }
    return <StaffHome profile={profile} session={session} onNavigate={setActivePage} />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="flex h-screen overflow-hidden">
        <aside className="bg-[#0e2a47] text-white w-72 flex-shrink-0 flex-col hidden lg:flex h-screen max-h-screen overflow-hidden">
          <div className="flex items-center gap-3 px-6 py-6 mb-4 border-b border-white/10 pb-4 flex-shrink-0">
            <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5a0] via-[#0d7c78] to-[#0e2a47] rounded-2xl flex items-center justify-center shadow-lg">
              <Pill size={26} className="text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white">PharmaTrack</h2>
              <span className="text-xs opacity-60 uppercase tracking-wider">Staff Portal</span>
            </div>
          </div>
          <div className="px-4 mb-4 flex-1 min-h-0 overflow-y-auto sidebar-nav">
            <div className="text-[10px] uppercase tracking-widest text-gray-400 font-semibold mb-3 px-2">Main Menu</div>
            <nav className="space-y-1 pr-1">
              {menuItems.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.name;
                return (
                  <div
                    key={item.name}
                    onClick={() => setActivePage(item.name)}
                    className={`sidebar-item ${isActive ? "sidebar-item.active" : ""}`}
                    role="button"
                    tabIndex={0}
                  >
                    <Icon size={18} className="flex-shrink-0" />
                    <span className="truncate">{item.name}</span>
                  </div>
                );
              })}
            </nav>
          </div>
          <div className="mt-auto px-6 py-6 border-t border-white/10 flex-shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 bg-gradient-to-br from-[#0ea5a0] via-[#0d7c78] to-[#0e2a47] rounded-2xl flex items-center justify-center font-bold text-lg">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div>
                <strong className="text-sm text-white">{displayName}</strong>
                <span className="text-xs opacity-75 capitalize">Staff</span>
              </div>
            </div>
            <div className="mt-4">
              <button
                onClick={() => supabase.auth.signOut()}
                className="w-full btn-ghost text-xs py-2 text-gray-300 hover:text-white hover:bg-white/10 border border-white/10"
              >
                Sign out
              </button>
            </div>
          </div>
        </aside>

        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setMobileMenuOpen(false)} />
            <aside className="absolute top-0 left-0 h-full max-h-[100dvh] w-72 bg-[#0e2a47] text-white shadow-2xl flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-6 py-6 border-b border-white/10 flex-shrink-0">
                <h2 className="text-lg font-bold">PharmaTrack</h2>
                <button onClick={() => setMobileMenuOpen(false)} className="text-gray-300 hover:text-white"><X size={20} /></button>
              </div>
              <div className="px-4 mb-4 flex-1 min-h-0 overflow-y-auto sidebar-nav">
                <div className="text-[10px] uppercase tracking-widest text-gray-400 font-semibold mb-3 px-2">Main Menu</div>
                <nav className="space-y-1 pr-1">
                  {menuItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.name;
                    return (
                      <div
                        key={item.name}
                        onClick={() => { setActivePage(item.name); setMobileMenuOpen(false); }}
                        className={`sidebar-item ${isActive ? "sidebar-item.active" : ""}`}
                        role="button"
                        tabIndex={0}
                      >
                        <Icon size={18} className="flex-shrink-0" />
                        <span className="truncate">{item.name}</span>
                      </div>
                    );
                  })}
                </nav>
              </div>
              <div className="mt-auto px-6 py-6 border-t border-white/10 flex-shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-gradient-to-br from-[#0ea5a0] via-[#0d7c78] to-[#0e2a47] rounded-full flex items-center justify-center font-bold text-lg">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <strong className="block text-sm text-white truncate">{displayName}</strong>
                    <span className="text-xs opacity-75 capitalize">Staff</span>
                  </div>
                </div>
                <div className="mt-4">
                  <button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      supabase.auth.signOut();
                    }}
                    className="w-full btn-ghost text-xs py-2 text-gray-300 hover:text-white hover:bg-white/10 border border-white/10"
                  >
                    Sign out
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        <main className="flex-1 overflow-y-auto bg-gray-50">
          <header className="bg-white/80 backdrop-blur-md border-b border-[#e2e8f0] px-8 py-4 sticky top-0 z-20 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-4">
              <button className="lg:hidden text-gray-500" onClick={() => setMobileMenuOpen(true)}><Menu size={20} /></button>
              <span className="font-bold text-xl tracking-tight text-gray-900">PharmaTrack</span>
            </div>
            <div className="flex items-center gap-3">
              <div className="relative" ref={profileRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((o) => !o)}
                  className="flex items-center gap-3 pl-3 border-l border-[#e2e8f0] rounded-xl py-1 pr-1 hover:bg-[#f8fafc]"
                >
                  <div className="w-10 h-10 bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0e2a47] rounded-full flex items-center justify-center text-xs font-bold text-white">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                  <div className="hidden sm:flex flex-col items-end">
                    <strong className="text-sm text-gray-900">{displayName}</strong>
                    <span className="text-xs text-gray-500">Staff</span>
                  </div>
                </button>
                {profileMenuOpen && (
                  <div className="absolute right-0 top-[calc(100%+0.75rem)] z-50 w-72 bg-white border border-[#e2e8f0] rounded-2xl shadow-xl overflow-hidden">
                    <div className="p-2">
                      <button onClick={() => { setActivePage("My Profile"); setProfileMenuOpen(false); }} className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#f8fafc] text-sm">My Profile</button>
                      <button onClick={() => { setProfileMenuOpen(false); supabase.auth.signOut(); }} className="w-full text-left px-3 py-2.5 rounded-xl text-red-600 hover:bg-red-50 text-sm">Sign Out</button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>
          {renderPageContent()}
          <footer className="px-8 py-6 text-center text-xs text-gray-400 border-t border-[#e2e8f0]">
            {copyrightText()} {APP_VERSION_LABEL}
          </footer>
        </main>
      </div>
    </div>
  );
}

export default StaffDashboard;
