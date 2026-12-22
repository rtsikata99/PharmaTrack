import { useEffect, useState, useRef } from "react";
import Login from "./pages/login";
import Inventory from "./pages/inventory";
import Suppliers from "./pages/suppliers";
import Reports from "./pages/reports";
import SettingsPage from "./pages/settings";
import { supabase } from "./services/supabase";
import {
  LayoutDashboard,
  Pill,
  Package,
  CalendarClock,
  Truck,
  BarChart3,
  Bell,
  Search,
  AlertTriangle,
  TrendingUp,
  Menu,
  LogOut,
  X,
  Edit3,
  Settings as SettingsIcon,
  User,
  Plus,
  Save,
  Trash2,
} from "lucide-react";

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function daysUntil(dateText) {
  if (!dateText) return null;
  const expiry = new Date(dateText + "T00:00:00");
  return Math.ceil((expiry - startOfToday()) / MS_PER_DAY);
}

function isExpired(dateText) {
  const days = daysUntil(dateText);
  return days !== null && days < 0;
}

function formatMovementDate(dateText) {
  if (!dateText) return "";
  const date = new Date(dateText);
  if (Number.isNaN(date.getTime())) return "";
  const today = startOfToday();
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  const diff = Math.round((today - day) / MS_PER_DAY);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return date.toLocaleDateString();
}

function getExpiryBadgeClass(days) {
  if (days === null) return "badge-info";
  if (days < 0) return "badge-error";
  if (days <= 7) return "badge-error";
  if (days <= 30) return "badge-error";
  if (days <= 90) return "badge-warning";
  if (days <= 180) return "badge-info";
  return "badge-success";
}

function getExpiryLabel(days) {
  if (days === null) return "Unknown";
  if (days < 0) return "Expired";
  if (days <= 7) return `Critical (${days}d)`;
  if (days <= 30) return `Urgent (${days}d)`;
  if (days <= 90) return `Warning (${days}d)`;
  if (days <= 180) return `Early (${days}d)`;
  return `${days} days`;
}

