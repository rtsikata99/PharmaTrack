import { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "../services/supabase";
import {
  CalendarClock,
  Pill,
  Package,
  AlertTriangle,
  Clock,
  ShieldAlert,
  Trash2,
  X,
  User,
  Search,
  Filter,
  Download,
  ChevronRight,
  Eye,
  Edit,
  Plus,
  Download as DownloadIcon,
  FileText,
  BarChart3,
} from "lucide-react";

const MS_PER_DAY = 1000 * 60 * 60 * 24;

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function formatDateOnly(dateStr) {
  if (!dateStr) return "-";
  return new Date(dateStr + "T00:00:00").toLocaleDateString();
}

function daysRemaining(expiryDate) {
  if (!expiryDate) return null;
  const today = startOfToday();
  const expiry = new Date(expiryDate + "T00:00:00").getTime();
  return Math.ceil((expiry - today) / MS_PER_DAY);
}

function classifyExpiry(expiryDate) {
  const days = daysRemaining(expiryDate);
  if (days === null) return { label: "Unknown", level: "info", color: "bg-gray-100 text-gray-700", days };
  if (days < 0) return { label: "Expired", level: "error", color: "bg-red-50 text-red-700 border border-red-100", days };
  if (days <= 30) return { label: "Critical", level: "error", color: "bg-red-100 text-red-700 border border-red-100", days };
  if (days <= 60) return { label: "Warning", level: "warning", color: "bg-amber-100 text-amber-700 border border-amber-100", days };
  if (days <= 90) return { label: "Upcoming", level: "info", color: "bg-blue-100 text-blue-700 border border-blue-100", days };
  return { label: "Safe", level: "success", color: "bg-green-100 text-green-700 border border-green-100", days };
}

function currency(value) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).valueOf
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value || 0)
    : `$${(value || 0).toFixed(2)}`;
}

