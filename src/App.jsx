import { useEffect, useState, useRef, useCallback } from "react";
import Login from "./pages/login";
import Inventory from "./pages/inventory";
import StockManagement from "./pages/stock-management";
import ExpiryTracking from "./pages/expiry-tracking";
import Suppliers from "./pages/suppliers";
import Reports from "./pages/reports";
import SettingsPage from "./pages/settings";
import StaffManagement from "./pages/StaffManagement";
import StaffActivity from "./pages/StaffActivity";
import About from "./pages/About";
import StaffDashboard from "./StaffDashboard";
import { copyrightText, APP_VERSION_LABEL } from "./brand";
import { Routes, Route, useNavigate, Navigate, useSearchParams } from "react-router-dom";
import MedicineDetails from "./pages/MedicineDetails";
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
  Users,
  Activity,
  Save,
  Trash2,
  ChevronDown,
  Mail,
  ShieldCheck,
  CheckCircle2,
  Camera,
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
  const navigate = useNavigate();
  const roleLabel = profile?.role === "manager" ? "Manager" : "Staff";
  const displayName = profile?.full_name || roleLabel;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [nameSaving, setNameSaving] = useState(false);

  // Profile popup & avatar upload state
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarRemoving, setAvatarRemoving] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [selectedAvatarFile, setSelectedAvatarFile] = useState(null);
  const [avatarError, setAvatarError] = useState("");
  const [avatarSuccess, setAvatarSuccess] = useState("");
  const [profileNotice, setProfileNotice] = useState("");
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showProfileViewModal, setShowProfileViewModal] = useState(false);
  const profileRef = useRef(null);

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
    { name: "Settings", icon: SettingsIcon },
    { name: "Staff Activity", icon: Activity },
    { name: "About", icon: ShieldCheck }
  ];

  const MAX_AVATAR_SIZE = 2 * 1024 * 1024; // 2 MB
  const AVATAR_BUCKET = "profile-images";
  const AVATAR_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
  const userEmail = session?.user?.email || "";
  const roleDisplay = roleLabel;

  const getAvatarUrl = (path = profile?.avatar_url) => {
    if (!path) return null;
    return `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/${AVATAR_BUCKET}/${path}`;
  };

  useEffect(() => {
    if (!profileNotice) return;
    const timer = setTimeout(() => setProfileNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [profileNotice]);

  function clearAvatarPreview() {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarPreview("");
    setSelectedAvatarFile(null);
    setEditingAvatar(false);
  }

  function openEditProfileModal() {
    setNewFullName(profile?.full_name || "");
    setAvatarPreview(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return "";
    });
    setSelectedAvatarFile(null);
    setEditingAvatar(false);
    setAvatarError("");
    setAvatarSuccess("");
    setProfileMenuOpen(false);
    setShowProfileViewModal(false);
    setShowEditProfileModal(true);
  }

  function closeEditProfileModal() {
    clearAvatarPreview();
    setAvatarError("");
    setAvatarSuccess("");
    setShowEditProfileModal(false);
  }

  function openProfileViewModal() {
    setProfileMenuOpen(false);
    setShowProfileViewModal(true);
  }

  const handleAvatarFileChange = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!AVATAR_TYPES.includes(file.type)) {
      setAvatarError("Only JPG, JPEG, PNG and WebP images are allowed.");
      setAvatarSuccess("");
      return;
    }
    if (file.size > MAX_AVATAR_SIZE) {
      setAvatarError("Image must be smaller than 2 MB.");
      setAvatarSuccess("");
      return;
    }

    if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    setAvatarError("");
    setAvatarSuccess("");
    setAvatarPreview(URL.createObjectURL(file));
    setSelectedAvatarFile(file);
    setEditingAvatar(true);
  };

  const handleRemoveAvatar = async () => {
    if (!profile) return;

    // A new picture was selected but not saved yet: discard the selection.
    if (selectedAvatarFile || avatarPreview) {
      clearAvatarPreview();
      setAvatarError("");
      setAvatarSuccess("Selected picture discarded.");
      return;
    }

    if (!profile.avatar_url) return;

    const { data: userData, error: userError } = await supabase.auth.getUser();
    const userId = userData?.user?.id;
    if (userError || !userId) {
      setAvatarError("Your session is missing. Please sign in again.");
      return;
    }

    setAvatarRemoving(true);
    setAvatarError("");
    setAvatarSuccess("");
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ avatar_url: null })
        .eq("id", userId);
      if (error) throw error;

      const { error: removeError } = await supabase.storage
        .from(AVATAR_BUCKET)
        .remove([profile.avatar_url]);
      if (removeError) console.warn("Could not delete old image:", removeError.message);

      setProfile(prev => (prev ? { ...prev, id: userId, avatar_url: null } : prev));
      setAvatarSuccess("Profile picture removed.");
    } catch (err) {
      setAvatarError(err.message || "Could not remove profile picture.");
    } finally {
      setAvatarRemoving(false);
    }
  };

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    if (!profile) return;

    const trimmedName = newFullName.trim();
    if (!trimmedName) {
      setAvatarError("Full name is required.");
      setAvatarSuccess("");
      return;
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    const userId = userData?.user?.id;
    if (userError || !userId) {
      setAvatarError("Your session is missing. Please sign in again.");
      setAvatarSuccess("");
      return;
    }

    setNameSaving(true);
    setAvatarError("");
    setAvatarSuccess("");
    let uploadedPath = null;
    const previousAvatar = profile.avatar_url || null;

    try {
      if (selectedAvatarFile) {
        setAvatarUploading(true);
        const rawExt = selectedAvatarFile.name.split(".").pop() || "jpg";
        const ext = rawExt.toLowerCase();
        const fileExt = ext === "jpeg" ? "jpg" : ext;
        // Unique file name keeps the public URL fresh after each change.
        const fileName = `${userId}/avatar-${Date.now()}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from(AVATAR_BUCKET)
          .upload(fileName, selectedAvatarFile, {
            cacheControl: "3600",
            upsert: false,
            contentType: selectedAvatarFile.type,
          });

        if (uploadError) throw uploadError;
        uploadedPath = fileName;

        const { error: updateError } = await supabase
          .from("profiles")
          .update({
            avatar_url: fileName,
            full_name: trimmedName,
          })
          .eq("id", userId);

        if (updateError) throw updateError;

        setProfile(prev =>
          prev ? { ...prev, id: userId, avatar_url: fileName, full_name: trimmedName } : prev
        );
      } else {
        const { error } = await supabase
          .from("profiles")
          .update({ full_name: trimmedName })
          .eq("id", userId);

        if (error) throw error;
        setProfile(prev => (prev ? { ...prev, id: userId, full_name: trimmedName } : prev));
      }

      // Remove the old picture only after the new picture is saved.
      if (uploadedPath && previousAvatar && previousAvatar !== uploadedPath) {
        const { error: removeError } = await supabase.storage
          .from(AVATAR_BUCKET)
          .remove([previousAvatar]);
        if (removeError) console.warn("Could not delete old image:", removeError.message);
      }

      clearAvatarPreview();
      setShowEditProfileModal(false);
      setProfileNotice("Profile updated successfully.");
    } catch (err) {
      // Do not leave an unused upload behind when the profile update fails.
      if (uploadedPath) {
        try {
          await supabase.storage.from(AVATAR_BUCKET).remove([uploadedPath]);
        } catch {
          // Ignore cleanup errors.
        }
      }
      setAvatarError(err.message || "Could not update profile.");
    } finally {
      setNameSaving(false);
      setAvatarUploading(false);
    }
  };

  function renderPageContent() {
    if (activePage === "Drug Inventory") {
      return <Inventory role={profile.role} />;
    }
    if (activePage === "Stock Management") {
      return <StockManagement role={profile.role} onNavigateToInventory={() => setActivePage("Drug Inventory")} />;
    }
    if (activePage === "Expiry Tracking") {
      return <ExpiryTracking role={profile.role} />;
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
    if (activePage === "Staff Activity") {
      return <StaffActivity role={profile.role} profile={profile} />;
    }
    if (activePage === "About") {
      return <About role={profile.role} />;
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
              {copyrightText()} {APP_VERSION_LABEL}
            </p>
        </footer>
      </div>
    );
  }

  useEffect(() => {
    function handleClickOutside(e) {
      if (profileRef.current && !profileRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key !== "Escape") return;
      setProfileMenuOpen(false);
      setShowProfileViewModal(false);
      if (showEditProfileModal) closeEditProfileModal();
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showEditProfileModal, avatarPreview]);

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
          productId: p.id,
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
              productId: b.product_id,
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
        <aside className="bg-[#0e2a47] text-white w-72 flex-shrink-0 flex flex-col hidden lg:flex h-screen max-h-screen overflow-hidden">

          <div className="flex items-center gap-3 px-6 py-6 mb-4 border-b border-white/10 pb-4">
            <div className="w-12 h-12 bg-gradient-to-br from-[#0ea5a0] via-[#0d7c78] to-[#0e2a47] rounded-2xl flex items-center justify-center shadow-lg shadow-[0_0_20px_rgba(14,165,160,0.25)]">
              <Pill size={26} className="text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold tracking-tight text-white">PharmaTrack</h2>
              <span className="text-xs opacity-60 uppercase tracking-wider">Supply Management</span>
            </div>
          </div>

          <div className="px-4 mb-4 flex-1 min-h-0 overflow-y-auto sidebar-nav">
            <div className="text-[10px] uppercase tracking-widest text-gray-400 font-semibold mb-3 px-2">
              Main Menu
            </div>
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
              <div className="px-4 mb-4 flex-1 min-h-0 overflow-y-auto sidebar-nav">
                <div className="text-[10px] uppercase tracking-widest text-gray-400 font-semibold mb-3 px-2">
                  Main Menu
                </div>
                <nav className="space-y-1 pr-1">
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
                        <Icon size={18} className="flex-shrink-0" />
                        <span className="truncate">{item.name}</span>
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
                                setSearchOpen(false);
                                if (item.productId) {
                                  navigate(`/medicines/${item.productId}`);
                                }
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
                <div className="relative" ref={profileRef}>
                  <button
                    type="button"
                    onClick={() => setProfileMenuOpen(open => !open)}
                    aria-haspopup="menu"
                    aria-expanded={profileMenuOpen}
                    className="flex items-center gap-3 pl-3 border-l border-[#e2e8f0] rounded-xl py-1 pr-1 sm:pr-2 hover:bg-[#f8fafc] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0ea5a0]/50"
                  >
                    <div className="relative flex-shrink-0">
                      {profile?.avatar_url ? (
                        <img
                          src={getAvatarUrl()}
                          alt={`${displayName} profile picture`}
                          className="w-10 h-10 rounded-full border-2 border-white shadow-sm object-cover"
                        />
                      ) : (
                        <div className="w-10 h-10 bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0e2a47] rounded-full flex items-center justify-center text-xs font-bold text-white shadow-sm">
                          {displayName.charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="hidden sm:flex flex-col items-end text-right">
                      <strong className="text-sm text-gray-900 max-w-[10rem] truncate">{displayName}</strong>
                      <span className="text-xs text-gray-500">{roleLabel}</span>
                    </div>
                    <ChevronDown
                      size={16}
                      className={`hidden sm:block text-gray-400 transition-transform ${profileMenuOpen ? "rotate-180" : ""}`}
                    />
                  </button>

                  {/* Profile Popup */}
                  {profileMenuOpen && (
                    <div
                      role="menu"
                      className="fixed left-1/2 top-20 -translate-x-1/2 z-50 w-[calc(100vw-2rem)] max-w-[20rem] max-h-[calc(100dvh-6rem)] overflow-y-auto bg-white border border-[#e2e8f0] rounded-2xl shadow-xl animate-fade-in sm:absolute sm:left-auto sm:right-0 sm:top-[calc(100%+0.75rem)] sm:translate-x-0 sm:w-80 sm:max-h-none"
                    >
                      {/* Profile Header */}
                      <div className="relative bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0d7c78] px-5 pt-6 pb-5 text-center">
                        <div className="relative inline-block">
                          {profile?.avatar_url ? (
                            <img
                              src={getAvatarUrl()}
                              alt={`${displayName} profile picture`}
                              className="w-20 h-20 rounded-full border-4 border-white/90 shadow-lg object-cover"
                            />
                          ) : (
                            <div className="w-20 h-20 rounded-full border-4 border-white/90 bg-white/10 flex items-center justify-center text-2xl font-bold text-white shadow-lg">
                              {displayName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={openEditProfileModal}
                            aria-label="Edit profile"
                            className="absolute bottom-0 right-0 w-8 h-8 bg-[#0ea5a0] rounded-full flex items-center justify-center text-white shadow-md ring-2 ring-white/80 hover:bg-[#0d7c78] transition-colors"
                          >
                            <Camera size={14} />
                          </button>
                        </div>
                        <h3 className="mt-3 text-base font-bold text-white truncate">{displayName}</h3>
                        <p className="mt-0.5 text-xs text-white/75 flex items-center justify-center gap-1.5 min-w-0">
                          <Mail size={12} className="flex-shrink-0" />
                          <span className="truncate">{userEmail || "Email not available"}</span>
                        </p>
                        <span
                          className={`mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            profile?.role === "manager"
                              ? "bg-[#0ea5a0]/25 text-[#ccfbf1] border-[#2dd4bf]/40"
                              : "bg-blue-400/20 text-blue-100 border-blue-300/40"
                          }`}
                        >
                          <ShieldCheck size={12} />
                          {roleDisplay}
                        </span>
                      </div>

                      {/* Menu Items */}
                      <div className="p-2">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={openProfileViewModal}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-[#f8fafc] transition-colors"
                        >
                          <span className="w-9 h-9 rounded-xl bg-[#0ea5a0]/10 text-[#0d7c78] flex items-center justify-center flex-shrink-0">
                            <User size={16} />
                          </span>
                          <span className="flex-1 min-w-0">
                            <strong className="block text-sm font-semibold text-gray-900">My Profile</strong>
                            <span className="block text-xs text-gray-500">View your account details</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={openEditProfileModal}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-[#f8fafc] transition-colors"
                        >
                          <span className="w-9 h-9 rounded-xl bg-[#0ea5a0]/10 text-[#0d7c78] flex items-center justify-center flex-shrink-0">
                            <Edit3 size={16} />
                          </span>
                          <span className="flex-1 min-w-0">
                            <strong className="block text-sm font-semibold text-gray-900">Edit Profile</strong>
                            <span className="block text-xs text-gray-500">Change your name or picture</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setActivePage("Settings");
                            setProfileMenuOpen(false);
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-[#f8fafc] transition-colors"
                        >
                          <span className="w-9 h-9 rounded-xl bg-[#0ea5a0]/10 text-[#0d7c78] flex items-center justify-center flex-shrink-0">
                            <SettingsIcon size={16} />
                          </span>
                          <span className="flex-1 min-w-0">
                            <strong className="block text-sm font-semibold text-gray-900">Account Settings</strong>
                            <span className="block text-xs text-gray-500">Password and account options</span>
                          </span>
                        </button>
                        <div className="my-1 border-t border-[#e2e8f0]" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            supabase.auth.signOut();
                          }}
                          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <span className="w-9 h-9 rounded-xl bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                            <LogOut size={16} />
                          </span>
                          <span className="flex-1 min-w-0">
                            <strong className="block text-sm font-semibold">Sign Out</strong>
                            <span className="block text-xs text-red-400">End your session safely</span>
                          </span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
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

    {showProfileViewModal && (
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="My Profile"
      >
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          onClick={() => setShowProfileViewModal(false)}
        />
        <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md border border-[#e2e8f0] overflow-hidden animate-fade-in">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2e8f0]">
            <h3 className="text-lg font-bold text-gray-900">My Profile</h3>
            <button
              type="button"
              onClick={() => setShowProfileViewModal(false)}
              aria-label="Close profile"
              className="p-2 rounded-xl text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-6 space-y-5">
            <div className="flex flex-col items-center text-center">
              {profile?.avatar_url ? (
                <img
                  src={getAvatarUrl()}
                  alt={`${displayName} profile picture`}
                  className="w-24 h-24 rounded-full border-4 border-[#e2e8f0] shadow-md object-cover"
                />
              ) : (
                <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0e2a47] flex items-center justify-center text-3xl font-bold text-white shadow-md">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <h4 className="mt-3 text-lg font-bold text-gray-900">{displayName}</h4>
              <span
                className={`mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                  profile?.role === "manager"
                    ? "bg-green-100 text-green-700 border-green-200"
                    : "bg-blue-100 text-blue-700 border-blue-200"
                }`}
              >
                <ShieldCheck size={12} />
                {roleDisplay}
              </span>
            </div>

            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <Mail size={15} className="text-gray-400 flex-shrink-0" />
                <span className="text-gray-500">Email</span>
                <span className="ml-auto text-gray-800 font-medium truncate max-w-[60%]">
                  {userEmail || "Not available"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck size={15} className="text-gray-400 flex-shrink-0" />
                <span className="text-gray-500">Account role</span>
                <span className="ml-auto text-gray-800 font-medium">{roleDisplay}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 px-6 py-4 border-t border-[#e2e8f0] bg-[#f8fafc]">
            <button
              type="button"
              onClick={() => setShowProfileViewModal(false)}
              className="px-5 py-2.5 text-sm text-gray-600 hover:bg-[#eef2f7] rounded-xl transition-colors"
            >
              Close
            </button>
            <button type="button" onClick={openEditProfileModal} className="btn-primary px-5 py-2.5 text-sm">
              <Edit3 size={14} className="mr-2" />
              Edit Profile
            </button>
          </div>
        </div>
      </div>
    )}

    {showEditProfileModal && (
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Edit Profile"
      >
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={closeEditProfileModal} />
        <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md border border-[#e2e8f0] max-h-[90vh] overflow-y-auto animate-fade-in">
          <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2e8f0]">
            <div>
              <h3 className="text-lg font-bold text-gray-900">Edit Profile</h3>
              <p className="text-xs text-gray-500 mt-0.5">Update your name and profile picture.</p>
            </div>
            <button
              type="button"
              onClick={closeEditProfileModal}
              aria-label="Close edit profile"
              className="p-2 rounded-xl text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleUpdateProfile} className="p-6 space-y-5">
            {/* Profile Picture Section */}
            <div className="flex flex-col items-center gap-3">
              <div className="relative w-28 h-28">
                {editingAvatar && avatarPreview ? (
                  <img
                    src={avatarPreview}
                    alt="Selected profile picture preview"
                    className="w-28 h-28 rounded-full object-cover border-4 border-[#0ea5a0] shadow-md"
                  />
                ) : profile?.avatar_url ? (
                  <img
                    src={getAvatarUrl()}
                    alt="Current profile picture"
                    className="w-28 h-28 rounded-full object-cover border-4 border-[#e2e8f0] shadow-md"
                  />
                ) : (
                  <div className="w-28 h-28 rounded-full bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0e2a47] flex items-center justify-center text-3xl font-bold text-white border-4 border-[#e2e8f0] shadow-md">
                    {displayName.charAt(0).toUpperCase()}
                  </div>
                )}
                <label
                  title="Upload a profile picture"
                  className={`absolute bottom-0 right-0 w-9 h-9 bg-[#0ea5a0] rounded-full flex items-center justify-center text-white shadow-lg ring-2 ring-white cursor-pointer hover:bg-[#0d7c78] transition-colors ${
                    avatarUploading ? "pointer-events-none opacity-70" : ""
                  }`}
                >
                  <Camera size={15} />
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    className="hidden"
                    onChange={handleAvatarFileChange}
                    disabled={avatarUploading || avatarRemoving}
                  />
                </label>
                {(avatarUploading || avatarRemoving) && (
                  <div className="absolute inset-0 rounded-full bg-black/40 flex items-center justify-center">
                    <div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  </div>
                )}
              </div>

              <p className="text-xs text-gray-500 text-center">JPG, PNG or WebP. Maximum 2 MB.</p>

              <div className="flex items-center gap-2">
                <label
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#e2e8f0] bg-white text-gray-700 hover:bg-[#f8fafc] cursor-pointer transition-colors ${
                    avatarUploading || avatarRemoving ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  {profile?.avatar_url && !(editingAvatar && avatarPreview) ? "Change photo" : "Upload photo"}
                  <input
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp"
                    className="hidden"
                    onChange={handleAvatarFileChange}
                    disabled={avatarUploading || avatarRemoving}
                  />
                </label>
                {(profile?.avatar_url || (editingAvatar && avatarPreview)) && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={avatarUploading || avatarRemoving}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-100 bg-red-50 text-red-600 hover:bg-red-100 transition-colors disabled:opacity-60"
                  >
                    <Trash2 size={13} />
                    {avatarRemoving ? "Removing..." : (editingAvatar && avatarPreview ? "Discard" : "Remove photo")}
                  </button>
                )}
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
            {avatarSuccess && (
              <div className="p-3 rounded-lg bg-green-50 border border-green-100 text-green-700 text-xs flex items-center gap-2">
                <CheckCircle2 size={14} className="flex-shrink-0" />
                {avatarSuccess}
              </div>
            )}

            {/* Full name */}
            <div>
              <label
                htmlFor="profile-full-name"
                className="block text-sm font-semibold text-gray-700 mb-2"
              >
                Full Name
              </label>
              <input
                id="profile-full-name"
                type="text"
                className="input-field"
                value={newFullName}
                onChange={e => setNewFullName(e.target.value)}
                placeholder="Enter your full name"
                maxLength={100}
                disabled={nameSaving}
                required
              />
            </div>

            {/* Read-only account details */}
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 space-y-3 text-sm">
              <div className="flex items-center gap-2">
                <Mail size={15} className="text-gray-400 flex-shrink-0" />
                <span className="text-gray-500">Email</span>
                <span className="ml-auto text-gray-800 font-medium truncate max-w-[60%]">
                  {userEmail || "Not available"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck size={15} className="text-gray-400 flex-shrink-0" />
                <span className="text-gray-500">Account role</span>
                <span className="ml-auto text-gray-800 font-medium">{roleDisplay}</span>
              </div>
              <p className="text-[11px] text-gray-400">Your role is set by your administrator and cannot be changed here.</p>
            </div>

            {/* Buttons */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={closeEditProfileModal}
                className="px-5 py-2.5 text-sm text-gray-600 hover:bg-[#f1f5f9] rounded-xl transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-primary px-5 py-2.5 text-sm"
                disabled={nameSaving || avatarUploading || avatarRemoving}
              >
                {nameSaving || avatarUploading ? (
                  "Saving..."
                ) : (
                  <>
                    <Save size={14} className="mr-2" /> Save Changes
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    )}

    {profileNotice && (
      <div
        role="status"
        className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] flex items-center gap-2 bg-[#0e2a47] text-white text-sm font-medium px-4 py-3 rounded-xl shadow-xl animate-fade-in"
      >
        <CheckCircle2 size={18} className="text-[#2dd4bf]" />
        {profileNotice}
      </div>
    )}

    </div>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const activePage = searchParams.get("view") || "Dashboard";
  const setActivePage = (page) => {
    const currentPage = searchParams.get("view") || "Dashboard";
    if (currentPage === page) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (page && page !== "Dashboard") next.set("view", page);
      else next.delete("view");
      if (page !== "Settings") next.delete("section");
      return next;
    }, { replace: false });
  };
  const [authLoading, setAuthLoading] = useState(true);
  const authInitializedRef = useRef(false);
  const currentSessionRef = useRef(null);
  const currentProfileRef = useRef(null);

  const isNetworkError = (err) => {
    if (!err) return false;
    if (err instanceof TypeError) return true;
    const message = String(err.message || err);
    return /fetch|network|failed to fetch|aborted|timed out/i.test(message);
  };

  // Verify a session against Supabase and load the real profile from the
  // profiles table. Only after verification may the session be used.
  const verifyAndApplySession = useCallback(async (candidateSession) => {
    if (!candidateSession) {
      currentSessionRef.current = null;
      currentProfileRef.current = null;
      setSession(null);
      setProfile(null);
      setAuthLoading(false);
      return;
    }

    // Validate the access token before trusting the session.
    let validatedUser;
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData?.user) throw userError || new Error("no user");
      validatedUser = userData.user;
    } catch (err) {
      // A network failure must not destroy a potentially valid session.
      if (!isNetworkError(err)) {
        await supabase.auth.signOut();
      }
      currentSessionRef.current = null;
      currentProfileRef.current = null;
      setSession(null);
      setProfile(null);
      setAuthLoading(false);
      return;
    }

    if (validatedUser.id !== candidateSession.user?.id) {
      await supabase.auth.signOut();
      currentSessionRef.current = null;
      currentProfileRef.current = null;
      setSession(null);
      setProfile(null);
      setAuthLoading(false);
      return;
    }

    // Load the real role from the profiles table. Try full, then fallbacks.
    let loadedProfile = null;
    const full = await supabase
      .from("profiles")
      .select("id, full_name, role, is_active, avatar_url, created_at, updated_at")
      .eq("id", validatedUser.id)
      .single();
    if (!full.error && full.data) {
      loadedProfile = full.data;
    } else {
      const withAvatar = await supabase
        .from("profiles")
        .select("id, full_name, role, is_active, avatar_url")
        .eq("id", validatedUser.id)
        .single();
      if (!withAvatar.error && withAvatar.data) {
        loadedProfile = withAvatar.data;
      } else {
        const minimal = await supabase
          .from("profiles")
          .select("id, full_name, role, is_active")
          .eq("id", validatedUser.id)
          .single();
        if (!minimal.error && minimal.data) {
          loadedProfile = minimal.data;
        }
      }
    }

    if (loadedProfile && !loadedProfile.id) {
      loadedProfile.id = validatedUser.id;
    }

    if (loadedProfile?.is_active === false) {
      await supabase.auth.signOut();
      currentSessionRef.current = null;
      currentProfileRef.current = null;
      setSession(null);
      setProfile(null);
      setAuthLoading(false);
      return;
    }

    const allowed = ["manager", "staff"];
    const profileErrors = [full.error].filter(Boolean);
    const missingProfile = profileErrors.some((err) =>
      err.code === "PGRST116" || /no rows/i.test(err.message || "")
    );
    const profileNetworkError = profileErrors.some(isNetworkError);

    if (!loadedProfile || !allowed.includes(loadedProfile.role)) {
      // Missing profile or invalid role: do not grant access. A network failure
      // alone does not sign the user out; the session can be restored later.
      if (missingProfile || !profileNetworkError) {
        await supabase.auth.signOut();
      }
      currentSessionRef.current = null;
      currentProfileRef.current = null;
      setSession(null);
      setProfile(null);
      setAuthLoading(false);
      return;
    }

    currentSessionRef.current = candidateSession;
    currentProfileRef.current = loadedProfile;
    setSession(candidateSession);
    setProfile(loadedProfile);
    setAuthLoading(false);
  }, []);

  // Listen to auth state changes (handles sign-out and session restoration)
  useEffect(() => {
    let active = true;

    const applySession = async (candidateSession, force = false) => {
      if (!active) return;
      if (!authInitializedRef.current) authInitializedRef.current = true;

      const hasSession = !!currentSessionRef.current && !!currentProfileRef.current;
      const differentUser =
        !!candidateSession?.user?.id &&
        candidateSession.user.id !== currentSessionRef.current?.user?.id;

      if (force || !hasSession || differentUser) {
        await verifyAndApplySession(candidateSession);
      } else if (candidateSession) {
        currentSessionRef.current = candidateSession;
        setSession(candidateSession);
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (!active) return;

      if (event === "SIGNED_OUT") {
        authInitializedRef.current = true;
        currentSessionRef.current = null;
        currentProfileRef.current = null;
        setSession(null);
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      if (event === "TOKEN_REFRESHED") {
        if (newSession) {
          currentSessionRef.current = newSession;
          setSession(newSession);
        }
        return;
      }

      if (
        event === "INITIAL_SESSION" ||
        event === "SIGNED_IN" ||
        event === "USER_UPDATED"
      ) {
        await applySession(newSession ?? null, event === "INITIAL_SESSION");
        return;
      }
    });

    // Fallback in case INITIAL_SESSION is not emitted.
    supabase.auth.getSession().then(({ data }) => {
      if (!active || authInitializedRef.current) return;
      authInitializedRef.current = true;
      verifyAndApplySession(data?.session ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [verifyAndApplySession]);

  // Handle successful login from the Login page
  const handleLogin = async ({ user, profile: userProfile }) => {
    try {
      const { data: fullSession } = await supabase.auth.getSession();
      const nextSession = fullSession?.session ?? { user };
      currentSessionRef.current = nextSession;
      currentProfileRef.current = userProfile;
      setSession(nextSession);
    } catch {
      const nextSession = { user };
      currentSessionRef.current = nextSession;
      currentProfileRef.current = userProfile;
      setSession(nextSession);
    }
    setProfile(userProfile);
    authInitializedRef.current = true;
    setAuthLoading(false);
  };

  // Show a neutral loading screen while Supabase restores and verifies the
  // session. Do not show the Login page until authentication is resolved.
  if (authLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#e2e8f0] border-t-[#0ea5a0]" />
          <p className="text-sm font-medium text-gray-500">
            Restoring your session...
          </p>
        </div>
      </div>
    );
  }

  if (!session || !profile) {
    return (
      <Routes>
        <Route
          path="/login"
          element={
            <div className="flex h-screen items-center justify-center bg-gray-50">
              <Login onLogin={handleLogin} />
            </div>
          }
        />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  if (profile?.role === "staff") {
    return (
      <Routes>
        <Route
          path="/login"
          element={
            <div className="flex h-screen items-center justify-center bg-gray-50">
              <Login onLogin={handleLogin} />
            </div>
          }
        />
        <Route
          path="/medicines/:id"
          element={<MedicineDetails role={profile.role} profile={profile} session={session} />}
        />
        <Route
          path="/*"
          element={
            <StaffDashboard
              profile={profile}
              setProfile={setProfile}
              session={session}
            />
          }
        />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route
        path="/login"
        element={
          <div className="flex h-screen items-center justify-center bg-gray-50">
            <Login onLogin={handleLogin} />
          </div>
        }
      />
      <Route
        path="/medicines/:id"
        element={<MedicineDetails role={profile.role} profile={profile} session={session} />}
      />
      <Route
        path="/*"
        element={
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
        }
      />
    </Routes>
  );
}

export default App;