function Dashboard({ activePage, setActivePage, profile, setProfile, session }) {
  const roleLabel = profile?.role === "manager" ? "Manager" : "Staff";
  const displayName = profile?.full_name || roleLabel;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [nameSaving, setNameSaving] = useState(false);

  // Profile popup & avatar upload state
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [selectedAvatarFile, setSelectedAvatarFile] = useState(null);
  const [avatarError, setAvatarError] = useState("");
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);

  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        const { data: productData, error: productError } = await supabase
          .from("products")
          .select("*")
          .order("generic_name");

        if (productError) throw productError;

        const { data: batchData, error: batchError } = await supabase
          .from("product_batches")
          .select("*");

        if (batchError) throw batchError;

        const { data: movementData, error: movementError } = await supabase
          .from("stock_movements")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(5);

        if (movementError) throw movementError;

        if (!active) return;

        setProducts(productData || []);
        setBatches(batchData || []);
        setMovements(movementData || []);
      } catch (err) {
        if (!active) return;
        console.error("Dashboard loading error:", err);
        setError(err.message || "Could not load dashboard data.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();

    return () => {
      active = false;
    };
  }, []);

  function getProductName(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return "Unknown product";
    return `${product.generic_name} ${product.strength || ""}`.trim();
  }

  function getStock(productId) {
    return batches
      .filter(
        batch =>
          batch.product_id === productId &&
          !isExpired(batch.expiry_date)
      )
      .reduce(
        (total, batch) =>
          total + Number(batch.quantity_on_hand || 0),
        0
      );
  }

  const totalStock = batches
    .filter(batch => !isExpired(batch.expiry_date))
    .reduce(
      (total, batch) =>
        total + Number(batch.quantity_on_hand || 0),
      0
    );

  const expiringSoon = batches.filter(batch => {
    const days = daysUntil(batch.expiry_date);
    return (
      days !== null &&
      days >= 0 &&
      days <= 90 &&
      Number(batch.quantity_on_hand) > 0
    );
  }).length;

  const lowStock = products.filter(product => {
    const stock = getStock(product.id);
    return stock > 0 && stock <= Number(product.reorder_level || 0);
  }).length;

  const stats = [
    {
      title: "Total Products",
      value: loading ? "–" : products.length.toLocaleString(),
      subtitle: "Registered medicines",
      icon: Pill,
      color: "text-[#0ea5a0] bg-[#0ea5a0]/10",
    },
    {
      title: "Total Stock",
      value: loading ? "–" : totalStock.toLocaleString(),
      subtitle: "Units available",
      icon: Package,
      color: "text-blue-600 bg-blue-50",
    },
    {
      title: "Expiring Soon",
      value: loading ? "–" : expiringSoon.toLocaleString(),
      subtitle: "Within 90 days",
      icon: CalendarClock,
      color: "text-amber-600 bg-amber-50",
    },
    {
      title: "Low Stock",
      value: loading ? "–" : lowStock.toLocaleString(),
      subtitle: "Below minimum level",
      icon: AlertTriangle,
      color: "text-red-600 bg-red-50",
    }
  ];

  const expiryAlerts = batches
    .filter(batch => {
      const days = daysUntil(batch.expiry_date);
      return (
        days !== null &&
        days >= 0 &&
        days <= 90 &&
        Number(batch.quantity_on_hand) > 0
      );
    })
    .sort((a, b) =>
      (a.expiry_date || "9999-12-31").localeCompare(
        b.expiry_date || "9999-12-31"
      )
    )
    .slice(0, 3);

  const recentActivity = movements.map(movement => {
    const batch = batches.find(b => b.id === movement.batch_id);
    const productName = batch
      ? getProductName(batch.product_id)
      : "Unknown product";

    const isReceived = movement.movement_type === "received";
    const isDispensed = movement.movement_type === "dispensed";

    return {
      id: movement.id,
      indicator: isReceived ? "bg-green-500" : isDispensed ? "bg-blue-500" : "bg-amber-500",
      title: isReceived
        ? "Stock received"
        : isDispensed
          ? "Stock issued"
          : `${movement.movement_type || "Stock"} movement`,
      detail: `${productName} · ${Number(movement.quantity || 0)} units`,
      when: formatMovementDate(movement.created_at)
    };
  });

  const menuItems = [
    { name: "Dashboard", icon: LayoutDashboard },
    { name: "Drug Inventory", icon: Pill },
    { name: "Stock Management", icon: Package },
    { name: "Expiry Tracking", icon: CalendarClock },
    { name: "Suppliers", icon: Truck },
    { name: "Reports & Analytics", icon: BarChart3 },
    { name: "Settings", icon: SettingsIcon }
  ];

  const MAX_AVATAR_SIZE = 2 * 1024 * 1024; // 2 MB
  const AVATAR_BUCKET = "profile-images";

  const getAvatarUrl = () => {
    if (!profile?.avatar_url) return null;
    return `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/${AVATAR_BUCKET}/${profile.avatar_url}`;
  };

  const handleAvatarFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const validTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
    if (!validTypes.includes(file.type)) {
      setAvatarError("Only JPG, JPEG, PNG, and WebP images are allowed.");
      return;
    }
    if (file.size > MAX_AVATAR_SIZE) {
      setAvatarError("Image must be smaller than 2 MB.");
      return;
    }

    setAvatarError("");
    setSelectedAvatarFile(file);
    const previewUrl = URL.createObjectURL(file);
    setAvatarPreview(previewUrl);
    setEditingAvatar(true);
  };

  const handleRemoveAvatar = async () => {
    if (!profile) return;
    try {
      if (profile.avatar_url) {
        await supabase.storage.from(AVATAR_BUCKET).remove([profile.avatar_url]);
      }
      const { error } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", profile.id);
      if (error) throw error;
      setProfile(prev => prev ? { ...prev, avatar_url: null } : prev);
      setEditingAvatar(false);
    } catch (err) {
      setAvatarError(err.message || "Failed to remove profile picture.");
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!newFullName.trim() || !profile) return;
    setNameSaving(true);
    setAvatarUploading(true);
    try {
      // Upload avatar first if a new file was selected
      if (selectedAvatarFile) {
        const fileExt = selectedAvatarFile.name.split(".").pop();
        const fileName = `${profile.id}/avatar.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from(AVATAR_BUCKET)
          .upload(fileName, selectedAvatarFile, {
            cacheControl: "3600",
            upsert: true,
            contentType: selectedAvatarFile.type,
          });

        if (uploadError) throw uploadError;

        // Update profile with avatar URL and full name
        const { error: updateError } = await supabase
          .from("profiles")
          .update({
            avatar_url: fileName,
            full_name: newFullName.trim(),
          })
          .eq("id", profile.id);

        if (updateError) throw updateError;

        setProfile(prev => prev ? { ...prev, avatar_url: fileName, full_name: newFullName.trim() } : prev);
      } else {
        // Just update the name
        const { error } = await supabase
          .from("profiles")
          .update({ full_name: newFullName.trim() })
          .eq("id", profile.id);

        if (error) throw error;
        setProfile(prev => prev ? { ...prev, full_name: newFullName.trim() } : prev);
      }

      setNewFullName("");
      setEditingAvatar(false);
      setSelectedAvatarFile(null);
      setAvatarPreview("");
      setShowEditProfileModal(false);
    } catch (err) {
      setError(err.message || "Could not update profile.");
      setAvatarUploading(false);
    } finally {
      setNameSaving(false);
      setAvatarUploading(false);
    }
  };

  function renderPageContent() {
    if (
      activePage === "Drug Inventory" ||
      activePage === "Stock Management" ||
      activePage === "Expiry Tracking"
    ) {
      return <Inventory role={profile.role} />;
    }
    if (activePage === "Suppliers") {
      return <Suppliers role={profile.role} />;
    }
    if (activePage === "Reports & Analytics") {
      return <Reports role={profile.role} />;
    }
    if (activePage === "Settings") {
      return <SettingsPage role={profile.role} profile={profile} session={session} />;
    }
    return (
      <div className="px-8 py-8 max-w-7xl mx-auto">
        <div className="mb-10 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0d7c78] mb-2">
              Pharmacy Overview
            </p>
            <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Dashboard</h1>
            <p className="text-gray-500 text-sm mt-1">
              Welcome back! Here&apos;s what&apos;s happening with your inventory.
            </p>
          </div>
          <button
            className="btn-secondary"
            onClick={() => setActivePage("Drug Inventory")}
          >
            <CalendarClock size={18} className="mr-2" />
            Inventory Overview
          </button>
        </div>

        {/* Stats grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-10">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div key={stat.title} className="stat-card">
                <div className="flex items-center justify-between mb-6">
                  <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                    {stat.title}
                  </span>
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
          {/* Expiry Alerts Panel */}
          <section className="card-hover lg:col-span-2">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <CalendarClock size={20} className="text-[#0d7c78]" />
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Expiry Alerts</h3>
                  <p className="text-sm text-gray-500">Medicines approaching their expiry dates</p>
                </div>
              </div>
              <button
                className="text-sm font-semibold text-[#0d7c78] hover:text-[#0ea5a0] hover:underline"
                onClick={() => setActivePage("Drug Inventory")}
              >
                View all
              </button>
            </div>

            {loading ? (
              <div className="h-64 flex items-center justify-center">
                <p className="text-gray-400 text-sm font-medium">Loading expiry alerts...</p>
              </div>
            ) : expiryAlerts.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <CalendarClock size={48} className="mx-auto mb-4 text-gray-300" />
                <p className="text-gray-400 text-sm font-medium">No stock batches expire within 90 days.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {expiryAlerts.map(batch => {
                  const days = daysUntil(batch.expiry_date);
                  const badgeClass = getExpiryBadgeClass(days);
                  const isUrgent = days !== null && days <= 30;

                  return (
                    <div key={batch.id} className="flex items-center gap-4 p-4 rounded-2xl border border-[#e2e8f0] bg-white hover:shadow-lg transition-all group">
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${isUrgent ? "bg-red-50" : "bg-amber-50"}`}>
                        <AlertTriangle size={20} className={isUrgent ? "text-red-600" : "text-amber-600"} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <strong className="text-sm font-semibold text-gray-900 block">{getProductName(batch.product_id)}</strong>
                        <span className="text-xs text-gray-500">Batch: {batch.batch_number || "-"}</span>
                      </div>
                      <div className="text-right">
                        <span className={`badge ${badgeClass} font-bold`}>{getExpiryLabel(days)}</span>
                        <span className="text-xs text-gray-400 mt-1 block">Days remaining</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Recent Activity Panel */}
          <section className="card-hover">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <TrendingUp size={20} className="text-[#0d7c78]" />
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Inventory Activity</h3>
                  <p className="text-sm text-gray-500">Recent stock movements</p>
                </div>
              </div>
            </div>

            {loading ? (
              <div className="h-64 flex items-center justify-center">
                <p className="text-gray-400 text-sm font-medium">Loading inventory activity...</p>
              </div>
            ) : recentActivity.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center">
                <Package size={48} className="mx-auto mb-4 text-gray-300" />
                <p className="text-gray-400 text-sm font-medium">No stock movements recorded yet.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {recentActivity.map(item => (
                  <div key={item.id} className="flex gap-4 p-4 rounded-2xl border border-[#e2e8f0] bg-white hover:shadow-lg transition-all group">
                    <div className={`w-2.5 h-2.5 rounded-full ${item.indicator} mt-1 flex-shrink-0`}></div>
                    <div className="flex-1 min-w-0">
                      <strong className="text-sm font-semibold text-gray-900 block">{item.title}</strong>
                      <p className="text-xs text-gray-500">{item.detail}</p>
                      <span className="text-xs text-gray-400">{item.when}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <footer className="mt-16 pt-10 border-t border-[#e2e8f0] text-center">
          <p className="text-xs text-gray-400 font-medium">
            PharmaTrack © 2026 · Pharmacy Supply Chain Management
          </p>
        </footer>
      </div>
    );
  }

  useEffect(() => {
    function handleClickOutside(e) {
      const profileArea = e.target;
      const header = document.querySelector("header");
      if (header && profileArea && !header.contains(profileArea)) {
        setProfileMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    function handleSearchClickOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleSearchClickOutside);
    return () => document.removeEventListener("mousedown", handleSearchClickOutside);
  }, []);

  useEffect(() => {
    const query = searchQuery.trim();

    let cancelled = false;

    const timer = setTimeout(async () => {
      if (query.length < 2) {
        if (!cancelled) {
          setSearchResults([]);
          setSearchOpen(false);
        }
        return;
      }

      if (!cancelled) setSearchLoading(true);

      try {
        const { data: productData, error: productError } = await supabase
          .from("products")
          .select("id, sku, generic_name, brand_name, strength, reorder_level")
          .or(
            `generic_name.ilike.%${query}%,brand_name.ilike.%${query}%,sku.ilike.%${query}%`
          )
          .limit(8);

        if (productError) throw productError;

        const { data: batchData, error: batchError } = await supabase
          .from("product_batches")
          .select("id, product_id, batch_number, expiry_date, quantity_on_hand")
          .limit(8);

        if (batchError) throw batchError;

        if (cancelled) return;

        const productMatches = (productData || []).map(p => ({
          type: "product",
          id: p.id,
          title: `${p.generic_name} ${p.strength || ""}`.trim(),
          subtitle: `${p.sku}${p.brand_name ? ` · ${p.brand_name}` : ""}`,
          meta: "Medicine",
        }));

        const batchMatches = (batchData || [])
          .map(b => {
            const product = (productData || []).find(p => p.id === b.product_id);
            return {
              type: "batch",
              id: b.id,
              title: product
                ? `${product.generic_name} ${product.strength || ""}`.trim()
                : "Unknown product",
              subtitle: `Batch ${b.batch_number || "-"} · Exp ${b.expiry_date || "-"}`,
              meta: `${b.quantity_on_hand ?? 0} in stock`,
            };
          })
          .filter(b => {
            const q = query.toLowerCase();
            return (
              b.title.toLowerCase().includes(q) ||
              b.subtitle.toLowerCase().includes(q)
            );
          })
          .slice(0, 8);

        if (cancelled) return;
        setSearchResults([...productMatches, ...batchMatches]);
        setSearchOpen(true);
      } catch (err) {
        if (!cancelled) {
          console.error("Search error:", err);
          setSearchResults([]);
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  return (
    <div className="min-h-screen bg-gray-50">

      {error && (
        <div className="alert-error mx-6 mt-4">
          {error}
        </div>
      )}

      <div className="flex h-screen overflow-hidden">

        {/* Sidebar */}
        <aside className="bg-[#0e2a47] text-white w-72 flex-shrink-0 flex flex-col hidden lg:flex">

          <div className="flex items-center gap-3 px-6 py-8 mb-12 border-b border-white/10 pb-6">
            <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5a0] via-[#0d7c78] to-[#0e2a47] rounded-2xl flex items-center justify-center shadow-lg shadow-[0_0_20px_rgba(14,165,160,0.25)]">
              <Pill size={26} className="text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white">PharmaTrack</h2>
              <span className="text-xs opacity-60 uppercase tracking-wider">Supply Management</span>
            </div>
          </div>

          <div className="px-4 mb-6">
            <div className="text-[10px] uppercase tracking-widest text-gray-400 font-semibold mb-4 px-2">
              Main Menu
            </div>
            <nav className="space-y-1">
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
                    <Icon size={18} />
                    <span>{item.name}</span>
                  </div>
                );
              })}
            </nav>
          </div>

          <div className="mt-auto px-6 py-8 border-t border-white/10">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 bg-gradient-to-br from-[#0ea5a0] via-[#0d7c78] to-[#0e2a47] rounded-2xl flex items-center justify-center font-bold text-lg shadow-lg shadow-[0_0_20px_rgba(14,165,160,0.25)]">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div>
                <strong className="text-sm text-white">{displayName}</strong>
                <span className="text-xs opacity-75 capitalize">{roleLabel}</span>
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

        {/* Mobile Sidebar Overlay */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div
              className="absolute inset-0 bg-black/50 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="absolute top-0 left-0 h-full w-72 bg-[#0e2a47] text-white shadow-2xl transform transition-transform duration-300 flex flex-col">
              <div className="flex items-center justify-between px-6 py-6 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-gradient-to-br from-[#0ea5a0] via-[#0d7c78] to-[#0e2a47] rounded-xl flex items-center justify-center">
                    <Pill size={24} className="text-white" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold tracking-tight text-white">PharmaTrack</h2>
                    <span className="text-xs opacity-60 uppercase tracking-wider">Supply Management</span>
                  </div>
                </div>
                <button
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-gray-300 hover:text-white"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="px-4 mb-6">
                <div className="text-[10px] uppercase tracking-widest text-gray-400 font-semibold mb-4 px-2">
                  Main Menu
                </div>
                <nav className="space-y-1">
                  {menuItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activePage === item.name;
                    return (
                      <div
                        key={item.name}
                        onClick={() => {
                          setActivePage(item.name);
                          setMobileMenuOpen(false);
                        }}
                        className={`sidebar-item ${isActive ? "sidebar-item.active" : ""}`}
                        role="button"
                        tabIndex={0}
                      >
                        <Icon size={18} />
                        <span>{item.name}</span>
                      </div>
                    );
                  })}
                </nav>
              </div>
              <div className="mt-auto px-6 py-8 border-t border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-[#0e2a47] rounded-full flex items-center justify-center font-bold text-lg">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <strong className="text-sm text-white">{displayName}</strong>
                    <span className="text-xs opacity-75 capitalize">{roleLabel}</span>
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

          <header className="bg-white/80 backdrop-blur-md border-b border-[#e2e8f0] px-8 py-4 sticky top-0 z-20 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="hidden lg:flex items-center gap-4">
                <Menu size={20} className="text-gray-500" />
                <span className="font-bold text-xl tracking-tight text-gray-900">PharmaTrack</span>
              </div>
              <div className="flex-1 max-w-md mx-auto hidden lg:block" ref={searchRef}>
                <div className="relative">
                  <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search medicines, batches..."
                    className="input-field pl-10 pr-10"
                    value={searchQuery}
                    onChange={e => {
                      setSearchQuery(e.target.value);
                      setSearchOpen(true);
                    }}
                    onFocus={() => {
                      if (searchResults.length > 0) setSearchOpen(true);
                    }}
                    onKeyDown={e => {
                      if (e.key === "Escape") setSearchOpen(false);
                      if (e.key === "Enter" && searchResults.length > 0) {
                        setSearchOpen(false);
                      }
                    }}
                  />
                  {searchLoading && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <div className="w-4 h-4 border-2 border-[#0d7c78] border-t-transparent rounded-full animate-spin" />
                    </div>
                  )}
                </div>
                {searchOpen && (
                  <div className="absolute left-0 right-0 mt-2 bg-white border border-[#e2e8f0] rounded-2xl shadow-xl z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#e2e8f0]">
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">
                        Search results
                      </p>
                    </div>
                    {searchResults.length === 0 ? (
                      <div className="px-4 py-6 text-center text-sm text-gray-500">
                        No results for &ldquo;{searchQuery}&rdquo;
                      </div>
                    ) : (
                      <ul className="max-h-80 overflow-y-auto">
                        {searchResults.map((item, idx) => (
                          <li key={`${item.type}-${item.id}-${idx}`}>
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery(item.title);
                                setSearchOpen(false);
                              }}
                              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-[#f8fafc] transition-colors"
                            >
                              <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                                item.type === "product"
                                  ? "bg-[#0ea5a0]/10 text-[#0d7c78]"
                                  : "bg-blue-50 text-blue-600"
                              }`}>
                                {item.type === "product" ? <Pill size={18} /> : <Package size={18} />}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-gray-900 truncate">{item.title}</p>
                                <p className="text-xs text-gray-500 truncate">{item.subtitle}</p>
                              </div>
                              <span className="text-xs text-gray-400 flex-shrink-0">{item.meta}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  className="btn-ghost text-gray-500 hover:text-red-600 hover:bg-red-50 lg:hidden"
                  onClick={() => setMobileMenuOpen(true)}
                >
                  <Menu size={20} />
                </button>
                <button className="btn-ghost text-gray-500 hover:text-red-600 hover:bg-red-50 hidden lg:block">
                  <Bell size={20} />
                  <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white shadow-md"></span>
                </button>
                <div className="flex items-center gap-3 pl-3 border-l border-[#e2e8f0]" onClick={() => setProfileMenuOpen(!profileMenuOpen)} style={{ cursor: "pointer" }}>
                  <div className="relative">
                    {profile?.avatar_url ? (
                      <img
                        src={getAvatarUrl()}
                        alt="Profile"
                        className="w-10 h-10 rounded-full border-2 border-white shadow-sm cursor-pointer hover:opacity-90 transition-opacity object-cover"
                      />
                    ) : (
                      <div className="w-10 h-10 bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0e2a47] rounded-full flex items-center justify-center text-xs font-bold shadow-sm cursor-pointer hover:opacity-90 transition-opacity">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="hidden sm:flex flex-col items-end text-right">
                    <strong className="text-sm text-gray-900 cursor-pointer hover:underline">{displayName}</strong>
                    <span className="text-xs text-gray-500 capitalize cursor-pointer">{roleLabel}</span>
                  </div>
                </div>

                {/* Profile Popup */}
                {profileMenuOpen && (
                  <div className="fixed inset-0 z-50" onClick={() => setProfileMenuOpen(false)}>
                    <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
                    <div className="absolute right-4 top-14 w-80 bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl z-50 flex flex-col overflow-hidden animate-in fade-in slide-in-from-right-2 duration-200">
                      {/* Profile Header */}
                      <div className="p-6 border-b border-[#e2e8f0]">
                        <div className="flex flex-col items-center text-center space-y-3">
                          <div className="relative">
                            {profile?.avatar_url ? (
                              <img
                                src={getAvatarUrl()}
                                alt="Profile picture"
                                className="w-20 h-20 rounded-full border-4 border-white shadow-lg object-cover"
                              />
                            ) : (
                              <div className="w-20 h-20 rounded-full bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0e2a47] flex items-center justify-center text-2xl font-bold shadow-lg">
                                {displayName.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <button
                              onClick={() => {
                                setShowEditProfileModal(true);
                                setProfileMenuOpen(false);
                              }}
                              className="absolute bottom-0 right-0 w-8 h-8 bg-[#0d7c78] rounded-full flex items-center justify-center text-white shadow-md hover:bg-[#0b5f5c] transition-colors"
                            >
                              <Edit3 size={14} className="text-white" />
                            </button>
                          </div>
                          <h3 className="text-base font-bold text-gray-900">{displayName}</h3>
                          <p className="text-sm text-gray-500">{session?.user?.email || "Email not available"}</p>
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${profile?.role === "manager" ? "bg-green-100 text-green-700 border border-green-200" : "bg-blue-100 text-blue-700 border border-blue-200"}`}>
                            <User size={12} />
                            {profile?.role}
                          </span>
                        </div>
                      </div>

                      {/* Menu Items */}
                      <div className="py-2">
                        <button
                          onClick={() => {
                            setShowEditProfileModal(true);
                            setProfileMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-6 py-3 text-sm text-gray-700 hover:bg-[#f8fafc] transition-colors border-b border-[#f1f5f9] border-t"
                        >
                          <User size={16} className="text-[#0d7c78]" />
                          <span>My Profile</span>
                        </button>
                        <button
                          onClick={() => {
                            setShowEditProfileModal(true);
                            setProfileMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-6 py-3 text-sm text-gray-700 hover:bg-[#f8fafc] transition-colors border-b border-[#f1f5f9]"
                        >
                          <Edit3 size={16} className="text-[#0d7c78]" />
                          <span>Edit Profile</span>
                        </button>
                        <button
                          onClick={() => {
                            setActivePage("Settings");
                            setProfileMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-6 py-3 text-sm text-gray-700 hover:bg-[#f8fafc] transition-colors border-b border-[#f1f5f9]"
                        >
                          <SettingsIcon size={16} className="text-[#0d7c78]" />
                          <span>Account Settings</span>
                        </button>
                        <button
                          onClick={() => supabase.auth.signOut()}
                          className="w-full flex items-center gap-3 px-6 py-3 text-sm text-red-600 hover:bg-[#fef2f2] transition-colors border-b border-[#f1f5f9]"
                        >
                          <LogOut size={16} className="text-red-500" />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </header>

          {/* Page Router */}
          {renderPageContent()}

        </main>
      </div>

      <button
        onClick={() => supabase.auth.signOut()}
        className="fixed bottom-6 right-6 btn-primary z-50 hidden md:block"
      >
        <LogOut size={16} className="mr-2" />
        Logout ({profile.role})
      </button>

    {showEditProfileModal && (
      <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setShowEditProfileModal(false)}>
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 border border-[#e2e8f0] animate-in fade-in zoom-in duration-200">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold text-gray-900">Edit Profile</h3>
            <button
              onClick={() => setShowEditProfileModal(false)}
              className="text-gray-500 hover:text-gray-800"
            >
              <X size={20} />
            </button>
          </div>

          <form onSubmit={handleUpdateProfile} className="space-y-5">
            {/* Profile Picture Section */}
            <div className="space-y-4">
              <label className="text-sm font-semibold text-gray-700">Profile Picture</label>
              <div className="flex items-center gap-4">
                <div className="relative">
                  {editingAvatar && avatarPreview ? (
                    <img
                      src={avatarPreview}
                      alt="Preview"
                      className="w-24 h-24 rounded-full object-cover border-4 border-[#0ea5a0]"
                    />
                  ) : profile?.avatar_url ? (
                    <img
                      src={getAvatarUrl()}
                      alt="Current"
                      className="w-24 h-24 rounded-full object-cover border-4 border-[#e2e8f0]"
                    />
                  ) : (
                    <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0e2a47] flex items-center justify-center text-2xl font-bold border-4 border-[#e2e8f0]">
                      {displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <label className="absolute bottom-0 right-0 w-9 h-9 bg-[#0d7c78] rounded-full flex items-center justify-center text-white shadow-lg cursor-pointer hover:bg-[#0b5f5c] transition-colors">
                    <Plus size={14} className="text-white" />
                    <input
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      className="hidden"
                      onChange={handleAvatarFileChange}
                    />
                  </label>
                  {editingAvatar && profile?.avatar_url && (
                    <button
                      type="button"
                      onClick={handleRemoveAvatar}
                      className="absolute bottom-0 left-0 w-8 h-8 bg-red-600 rounded-full flex items-center justify-center text-white shadow-lg text-xs hover:bg-red-700 transition-colors"
                      title="Remove picture"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
                <div className="flex-1">
                  <input
                    type="text"
                    className="input-field"
                    value={newFullName}
                    onChange={e => setNewFullName(e.target.value)}
                    placeholder="Full name"
                  />
                </div>
              </div>
              {avatarUploading && (
                <div className="flex items-center gap-2 text-xs text-[#0d7c78]">
                  <div className="w-3 h-3 border-2 border-[#0d7c78] border-t-transparent rounded-full animate-spin" />
                  <span>Uploading picture...</span>
                </div>
              )}
              {avatarError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-100 text-red-700 text-xs">
                  {avatarError}
                </div>
              )}
            </div>

            {/* Buttons */}
            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                onClick={() => {
                  setShowEditProfileModal(false);
                  setNewFullName(profile?.full_name || "");
                  if (avatarPreview) URL.revokeObjectURL(avatarPreview);
                  setAvatarPreview("");
                  setSelectedAvatarFile(null);
                  setEditingAvatar(false);
                  setAvatarError("");
                }}
                className="px-6 py-2.5 text-sm text-gray-600 hover:bg-[#f1f5f9] rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary px-6 py-2.5 text-sm"
                disabled={nameSaving || avatarUploading}
              >
                {nameSaving || avatarUploading ? "Saving…" : <><Save size={14} className="mr-2" /> Save Changes</>}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

    </div>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [activePage, setActivePage] = useState("Dashboard");
  const [initialAuthLoaded, setInitialAuthLoaded] = useState(false);

  // Listen to auth state changes (handles sign-out and session restoration)
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      setSession(session);

      if (!session) {
        setProfile(null);
        return;
      }

      const allowed = ["manager", "staff"];

      // Try the full profile first; fall back to minimal columns if the
      // profiles table lacks newer columns (e.g. migrations not fully applied).
      const { data: full, error: fullError } = await supabase
        .from("profiles")
        .select("full_name, role, created_at, updated_at")
        .eq("id", session.user.id)
        .single();

      let profile = full;

      if (fullError) {
        const { data: minimal, error: minimalError } = await supabase
          .from("profiles")
          .select("full_name, role")
          .eq("id", session.user.id)
          .single();

        if (!minimalError && minimal) {
          profile = minimal;
        }
      }

      if (profile && allowed.includes(profile.role)) {
        setProfile(profile);
      } else if (profile) {
        // Profile exists but has an invalid/missing role: this is a real
        // misconfiguration, so sign out.
        await supabase.auth.signOut();
        setProfile(null);
      } else {
        // Could not load the profile at all (network, RLS, missing row).
        // Never bounce a valid session back to login on this basis.
        setProfile({
          id: session.user.id,
          full_name:
            session.user.user_metadata?.full_name ||
            session.user.email ||
            "User",
          role: "staff",
          created_at: null,
          updated_at: null,
        });
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Handle successful login from the Login page
  const handleLogin = async ({ user, profile: userProfile }) => {
    try {
      const { data: fullSession } = await supabase.auth.getSession();
      setSession(fullSession?.session ?? { user });
    } catch {
      setSession({ user });
    }
    setProfile(userProfile);
    setInitialAuthLoaded(true);
  };

  // Always show login first on app open
  if (!initialAuthLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <Login onLogin={handleLogin} />
      </div>
    );
  }

  if (!session || !profile) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <Login onLogin={handleLogin} />
      </div>
    );
  }

  return (
    <>
      <Dashboard
        activePage={activePage}
        setActivePage={setActivePage}
        profile={profile}
        setProfile={setProfile}
        session={session}
      />

      <button
        onClick={() => supabase.auth.signOut()}
        className="fixed bottom-6 right-6 btn-primary z-50 hidden md:block"
      >
        <LogOut size={16} className="mr-2" />
        Logout ({profile.role})
      </button>
    </>
  );
}

export default App;