function ExpiryTracking({ role }) {
  const isManager = role === "manager";
  const [profile, setProfile] = useState(null);

  // Load current user profile for audit logging
  useEffect(() => {
    async function loadProfile() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          const { data: profileData } = await supabase
            .from("profiles")
            .select("id, full_name, role")
            .eq("id", session.user.id)
            .single();
          if (profileData) setProfile(profileData);
        }
      } catch {
        // Profile load failure is non-fatal
      }
    }
    loadProfile();
  }, []);

  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [movements, setMovements] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  // UI state
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [dateRangeFilter, setDateRangeFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  // Action modals
  const [quarantineBatchId, setQuarantineBatchId] = useState(null);
  const [disposeBatchId, setDisposeBatchId] = useState(null);
  const [returnBatchId, setReturnBatchId] = useState(null);
  const [quarantineQty, setQuarantineQty] = useState("");
  const [disposeQty, setDisposeQty] = useState("");
  const [returnQty, setReturnQty] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState({ text: "", type: "info" });

  const showMsg = (text, type = "info") => {
    setMessage({ text, type });
    setTimeout(() => setMessage({ text: "", type: "info" }), 5000);
  };

  // Load data
  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        setLoading(true);
        const [pRes, bRes, mRes, sRes] = await Promise.all([
          supabase.from("products").select("*").order("generic_name"),
          supabase.from("product_batches").select("*").order("expiry_date", { ascending: true }),
          supabase.from("stock_movements").select("*").order("created_at", { ascending: false }).limit(100),
          supabase.from("suppliers").select("*").order("name"),
        ]);

        if (pRes.error) throw pRes.error;
        if (bRes.error) throw bRes.error;
        if (mRes.error) throw mRes.error;
        if (sRes.error) throw sRes.error;

        if (active) {
          setProducts(pRes.data || []);
          setBatches(bRes.data || []);
          setMovements(mRes.data || []);
          setSuppliers(sRes.data || []);
        }
      } catch (err) {
        if (active) {
          setError(err.message || "Could not load expiry tracking data.");
          showMsg(err.message || "Failed to load data.", "error");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => { active = false; };
  }, []);

  // Product lookup
  const productMap = useMemo(() => {
    const map = {};
    products.forEach(p => { map[p.id] = p; });
    return map;
  }, [products]);

  // Supplier lookup
  const supplierMap = useMemo(() => {
    const map = {};
    suppliers.forEach(s => { map[s.id] = s; });
    return map;
  }, [suppliers]);

  // Classified batches
  const classifiedBatches = useMemo(() => {
    return (batches || []).map(batch => {
      const product = productMap[batch.product_id];
      const classification = classifyExpiry(batch.expiry_date);
      const stockValue = Number(batch.quantity_on_hand || 0) * Number(batch.unit_cost || 0);
      return {
        ...batch,
        product,
        classification,
        stockValue,
      };
    });
  }, [batches, productMap]);

  // Filtered batches
  const filteredBatches = useMemo(() => {
    const today = startOfToday();
    const range30 = new Date(today + 30 * MS_PER_DAY);
    const range60 = new Date(today + 60 * MS_PER_DAY);
    const range90 = new Date(today + 90 * MS_PER_DAY);

    return classifiedBatches.filter(batch => {
      // Search
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const productName = (batch.product?.generic_name || "").toLowerCase();
        const brandName = (batch.product?.brand_name || "").toLowerCase();
        const batchNum = (batch.batch_number || "").toLowerCase();
        if (!productName.includes(term) && !brandName.includes(term) && !batchNum.includes(term)) {
          return false;
        }
      }

      // Status filter
      if (statusFilter !== "all") {
        const days = daysRemaining(batch.expiry_date);
        if (statusFilter === "expired" && !(days !== null && days < 0)) return false;
        if (statusFilter === "critical" && !(days !== null && days >= 0 && days <= 30)) return false;
        if (statusFilter === "warning" && !(days !== null && days > 30 && days <= 60)) return false;
        if (statusFilter === "upcoming" && !(days !== null && days > 60 && days <= 90)) return false;
        if (statusFilter === "safe" && !(days !== null && days > 90)) return false;
      }

      // Supplier filter
      if (supplierFilter !== "all" && batch.supplier !== supplierFilter) return false;

      // Date range filter
      if (dateRangeFilter !== "all") {
        const days = daysRemaining(batch.expiry_date);
        if (dateRangeFilter === "expired" && !(days !== null && days < 0)) return false;
        if (dateRangeFilter === "30days" && !(days !== null && days >= 0 && days <= 30)) return false;
        if (dateRangeFilter === "60days" && !(days !== null && days > 30 && days <= 60)) return false;
        if (dateRangeFilter === "90days" && !(days !== null && days > 60 && days <= 90)) return false;
      }

      return true;
    });
  }, [classifiedBatches, searchTerm, statusFilter, supplierFilter, dateRangeFilter]);

  // Summary stats
  const stats = useMemo(() => {
    const today = startOfToday();
    const expired = classifiedBatches.filter(b => {
      const d = daysRemaining(b.expiry_date);
      return d !== null && d < 0;
    });
    const critical30 = classifiedBatches.filter(b => {
      const d = daysRemaining(b.expiry_date);
      return d !== null && d >= 0 && d <= 30;
    });
    const warning60 = classifiedBatches.filter(b => {
      const d = daysRemaining(b.expiry_date);
      return d !== null && d > 30 && d <= 60;
    });
    const upcoming90 = classifiedBatches.filter(b => {
      const d = daysRemaining(b.expiry_date);
      return d !== null && d > 60 && d <= 90;
    });
    const atRisk = [...expired, ...critical30, ...warning60, ...upcoming90];
    const unitsAtRisk = atRisk.reduce((sum, b) => sum + Number(b.quantity_on_hand || 0), 0);
    const valueAtRisk = atRisk.reduce((sum, b) => sum + (Number(b.quantity_on_hand || 0) * Number(b.unit_cost || 0)), 0);

    return [
      { title: "Expired Batches", value: expired.length, color: "bg-red-50 text-red-700 border border-red-100", icon: AlertTriangle, subtitle: "Batches past expiry date" },
      { title: "Expiring ≤30 Days", value: critical30.length, color: "bg-red-100 text-red-700 border border-red-100", icon: Clock, subtitle: "Critical expiry window" },
      { title: "Expiring ≤60 Days", value: warning60.length, color: "bg-amber-100 text-amber-700 border border-amber-100", icon: ShieldAlert, subtitle: "Warning expiry window" },
      { title: "Expiring ≤90 Days", value: upcoming90.length, color: "bg-blue-100 text-blue-700 border border-blue-100", icon: CalendarClock, subtitle: "Upcoming expiry window" },
      { title: "Units at Risk", value: unitsAtRisk, color: "bg-orange-50 text-orange-700 border border-orange-100", icon: Package, subtitle: "Total quantity affected" },
      { title: "Est. Value at Risk", value: currency(valueAtRisk), color: "bg-purple-50 text-purple-700 border border-purple-100", icon: FileText, subtitle: "Estimated inventory cost" },
    ];
  }, [classifiedBatches]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredBatches.length / pageSize));
  const paginatedBatches = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredBatches.slice(start, start + pageSize);
  }, [filteredBatches, currentPage, pageSize]);

  // Alert centre
  const alerts = useMemo(() => {
    const today = startOfToday();
    const alertList = [];
    classifiedBatches.forEach(batch => {
      const days = daysRemaining(batch.expiry_date);
      if (days === null) return;
      const product = batch.product;
      if (!product) return;

      if (days < 0) {
        alertList.push({
          id: `expired-${batch.id}`,
          medicine: product.generic_name,
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          quantity: batch.quantity_on_hand,
          level: "error",
          label: "Expired",
          type: "expiry",
        });
      } else if (days <= 30) {
        alertList.push({
          id: `critical-${batch.id}`,
          medicine: product.generic_name,
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          quantity: batch.quantity_on_hand,
          level: "error",
          label: "Critical (≤30 days)",
          type: "expiry",
        });
      } else if (days <= 60) {
        alertList.push({
          id: `warning-${batch.id}`,
          medicine: product.generic_name,
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          quantity: batch.quantity_on_hand,
          level: "warning",
          label: "Warning (31-60 days)",
          type: "expiry",
        });
      } else if (days <= 90) {
        alertList.push({
          id: `upcoming-${batch.id}`,
          medicine: product.generic_name,
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          quantity: batch.quantity_on_hand,
          level: "info",
          label: "Upcoming (61-90 days)",
          type: "expiry",
        });
      }
    });
    return alertList.sort((a, b) => {
      const order = { error: 0, warning: 1, info: 2 };
      return (order[a.level] || 99) - (order[b.level] || 99);
    });
  }, [classifiedBatches]);

  // Action handlers
  const handleQuarantine = async (e) => {
    e.preventDefault();
    if (!quarantineBatchId || !quarantineQty) return;
    setActionLoading(true);
    try {
      const qty = Number(quarantineQty);
      const batch = batches.find(b => b.id === quarantineBatchId);
      if (!batch || qty > Number(batch.quantity_on_hand)) {
        showMsg("Invalid quantity for quarantine.", "error");
        return;
      }

      // Record stock movement
      const { error: moveError } = await supabase
        .from("stock_movements")
        .insert({
          batch_id: quarantineBatchId,
          movement_type: "damaged",
          quantity: qty,
          notes: "Quarantined due to expiry",
          created_by: profile?.id,
        });
      if (moveError) throw moveError;

      // Update batch quantity
      const { error: updError } = await supabase
        .from("product_batches")
        .update({ quantity_on_hand: Number(batch.quantity_on_hand) - qty })
        .eq("id", quarantineBatchId);
      if (updError) throw updError;

      // Log expiry action
      await supabase.from("expiry_action_log").insert({
        batch_id: quarantineBatchId,
        action_type: "quarantined",
        quantity_affected: qty,
        notes: "Batch quarantined due to expiry",
        performed_by: profile?.id,
      });

      showMsg("Batch quarantined successfully.", "success");
      setQuarantineBatchId(null);
      setQuarantineQty("");
      // Refresh data
      window.location.reload();
    } catch (err) {
      showMsg(err.message || "Failed to quarantine batch.", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleDispose = async (e) => {
    e.preventDefault();
    if (!disposeBatchId || !disposeQty) return;
    setActionLoading(true);
    try {
      const qty = Number(disposeQty);
      const batch = batches.find(b => b.id === disposeBatchId);
      if (!batch || qty > Number(batch.quantity_on_hand)) {
        showMsg("Invalid quantity for disposal.", "error");
        return;
      }

      const { error: moveError } = await supabase
        .from("stock_movements")
        .insert({
          batch_id: disposeBatchId,
          movement_type: "expired",
          quantity: qty,
          notes: "Expired stock disposed",
          created_by: profile?.id,
        });
      if (moveError) throw moveError;

      const { error: updError } = await supabase
        .from("product_batches")
        .update({ quantity_on_hand: Number(batch.quantity_on_hand) - qty })
        .eq("id", disposeBatchId);
      if (updError) throw updError;

      await supabase.from("expiry_action_log").insert({
        batch_id: disposeBatchId,
        action_type: "disposed",
        quantity_affected: qty,
        notes: "Expired stock disposed",
        performed_by: profile?.id,
      });

      showMsg("Batch disposal recorded.", "success");
      setDisposeBatchId(null);
      setDisposeQty("");
      window.location.reload();
    } catch (err) {
      showMsg(err.message || "Failed to record disposal.", "error");
    } finally {
      setActionLoading(false);
    }
  };

  const handleReturn = async (e) => {
    e.preventDefault();
    if (!returnBatchId || !returnQty) return;
    setActionLoading(true);
    try {
      const qty = Number(returnQty);
      const batch = batches.find(b => b.id === returnBatchId);
      if (!batch || qty > Number(batch.quantity_on_hand)) {
        showMsg("Invalid quantity for return.", "error");
        return;
      }

      const { error: moveError } = await supabase
        .from("stock_movements")
        .insert({
          batch_id: returnBatchId,
          movement_type: "return",
          quantity: qty,
          notes: "Returned to supplier due to expiry",
          created_by: profile?.id,
        });
      if (moveError) throw moveError;

      const { error: updError } = await supabase
        .from("product_batches")
        .update({ quantity_on_hand: Number(batch.quantity_on_hand) - qty })
        .eq("id", returnBatchId);
      if (updError) throw updError;

      await supabase.from("expiry_action_log").insert({
        batch_id: returnBatchId,
        action_type: "returned_to_supplier",
        quantity_affected: qty,
        notes: "Returned to supplier due to expiry",
        performed_by: profile?.id,
      });

      showMsg("Supplier return recorded.", "success");
      setReturnBatchId(null);
      setReturnQty("");
      window.location.reload();
    } catch (err) {
      showMsg(err.message || "Failed to record return.", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // CSV Export
  const handleExportCSV = () => {
    const headers = ["Medicine", "Generic Name", "Batch Number", "Quantity", "Expiry Date", "Days Remaining", "Supplier", "Unit Cost", "Est. Value", "Status"];
    const rows = filteredBatches.map(b => {
      const product = b.product;
      const cls = b.classification;
      return [
        product?.generic_name || "Unknown",
        product?.generic_name || "",
        b.batch_number || "-",
        b.quantity_on_hand || 0,
        b.expiry_date || "-",
        cls.days !== null ? cls.days : "-",
        b.supplier || "-",
        currency(b.unit_cost || 0),
        currency(b.stockValue || 0),
        cls.label,
      ];
    });

    const csvContent = [
      headers.join(","),
      ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `expiry-report-${new Date().toISOString().split("T")[0]}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showMsg("Report exported to CSV.", "success");
  };

  // Get batch movements
  const getBatchMovements = (batchId) => {
    return (movements || [])
      .filter(m => m.batch_id === batchId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  };

  // Profile placeholder - passed from App, but we need it for created_by
  // We'll use auth user id from session if available, otherwise skip
  const { data: session } = supabase.auth.getSession(); // Not reactive, but acceptable for this context

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto space-y-8">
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

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-[#0d7c78] mb-2">
            Pharmacy Supply Chain
          </p>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Expiry Tracking</h1>
          <p className="text-gray-500 text-sm mt-1">
            Monitor medicine expiry dates, manage at-risk stock, and generate compliance reports.
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-2 btn-primary px-4 py-2 text-sm"
            disabled={loading}
          >
            <DownloadIcon size={16} /> Export CSV
          </button>
          <button
            onClick={() => window.location.reload()}
            className="btn-ghost px-4 py-2 text-sm text-[#0d7c78] hover:bg-[#f8fafc] rounded-xl"
          >
            <Clock size={16} className="mr-2" /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="h-96 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-4 border-[#0d7c78] border-t-transparent rounded-full animate-spin" />
            <p className="text-gray-500 text-sm">Loading expiry data...</p>
          </div>
        </div>
      ) : (
        <>
          {/* Overview Dashboard */}
          <section>
            <h2 className="text-lg font-bold text-gray-900 mb-6">Expiry Overview</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4 mb-8">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.title} className="stat-card">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider">{stat.title}</p>
                        <p className="text-xs text-gray-500 mt-1">{stat.subtitle}</p>
                      </div>
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shadow-sm ${stat.color}`}>
                        <Icon size={18} />
                      </div>
                    </div>
                    <h2 className="text-2xl font-bold text-gray-900">{stat.value}</h2>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Expiry Alert Centre */}
          <section>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <ShieldAlert size={20} className="text-[#0d7c78]" />
                  Expiry Alert Centre
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  Batches requiring attention based on configured thresholds.
                </p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                alerts.length > 0 ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
              }`}>
                {alerts.length} active alert{alerts.length !== 1 ? "s" : ""}
              </span>
            </div>

            {alerts.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-[#e2e8f0] rounded-2xl">
                <ShieldAlert size={48} className="mx-auto mb-4 text-gray-300" />
                <p className="text-gray-400 text-sm font-medium">No active expiry alerts.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table w-full">
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th>Batch</th>
                      <th>Expiry Date</th>
                      <th>Qty</th>
                      <th>Alert Level</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alerts.map(alert => (
                      <tr key={alert.id} className="hover:bg-[#f8fafc]">
                        <td>
                          <p className="text-sm font-medium text-gray-900">{alert.medicine}</p>
                        </td>
                        <td>
                          <p className="text-sm text-gray-900 font-mono">{alert.batchNumber}</p>
                        </td>
                        <td>
                          <p className="text-sm text-gray-600">{formatDateOnly(alert.expiryDate)}</p>
                        </td>
                        <td>
                          <p className="text-sm font-medium text-gray-900">{alert.quantity}</p>
                        </td>
                        <td>
                          <span className={`px-2 py-1 rounded text-xs font-medium ${
                            alert.level === "error" ? "bg-red-100 text-red-700" : alert.level === "warning" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"
                          }`}>
                            {alert.label}
                          </span>
                        </td>
                        <td>
                          <button
                            onClick={() => setSelectedBatch(batches.find(b => b.batch_number === alert.batchNumber))}
                            className="text-xs text-[#0d7c78] hover:underline"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Monitoring Table */}
          <section>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900">Batch Monitoring</h2>
                <p className="text-sm text-gray-500 mt-1">
                  {filteredBatches.length} batch{filteredBatches.length !== 1 ? "es" : ""} found
                </p>
              </div>

              <div className="flex gap-3 w-full lg:w-auto">
                <div className="relative flex-1 max-w-sm">
                  <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    placeholder="Search medicine or batch number..."
                    className="input-field pl-10 pr-4"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  className="select-field"
                >
                  <option value="all">All Statuses</option>
                  <option value="expired">Expired</option>
                  <option value="critical">Critical (≤30 days)</option>
                  <option value="warning">Warning (31-60 days)</option>
                  <option value="upcoming">Upcoming (61-90 days)</option>
                  <option value="safe">Safe (>90 days)</option>
                </select>

                <select
                  value={supplierFilter}
                  onChange={e => setSupplierFilter(e.target.value)}
                  className="select-field"
                >
                  <option value="all">All Suppliers</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.name || s.id}>{s.name || "Unknown Supplier"}</option>
                  ))}
                </select>
              </div>
            </div>

            {filteredBatches.length === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-[#e2e8f0] rounded-2xl">
                <Package size={48} className="mx-auto mb-4 text-gray-300" />
                <p className="text-gray-400 text-sm font-medium">No batches match your filters.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table w-full">
                  <thead>
                    <tr>
                      <th>Medicine / Generic</th>
                      <th>Batch Number</th>
                      <th>Quantity</th>
                      <th>Mfg. Date</th>
                      <th>Expiry Date</th>
                      <th>Days Left</th>
                      <th>Supplier</th>
                      <th>Unit Cost</th>
                      <th>Est. Value</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedBatches.map(batch => {
                      const product = batch.product;
                      const cls = batch.classification;
                      return (
                        <tr key={batch.id} className="hover:bg-[#f8fafc] group">
                          <td>
                            <div className="flex items-center gap-3 cursor-pointer" onClick={() => setSelectedBatch(batch)}>
                              <div className="w-8 h-8 rounded-full bg-[#0ea5a0]/10 flex items-center justify-center text-[#0d7c78] font-bold">
                                {(product?.generic_name || "?").charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-gray-900">{product?.generic_name || "Unknown"}</p>
                                <p className="text-xs text-gray-500">{product?.brand_name ? `Brand: ${product.brand_name}` : "No brand"}</p>
                              </div>
                            </div>
                          </td>
                          <td>
                            <p className="text-sm font-medium text-gray-900 font-mono">{batch.batch_number || "-"}</p>
                          </td>
                          <td>
                            <p className={`text-sm font-medium ${batch.quantity_on_hand === 0 ? "text-red-600" : "text-gray-900"}`}>
                              {batch.quantity_on_hand || 0}
                            </p>
                          </td>
                          <td>
                            <p className="text-sm text-gray-600">{formatDateOnly(batch.manufacturing_date)}</p>
                          </td>
                          <td>
                            <p className="text-sm font-medium text-gray-900">{formatDateOnly(batch.expiry_date)}</p>
                          </td>
                          <td>
                            <span className={`text-xs font-bold ${
                              cls.days !== null && cls.days < 0 ? "text-red-600" :
                              cls.days !== null && cls.days <= 30 ? "text-orange-600" :
                              "text-gray-700"
                            }`}>
                              {cls.days !== null ? cls.days : "-"} day{cls.days !== 1 && cls.days !== null ? "s" : ""}
                            </span>
                          </td>
                          <td>
                            <p className="text-sm text-gray-600">{batch.supplier || "-"}</p>
                          </td>
                          <td>
                            <p className="text-sm text-gray-600 font-mono">{currency(batch.unit_cost || 0)}</p>
                          </td>
                          <td>
                            <p className="text-sm font-medium text-gray-900">{currency(batch.stockValue || 0)}</p>
                          </td>
                          <td>
                            <span className={`px-2.5 py-1 rounded text-xs font-medium border ${cls.color.split(" ")[0]}`}>
                              {cls.label}
                            </span>
                          </td>
                          <td>
                            <div className="flex gap-2">
                              <button
                                onClick={() => setSelectedBatch(batch)}
                                className="p-2 text-gray-500 hover:text-[#0d7c78] hover:bg-[#f8fafc] rounded-lg transition-colors" title="View details"
                              >
                                <Eye size={16} />
                              </button>
                              {isManager && batch.quantity_on_hand > 0 && (
                                <button
                                  onClick={() => {
                                    setQuarantineBatchId(batch.id);
                                    setQuarantineQty(batch.quantity_on_hand.toString());
                                  }}
                                  className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors" title="Quarantine"
                                >
                                  <AlertTriangle size={16} />
                                </button>
                              )}
                              {isManager && (
                                <button
                                  onClick={() => {
                                    setDisposeBatchId(batch.id);
                                    setDisposeQty(batch.quantity_on_hand.toString());
                                  }}
                                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Dispose"
                                >
                                  <Trash2 size={16} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between gap-4 mt-6">
                <p className="text-xs text-gray-500">
                  Page {currentPage} of {totalPages} · {filteredBatches.length} batch{filteredBatches.length !== 1 ? "es" : ""}
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-3 py-1.5 text-sm rounded-lg border border-[#e2e8f0] text-gray-600 hover:bg-[#f8fafc] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-3 py-1.5 text-sm rounded-lg border border-[#e2e8f0] text-gray-600 hover:bg-[#f8fafc] disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Expired Stock Management */}
          <section>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <AlertTriangle size={20} className="text-red-600" />
                  Expired Stock Management
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  Manage batches that have expired. Actions are recorded in stock movement history.
                </p>
              </div>
              <span className={`px-3 py-1 rounded-full text-xs font-semibold ${
                stats[0].value > 0 ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"
              }`}>
                {stats[0].value} expired batch{stats[0].value !== 1 ? "es" : ""}
              </span>
            </div>

            {stats[0].value === 0 ? (
              <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-[#e2e8f0] rounded-2xl">
                <ShieldAlert size={48} className="mx-auto mb-4 text-green-400" />
                <p className="text-gray-400 text-sm font-medium">No expired batches found.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {classifiedBatches
                  .filter(b => {
                    const d = daysRemaining(b.expiry_date);
                    return d !== null && d < 0 && Number(b.quantity_on_hand || 0) > 0;
                  })
                  .map(batch => {
                    const product = batch.product;
                    return (
                      <div key={batch.id} className="card p-4">
                        <div className="flex items-start justify-between mb-3">
                          <div>
                            <p className="text-sm font-bold text-gray-900">{product?.generic_name || "Unknown"}</p>
                            <p className="text-xs text-gray-500">Batch: {batch.batch_number || "-"}</p>
                          </div>
                          <span className="text-xs font-bold text-red-600 bg-red-50 px-2 py-1 rounded">EXPIRED</span>
                        </div>
                        <div className="space-y-2 text-xs text-gray-600 mb-4">
                          <p><span className="font-medium">Qty:</span> {batch.quantity_on_hand}</p>
                          <p><span className="font-medium">Expired:</span> {Math.abs(daysRemaining(batch.expiry_date) || 0)} days ago</p>
                          <p><span className="font-medium">Est. Value:</span> {currency(batch.stockValue || 0)}</p>
                        </div>
                        <div className="space-y-2">
                          <button
                            onClick={() => {
                              setQuarantineBatchId(batch.id);
                              setQuarantineQty(batch.quantity_on_hand.toString());
                            }}
                            disabled={!isManager}
                            className={`w-full py-2 rounded-lg text-sm font-medium border transition-colors ${
                              isManager
                                ? "border-amber-200 text-amber-700 hover:bg-amber-50"
                                : "border-gray-200 text-gray-400"
                            }`}
                          >
                            Quarantine
                          </button>
                          <button
                            onClick={() => {
                              setDisposeBatchId(batch.id);
                              setDisposeQty(batch.quantity_on_hand.toString());
                            }}
                            disabled={!isManager}
                            className={`w-full py-2 rounded-lg text-sm font-medium border transition-colors ${
                              isManager
                                ? "border-red-200 text-red-700 hover:bg-red-50"
                                : "border-gray-200 text-gray-400"
                            }`}
                          >
                            Dispose
                          </button>
                          <button
                            onClick={() => {
                              setReturnBatchId(batch.id);
                              setReturnQty(batch.quantity_on_hand.toString());
                            }}
                            disabled={!isManager}
                            className={`w-full py-2 rounded-lg text-sm font-medium border transition-colors ${
                              isManager
                                ? "border-blue-200 text-blue-700 hover:bg-blue-50"
                                : "border-gray-200 text-gray-400"
                            }`}
                          >
                            Return to Supplier
                          </button>
                          {!isManager && (
                            <p className="text-xs text-gray-400 text-center">Manager action required</p>
                          )}
                        </div>
                      </div>
                    );
                  )}
              </div>
            )}
          </section>

          {/* Expiry Reports */}
          <section>
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <FileText size={20} className="text-[#0d7c78]" />
                  Expiry Reports
                </h2>
                <p className="text-sm text-gray-500 mt-1">
                  Generate compliance reports for expired and at-risk stock.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="card p-6">
                <h3 className="text-sm font-bold text-gray-900 mb-3">Expired Medicines</h3>
                <p className="text-xs text-gray-500 mb-4">All batches past their expiry date.</p>
                <div className="space-y-2">
                  {classifiedBatches.filter(b => {
                    const d = daysRemaining(b.expiry_date);
                    return d !== null && d < 0;
                  }).map(batch => {
                    const product = batch.product;
                    return (
                      <div key={batch.id} className="flex items-center justify-between p-2 rounded border border-[#e2e8f0]">
                        <div>
                          <p className="text-xs font-medium text-gray-900">{product?.generic_name || "Unknown"}</p>
                          <p className="text-[10px] text-gray-500">{batch.batch_number || "-"}</p>
                        </div>
                        <p className="text-xs font-bold text-red-600">{batch.quantity_on_hand || 0} units</p>
                      </div>
                    );
                  })}
                  {classifiedBatches.filter(b => {
                    const d = daysRemaining(b.expiry_date);
                    return d !== null && d < 0;
                  }).length === 0 && (
                    <p className="text-xs text-gray-400 text-center">None</p>
                  )}
                </div>
              </div>

              <div className="card p-6">
                <h3 className="text-sm font-bold text-gray-900 mb-3">Expiring ≤30 Days</h3>
                <p className="text-xs text-gray-500 mb-4">Critical batches requiring urgent attention.</p>
                <div className="space-y-2">
                  {classifiedBatches.filter(b => {
                    const d = daysRemaining(b.expiry_date);
                    return d !== null && d >= 0 && d <= 30;
                  }).map(batch => {
                    const product = batch.product;
                    return (
                      <div key={batch.id} className="flex items-center justify-between p-2 rounded border border-[#e2e8f0]">
                        <div>
                          <p className="text-xs font-medium text-gray-900">{product?.generic_name || "Unknown"}</p>
                          <p className="text-[10px] text-gray-500">{batch.batch_number || "-"}</p>
                        </div>
                        <p className="text-xs font-bold text-orange-600">{daysRemaining(batch.expiry_date)} days</p>
                      </div>
                    );
                  })}
                  {classifiedBatches.filter(b => {
                    const d = daysRemaining(b.expiry_date);
                    return d !== null && d >= 0 && d <= 30;
                  }).length === 0 && (
                    <p className="text-xs text-gray-400 text-center">None</p>
                  )}
                </div>
              </div>

              <div className="card p-6">
                <h3 className="text-sm font-bold text-gray-900 mb-3">Financial Summary</h3>
                <p className="text-xs text-gray-500 mb-4">Estimated inventory cost of at-risk stock.</p>
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <span className="text-xs text-gray-500">Total Expired Value</span>
                    <span className="text-xs font-medium text-red-700">
                      {currency(classifiedBatches.filter(b => {
                        const d = daysRemaining(b.expiry_date);
                        return d !== null && d < 0;
                      }).reduce((s, b) => s + Number(b.quantity_on_hand || 0) * Number(b.unit_cost || 0), 0))}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-xs text-gray-500">Critical (≤30d) Value</span>
                    <span className="text-xs font-medium text-orange-700">
                      {currency(classifiedBatches.filter(b => {
                        const d = daysRemaining(b.expiry_date);
                        return d !== null && d >= 0 && d <= 30;
                      }).reduce((s, b) => s + Number(b.quantity_on_hand || 0) * Number(b.unit_cost || 0), 0))}
                    </span>
                  </div>
                  <div className="flex justify-between pt-3 border-t border-[#e2e8f0]">
                    <span className="text-xs font-medium text-gray-900">Total at Risk</span>
                    <span className="text-xs font-bold text-gray-900">{currency(stats[5].value.replace(/[$,]/g, ""))}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              <p className="text-sm text-gray-500">
                Export full batch data with search and filter criteria applied.
              </p>
              <button
                onClick={handleExportCSV}
                className="btn-primary px-6 py-2.5 text-sm flex items-center gap-2"
                disabled={loading || filteredBatches.length === 0}
              >
                <DownloadIcon size={16} /> Export Filtered Report (CSV)
              </button>
              <p className="text-xs text-gray-400 ml-4">
                Estimated values are inventory cost, not confirmed financial loss.
              </p>
            </div>
          </section>
        </>
      )}

      {/* Batch Details Modal */}
      {selectedBatch && batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setBatchModalOpen(false)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl mx-4 p-6 border border-[#e2e8f0] animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-gray-900">Batch Details</h3>
              <button
                onClick={() => setBatchModalOpen(false)}
                className="text-gray-500 hover:text-gray-800"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Medicine</p>
                  <p className="text-sm font-medium text-gray-900">{selectedBatch.product?.generic_name || "Unknown"}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Brand Name</p>
                  <p className="text-sm text-gray-600">{selectedBatch.product?.brand_name || "Not specified"}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Batch Number</p>
                  <p className="text-sm font-mono text-gray-900">{selectedBatch.batch_number || "-"}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Quantity</p>
                  <p className="text-sm font-medium text-gray-900">{selectedBatch.quantity_on_hand || 0} units</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Manufacturing Date</p>
                  <p className="text-sm text-gray-600">{formatDateOnly(selectedBatch.manufacturing_date)}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Expiry Date</p>
                  <p className="text-sm font-medium text-gray-900">{formatDateOnly(selectedBatch.expiry_date)}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Supplier</p>
                  <p className="text-sm text-gray-600">{selectedBatch.supplier || "Not specified"}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Unit Cost</p>
                  <p className="text-sm text-gray-600 font-mono">{currency(selectedBatch.unit_cost || 0)}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Estimated Stock Value</p>
                  <p className="text-sm font-medium text-gray-900">{currency(selectedBatch.stockValue || 0)}</p>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Status</p>
                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${selectedBatch.classification.color}`}>
                    {selectedBatch.classification.label}
                  </span>
                </div>
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Days Remaining</p>
                  <p className={`text-sm font-medium ${selectedBatch.classification.days !== null && selectedBatch.classification.days < 0 ? "text-red-600" : "text-gray-900"}`}>
                    {selectedBatch.classification.days !== null
                      ? selectedBatch.classification.days < 0
                        ? `Expired ${Math.abs(selectedBatch.classification.days)} day(s) ago`
                        : `${selectedBatch.classification.days} day(s)`
                      : "Unknown"}
                  </p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="p-4 rounded-xl border border-[#e2e8f0]">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-bold text-gray-900">Related Stock Movements</h4>
                    <span className="text-xs text-gray-500">{getBatchMovements(selectedBatch.id).length} record{s}</span>
                  </div>
                  {getBatchMovements(selectedBatch.id).length === 0 ? (
                    <p className="text-xs text-gray-500 text-center">No stock movements recorded.</p>
                  ) : (
                    <div className="space-y-3">
                      {getBatchMovements(selectedBatch.id).map(movement => (
                        <div key={movement.id} className="p-3 rounded border border-[#e2e8f0] bg-[#f8fafc]">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-xs font-semibold text-gray-700 capitalize">{movement.movement_type}</span>
                            <span className="text-[10px] text-gray-400">{new Date(movement.created_at).toLocaleDateString()}</span>
                          </div>
                          <p className="text-xs text-gray-600">
                            {movement.quantity} units{movement.notes ? ` · ${movement.notes}` : ""}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {isManager && selectedBatch.quantity_on_hand > 0 && (
                  <div className="space-y-3">
                    <button
                      onClick={() => {
                        setQuarantineBatchId(selectedBatch.id);
                        setQuarantineQty(selectedBatch.quantity_on_hand.toString());
                        setBatchModalOpen(false);
                      }}
                      className="w-full py-3 rounded-xl border border-amber-200 text-amber-700 font-medium hover:bg-amber-50 transition-colors flex items-center justify-center gap-2"
                    >
                      <AlertTriangle size={16} /> Quarantine Batch
                    </button>
                    <button
                      onClick={() => {
                        setDisposeBatchId(selectedBatch.id);
                        setDisposeQty(selectedBatch.quantity_on_hand.toString());
                        setBatchModalOpen(false);
                      }}
                      className="w-full py-3 rounded-xl border border-red-200 text-red-700 font-medium hover:bg-red-50 transition-colors flex items-center justify-center gap-2"
                    >
                      <Trash2 size={16} /> Dispose of Stock
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                onClick={() => setBatchModalOpen(false)}
                className="btn-primary px-8 py-2.5 text-sm"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quarantine Confirmation Modal */}
      {quarantineBatchId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setQuarantineBatchId(null)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 border border-[#e2e8f0]">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Quarantine Stock</h3>
            <p className="text-sm text-gray-600 mb-6">
              Confirm quarantine of {quarantineQty} unit(s) from this batch.
            </p>
            <form onSubmit={handleQuarantine} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-2">Quantity to Quarantine</label>
                <input
                  type="number"
                  className="input-field"
                  value={quarantineQty}
                  onChange={e => setQuarantineQty(e.target.value)}
                  required
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setQuarantineBatchId(null)}
                  className="px-6 py-2.5 text-sm text-gray-600 hover:bg-[#f1f5f9] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary px-8 py-2.5 text-sm"
                  disabled={actionLoading}
                >
                  {actionLoading ? "Processing…" : "Confirm Quarantine"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dispose Confirmation Modal */}
      {disposeBatchId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setDisposeBatchId(null)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 border border-[#e2e8f0]">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Record Disposal</h3>
            <p className="text-sm text-gray-600 mb-6">
              Confirm disposal of {disposeQty} unit(s) of expired stock.
            </p>
            <form onSubmit={handleDispose} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-2">Quantity to Dispose</label>
                <input
                  type="number"
                  className="input-field"
                  value={disposeQty}
                  onChange={e => setDisposeQty(e.target.value)}
                  required
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setDisposeBatchId(null)}
                  className="px-6 py-2.5 text-sm text-gray-600 hover:bg-[#f1f5f9] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary px-8 py-2.5 text-sm"
                  disabled={actionLoading}
                >
                  {actionLoading ? "Processing…" : "Confirm Disposal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Return to Supplier Confirmation Modal */}
      {returnBatchId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setReturnBatchId(null)}>
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6 border border-[#e2e8f0]">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Return to Supplier</h3>
            <p className="text-sm text-gray-600 mb-6">
              Confirm return of {returnQty} unit(s) to supplier due to expiry.
            </p>
            <form onSubmit={handleReturn} className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-gray-600 uppercase tracking-wider block mb-2">Quantity to Return</label>
                <input
                  type="number"
                  className="input-field"
                  value={returnQty}
                  onChange={e => setReturnQty(e.target.value)}
                  required
                />
              </div>
              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setReturnBatchId(null)}
                  className="px-6 py-2.5 text-sm text-gray-600 hover:bg-[#f1f5f9] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary px-8 py-2.5 text-sm"
                  disabled={actionLoading}
                >
                  {actionLoading ? "Processing…" : "Confirm Return"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default ExpiryTracking;
