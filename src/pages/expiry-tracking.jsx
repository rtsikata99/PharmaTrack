import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { supabase } from "../services/supabase";
import {
  CalendarClock,
  CalendarDays,
  Package,
  AlertTriangle,
  Clock,
  ShieldAlert,
  Trash2,
  X,
  Search,
  Download,
  Eye,
  FileText,
  ArrowLeft,
  RefreshCw,
  CheckCircle2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Undo2,
  Info,
  SlidersHorizontal,
  ClipboardList,
} from "lucide-react";
import {
  classifyExpiry,
  todayDayNumber,
  dateToDayNumber,
  formatDateOnly,
  formatDaysRemaining,
  formatCurrency,
  downloadCsv,
} from "../utils/expiry";
import {
  DEFAULT_ALERT_THRESHOLDS,
  normalizeThresholds,
  syncInAppExpiryAlerts,
} from "../services/expiryAlerts";

const PRIMARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-[#0ea5a0] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#0d7c78] disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY_BUTTON =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-[#e2e8f0] bg-white px-4 py-2.5 text-sm font-semibold text-[#334155] shadow-sm transition-colors hover:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-50";
const SMALL_SECONDARY =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#e2e8f0] bg-white px-3 py-2 text-xs font-semibold text-[#334155] transition-colors hover:bg-[#f8fafc] disabled:cursor-not-allowed disabled:opacity-50";

const MOVEMENT_LABELS = {
  received: "Received",
  dispensed: "Dispensed",
  damaged: "Damaged",
  expired: "Expired / disposed",
  return: "Returned to supplier",
  transfer: "Transfer",
  quarantined: "Quarantined",
  disposed: "Disposed",
};

const ACTION_LABELS = {
  quarantined: "Marked as quarantined",
  disposed: "Disposed",
  returned_to_supplier: "Returned to supplier",
  restored: "Restored",
};

const REPORT_TYPES = [
  { value: "expired", label: "Expired medicines" },
  { value: "30", label: "Expiring within 30 days" },
  { value: "60", label: "Expiring within 60 days" },
  { value: "90", label: "Expiring within 90 days" },
  { value: "supplier", label: "Supplier expiry records (expired + ≤90 days)" },
];

const ACTION_COPY = {
  quarantine: {
    title: "Mark batch as quarantined",
    icon: ShieldAlert,
    iconClass: "bg-amber-50 text-amber-600",
    confirmLabel: "Confirm quarantine",
    confirmClass:
      "inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50",
  },
  dispose: {
    title: "Record disposal",
    icon: Trash2,
    iconClass: "bg-red-50 text-red-600",
    confirmLabel: "Confirm disposal",
    confirmClass:
      "inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50",
  },
  return: {
    title: "Record supplier return",
    icon: Undo2,
    iconClass: "bg-blue-50 text-blue-600",
    confirmLabel: "Confirm return",
    confirmClass: PRIMARY_BUTTON,
  },
};

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${status.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${status.dotClass}`} />
      {status.label}
    </span>
  );
}

function SummaryCard({ title, value, subtitle, icon: Icon, tone }) {
  return (
    <div className="stat-card p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase leading-tight tracking-wider text-gray-500">
          {title}
        </p>
        <div
          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl ${tone}`}
        >
          <Icon size={17} />
        </div>
      </div>
      <p className="text-2xl font-bold tracking-tight text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{subtitle}</p>
    </div>
  );
}

function DetailField({ label, children }) {
  return (
    <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
        {label}
      </p>
      <div className="mt-1 text-sm font-medium text-gray-900">{children}</div>
    </div>
  );
}

function ExpiryTracking({ role }) {
  const isManager = role === "manager";

  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [actionLogs, setActionLogs] = useState([]);
  const [thresholds, setThresholds] = useState(DEFAULT_ALERT_THRESHOLDS);
  const [userId, setUserId] = useState(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState({ text: "", type: "info" });
  const [reloadTick, setReloadTick] = useState(0);
  const messageTimer = useRef(null);

  const [todayNumber, setTodayNumber] = useState(() => todayDayNumber());

  // Monitoring table state
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [expiryFrom, setExpiryFrom] = useState("");
  const [expiryTo, setExpiryTo] = useState("");
  const [sortBy, setSortBy] = useState("expiry_asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Batch details view
  const [selectedBatchId, setSelectedBatchId] = useState(null);
  const [detailMovements, setDetailMovements] = useState([]);
  const [detailMovementsLoading, setDetailMovementsLoading] = useState(false);
  const [detailMovementsError, setDetailMovementsError] = useState("");

  // Expiry action confirmation dialog
  const [actionModal, setActionModal] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Reports state
  const [reportType, setReportType] = useState("expired");
  const [reportSupplier, setReportSupplier] = useState("all");
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");

  const showMsg = useCallback((text, type = "info") => {
    setMessage({ text, type });
    if (messageTimer.current) clearTimeout(messageTimer.current);
    messageTimer.current = setTimeout(
      () => setMessage({ text: "", type: "info" }),
      6000
    );
  }, []);

  useEffect(
    () => () => {
      if (messageTimer.current) clearTimeout(messageTimer.current);
    },
    []
  );

  // Refresh "today" regularly so status changes automatically at midnight.
  useEffect(() => {
    const timer = setInterval(() => setTodayNumber(todayDayNumber()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Current authenticated user id (used for created_by / performed_by).
  useEffect(() => {
    let active = true;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (active) setUserId(data?.user?.id ?? null);
      })
      .catch(() => {
        if (active) setUserId(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setLoadError("");
    try {
      const [productsRes, batchesRes, suppliersRes, settingsRes, logsRes] =
        await Promise.all([
          supabase.from("products").select("*").order("generic_name"),
          supabase
            .from("product_batches")
            .select("*")
            .order("expiry_date", { ascending: true }),
          supabase.from("suppliers").select("id, name").order("name"),
          supabase
            .from("expiry_alert_settings")
            .select("id, threshold_days, threshold_label, is_active"),
          supabase
            .from("expiry_action_log")
            .select("*")
            .order("performed_at", { ascending: false })
            .limit(300),
        ]);

      if (productsRes.error) throw productsRes.error;
      if (batchesRes.error) throw batchesRes.error;

      setProducts(productsRes.data || []);
      setBatches(batchesRes.data || []);
      setSuppliers(suppliersRes.error ? [] : suppliersRes.data || []);
      setThresholds(
        settingsRes.error
          ? DEFAULT_ALERT_THRESHOLDS
          : normalizeThresholds(settingsRes.data)
      );
      setActionLogs(logsRes.error ? [] : logsRes.data || []);
    } catch (err) {
      console.error("Expiry tracking load error:", err);
      if (!silent) {
        setLoadError(err.message || "Could not load expiry tracking data.");
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadData();
  }, [loadData]);

  // Product and supplier lookups
  const productMap = useMemo(() => {
    const map = {};
    products.forEach((product) => {
      map[product.id] = product;
    });
    return map;
  }, [products]);

  // Classify every batch from the current date.
  const classifiedBatches = useMemo(() => {
    return batches
      .map((batch) => {
        const product = productMap[batch.product_id];
        const classification = classifyExpiry(batch.expiry_date, todayNumber);
        const quantity = Number(batch.quantity_on_hand || 0);
        const unitCost = Number(batch.unit_cost || 0);
        const stockValue = quantity * unitCost;
        const genericName = product?.generic_name || "";
        const brandName = product?.brand_name || "";
        const medicineName = brandName || genericName || "Unknown medicine";
        return {
          ...batch,
          product,
          classification,
          quantity,
          unitCost,
          stockValue,
          genericName,
          brandName,
          medicineName,
          isQuarantined: batch.stock_status === "quarantined",
        };
      })
      .sort((a, b) =>
        String(a.expiry_date || "").localeCompare(
          String(b.expiry_date || "")
        )
      );
  }, [batches, productMap, todayNumber]);

  const supplierOptions = useMemo(() => {
    const names = new Set();
    batches.forEach((batch) => {
      const name = (batch.supplier || "").trim();
      if (name) names.add(name);
    });
    suppliers.forEach((supplier) => {
      if (supplier?.name) names.add(supplier.name.trim());
    });
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [batches, suppliers]);

  // Overview statistics. At-risk totals use one pass over batches so a batch is
  // never counted twice, even when it falls inside several expiry windows.
  const stats = useMemo(() => {
    const withDays = classifiedBatches.filter(
      (batch) => batch.classification.days !== null
    );
    const expired = withDays.filter((batch) => batch.classification.days < 0);
    const within30 = withDays.filter(
      (batch) =>
        batch.classification.days >= 0 && batch.classification.days <= 30
    );
    const within60 = withDays.filter(
      (batch) =>
        batch.classification.days >= 0 && batch.classification.days <= 60
    );
    const within90 = withDays.filter(
      (batch) =>
        batch.classification.days >= 0 && batch.classification.days <= 90
    );
    const atRisk = withDays.filter(
      (batch) => batch.classification.days <= 90
    );
    const unitsAtRisk = atRisk.reduce((sum, batch) => sum + batch.quantity, 0);
    const valueAtRisk = atRisk.reduce(
      (sum, batch) => sum + batch.stockValue,
      0
    );

    return {
      expiredCount: expired.length,
      within30Count: within30.length,
      within60Count: within60.length,
      within90Count: within90.length,
      unitsAtRisk,
      valueAtRisk,
      expiredUnits: expired.reduce((sum, batch) => sum + batch.quantity, 0),
      expiredValue: expired.reduce((sum, batch) => sum + batch.stockValue, 0),
    };
  }, [classifiedBatches]);

  const cards = useMemo(
    () => [
      {
        title: "Total expired batches",
        value: stats.expiredCount.toLocaleString(),
        subtitle: "Batches past expiry date",
        icon: AlertTriangle,
        tone: "bg-red-50 text-red-600",
      },
      {
        title: "Expiring within 30 days",
        value: stats.within30Count.toLocaleString(),
        subtitle: "Critical window (today–30 days)",
        icon: Clock,
        tone: "bg-orange-50 text-orange-600",
      },
      {
        title: "Expiring within 60 days",
        value: stats.within60Count.toLocaleString(),
        subtitle: "Includes the 30-day window",
        icon: CalendarClock,
        tone: "bg-amber-50 text-amber-600",
      },
      {
        title: "Expiring within 90 days",
        value: stats.within90Count.toLocaleString(),
        subtitle: "Includes 30 and 60-day windows",
        icon: CalendarDays,
        tone: "bg-blue-50 text-blue-600",
      },
      {
        title: "Total units at risk",
        value: stats.unitsAtRisk.toLocaleString(),
        subtitle: "Expired + expiring within 90 days",
        icon: Package,
        tone: "bg-[#0ea5a0]/10 text-[#0d7c78]",
      },
      {
        title: "Estimated stock value at risk",
        value: formatCurrency(stats.valueAtRisk),
        subtitle: "Estimated inventory cost",
        icon: FileText,
        tone: "bg-purple-50 text-purple-600",
      },
    ],
    [stats]
  );

  // Monitoring table filtering and sorting
  const filteredBatches = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const fromNumber = expiryFrom ? dateToDayNumber(expiryFrom) : null;
    const toNumber = expiryTo ? dateToDayNumber(expiryTo) : null;

    const list = classifiedBatches.filter((batch) => {
      if (term) {
        const haystack = [
          batch.product?.generic_name,
          batch.product?.brand_name,
          batch.product?.strength,
          batch.batch_number,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }

      if (
        statusFilter !== "all" &&
        batch.classification.key !== statusFilter
      ) {
        return false;
      }

      if (
        supplierFilter !== "all" &&
        (batch.supplier || "").trim() !== supplierFilter
      ) {
        return false;
      }

      if (fromNumber !== null || toNumber !== null) {
        const expiryNumber = dateToDayNumber(batch.expiry_date);
        if (expiryNumber === null) return false;
        if (fromNumber !== null && expiryNumber < fromNumber) return false;
        if (toNumber !== null && expiryNumber > toNumber) return false;
      }

      return true;
    });

    if (sortBy === "expiry_desc") {
      list.sort((a, b) =>
        String(b.expiry_date || "").localeCompare(
          String(a.expiry_date || "")
        )
      );
    } else if (sortBy === "medicine_asc") {
      list.sort((a, b) => a.medicineName.localeCompare(b.medicineName));
    } else if (sortBy === "quantity_desc") {
      list.sort((a, b) => b.quantity - a.quantity);
    } else {
      list.sort(
        (a, b) =>
          String(a.expiry_date || "").localeCompare(
            String(b.expiry_date || "")
          ) ||
          String(a.batch_number || "").localeCompare(
            String(b.batch_number || "")
          )
      );
    }

    return list;
  }, [
    classifiedBatches,
    searchTerm,
    statusFilter,
    supplierFilter,
    expiryFrom,
    expiryTo,
    sortBy,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredBatches.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedBatches = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredBatches.slice(start, start + pageSize);
  }, [filteredBatches, safePage, pageSize]);

  // Alert centre (live from current thresholds)
  const alerts = useMemo(() => {
    const list = [];
    for (const batch of classifiedBatches) {
      if (!batch.product || batch.quantity <= 0) continue;
      const days = batch.classification.days;
      if (days === null) continue;

      const crossed = thresholds.filter((threshold) => days <= threshold);
      if (crossed.length === 0) continue;

      const mostUrgentThreshold = Math.min(...crossed);
      let key = "upcoming";
      let level = "info";
      if (days < 0) {
        key = "expired";
        level = "error";
      } else if (days <= 30) {
        key = "critical";
        level = "error";
      } else if (days <= 60) {
        key = "warning";
        level = "warning";
      }

      const thresholdLabels = {
        0: "Expired",
        30: "Urgent (≤30 days)",
        60: "Warning (≤60 days)",
        90: "Upcoming (≤90 days)",
      };
      const label =
        thresholdLabels[mostUrgentThreshold] ||
        `Alert (≤${mostUrgentThreshold} days)`;

      list.push({
        id: batch.id,
        key,
        level,
        label,
        batch,
      });
    }

    const order = { expired: 0, critical: 1, warning: 2, upcoming: 3 };
    return list.sort(
      (a, b) =>
        (order[a.key] ?? 9) - (order[b.key] ?? 9) ||
        String(a.batch.expiry_date || "").localeCompare(
          String(b.batch.expiry_date || "")
        )
    );
  }, [classifiedBatches, thresholds]);

  // Store in-app alerts once per batch per threshold.
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    syncInAppExpiryAlerts(supabase, batches, thresholds, todayNumber).then(
      ({ error }) => {
        if (error && !cancelled) {
          console.warn(
            "In-app expiry alert log was not saved. Apply supabase/006_expiry_module_upgrade.sql if needed:",
            error.message
          );
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [batches, thresholds, todayNumber, loading]);

  const expiredWithStock = useMemo(
    () =>
      classifiedBatches.filter(
        (batch) =>
          batch.classification.days !== null &&
          batch.classification.days < 0 &&
          batch.quantity > 0
      ),
    [classifiedBatches]
  );

  // Reports
  const reportBatches = useMemo(() => {
    const fromNumber = reportFrom ? dateToDayNumber(reportFrom) : null;
    const toNumber = reportTo ? dateToDayNumber(reportTo) : null;

    return classifiedBatches.filter((batch) => {
      const days = batch.classification.days;
      if (days === null) return false;

      if (reportType === "expired" && !(days < 0)) return false;
      if (reportType === "30" && !(days >= 0 && days <= 30)) return false;
      if (reportType === "60" && !(days >= 0 && days <= 60)) return false;
      if (reportType === "90" && !(days >= 0 && days <= 90)) return false;
      if (reportType === "supplier") {
        if (!(batch.supplier || "").trim()) return false;
        if (!(days <= 90)) return false;
      }

      if (
        reportSupplier !== "all" &&
        (batch.supplier || "").trim() !== reportSupplier
      ) {
        return false;
      }

      if (fromNumber !== null || toNumber !== null) {
        const expiryNumber = dateToDayNumber(batch.expiry_date);
        if (expiryNumber === null) return false;
        if (fromNumber !== null && expiryNumber < fromNumber) return false;
        if (toNumber !== null && expiryNumber > toNumber) return false;
      }

      return true;
    });
  }, [
    classifiedBatches,
    reportType,
    reportSupplier,
    reportFrom,
    reportTo,
  ]);

  const reportSummary = useMemo(() => {
    return reportBatches.reduce(
      (summary, batch) => ({
        count: summary.count + 1,
        quantity: summary.quantity + batch.quantity,
        value: summary.value + batch.stockValue,
      }),
      { count: 0, quantity: 0, value: 0 }
    );
  }, [reportBatches]);

  // Batch details data
  const detailBatch = useMemo(
    () =>
      selectedBatchId
        ? classifiedBatches.find((batch) => batch.id === selectedBatchId) ||
          null
        : null,
    [classifiedBatches, selectedBatchId]
  );

  useEffect(() => {
    if (!selectedBatchId) return;
    let active = true;

    supabase
      .from("stock_movements")
      .select("*")
      .eq("batch_id", selectedBatchId)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setDetailMovementsError(
            error.message || "Could not load stock movements."
          );
          setDetailMovements([]);
        } else {
          setDetailMovements(data || []);
        }
        setDetailMovementsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setDetailMovementsError(
          err?.message || "Could not load stock movements."
        );
        setDetailMovements([]);
        setDetailMovementsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedBatchId, reloadTick]);

  const openBatchDetails = (batch) => {
    setDetailMovements([]);
    setDetailMovementsError("");
    setDetailMovementsLoading(true);
    setSelectedBatchId(batch.id);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const closeBatchDetails = () => {
    setSelectedBatchId(null);
    setDetailMovements([]);
    setDetailMovementsError("");
    setDetailMovementsLoading(false);
  };

  const clearFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
    setSupplierFilter("all");
    setExpiryFrom("");
    setExpiryTo("");
    setSortBy("expiry_asc");
    setCurrentPage(1);
  };

  const openAction = (type, batch) => {
    if (!isManager) {
      showMsg("Only managers can record expiry actions.", "error");
      return;
    }
    setActionModal({
      type,
      batchId: batch.id,
      quantity: String(batch.quantity),
      notes: "",
      reference: "",
    });
  };

  const closeActionModal = () => {
    if (submitting) return;
    setActionModal(null);
  };

  const handleConfirmAction = async (event) => {
    event.preventDefault();
    if (!actionModal) return;

    const batch = classifiedBatches.find(
      (item) => item.id === actionModal.batchId
    );
    if (!batch) {
      showMsg("This batch could not be found. Refresh and try again.", "error");
      return;
    }
    if (!isManager) {
      showMsg("Only managers can record expiry actions.", "error");
      return;
    }
    if (!userId) {
      showMsg(
        "Your user session could not be verified. Sign in again and retry.",
        "error"
      );
      return;
    }

    const type = actionModal.type;
    const available = batch.quantity;
    const qty =
      type === "quarantine" ? available : Number(actionModal.quantity);

    if (!Number.isInteger(qty) || qty <= 0) {
      showMsg("Enter a whole quantity of 1 or more.", "error");
      return;
    }
    if (qty > available) {
      showMsg(
        `Quantity cannot be more than the ${available} unit(s) on hand.`,
        "error"
      );
      return;
    }
    if (type === "return" && !(batch.supplier || "").trim()) {
      showMsg(
        "This batch has no supplier recorded. Add a supplier before recording a return.",
        "error"
      );
      return;
    }

    const notes = (actionModal.notes || "").trim();
    const reference = (actionModal.reference || "").trim();

    setSubmitting(true);
    try {
      if (type === "quarantine") {
        const movementNote =
          notes || "Batch marked as quarantined due to expiry";
        const { error: movementError } = await supabase
          .from("stock_movements")
          .insert({
            batch_id: batch.id,
            movement_type: "quarantined",
            quantity: qty,
            reference_number: reference || null,
            notes: movementNote,
            created_by: userId,
          });
        if (movementError) throw movementError;

        const { error: updateError } = await supabase
          .from("product_batches")
          .update({
            stock_status: "quarantined",
            updated_at: new Date().toISOString(),
          })
          .eq("id", batch.id);
        if (updateError) throw updateError;

        const { error: logError } = await supabase
          .from("expiry_action_log")
          .insert({
            batch_id: batch.id,
            action_type: "quarantined",
            quantity_affected: qty,
            notes: movementNote,
            performed_by: userId,
          });
        if (logError) throw logError;
      } else {
        const movementType = type === "dispose" ? "expired" : "return";
        const actionType =
          type === "dispose" ? "disposed" : "returned_to_supplier";
        const defaultNote =
          type === "dispose"
            ? "Expired stock disposed"
            : "Expired stock returned to supplier";
        const movementNote = notes
          ? `${defaultNote} · ${notes}`
          : defaultNote;

        const { error: movementError } = await supabase
          .from("stock_movements")
          .insert({
            batch_id: batch.id,
            movement_type: movementType,
            quantity: qty,
            reference_number: reference || null,
            notes: movementNote,
            created_by: userId,
          });
        if (movementError) throw movementError;

        const { error: updateError } = await supabase
          .from("product_batches")
          .update({
            quantity_on_hand: available - qty,
            updated_at: new Date().toISOString(),
          })
          .eq("id", batch.id);
        if (updateError) throw updateError;

        const { error: logError } = await supabase
          .from("expiry_action_log")
          .insert({
            batch_id: batch.id,
            action_type: actionType,
            quantity_affected: qty,
            notes: movementNote,
            performed_by: userId,
          });
        if (logError) throw logError;
      }

      const successText =
        type === "quarantine"
          ? "Batch marked as quarantined. It is excluded from usable stock."
          : type === "dispose"
            ? "Disposal recorded. The batch record and movement history are preserved."
            : "Supplier return recorded. The batch record and movement history are preserved.";

      setActionModal(null);
      showMsg(successText, "success");
      setReloadTick((tick) => tick + 1);
      await loadData({ silent: true });
    } catch (err) {
      console.error("Expiry action error:", err);
      let errorText = err.message || "Could not record the expiry action.";
      if (/check constraint|schema cache|stock_status|column/i.test(errorText)) {
        errorText +=
          " Apply supabase/006_expiry_module_upgrade.sql in Supabase, then try again.";
      }
      showMsg(errorText, "error");
      await loadData({ silent: true });
    } finally {
      setSubmitting(false);
    }
  };

  const exportBatchesToCsv = (list, filenamePart, label) => {
    const headers = [
      "Medicine Name",
      "Generic Name",
      "Brand Name",
      "Strength",
      "Batch Number",
      "Available Quantity",
      "Manufacturing Date",
      "Expiry Date",
      "Days Remaining",
      "Supplier",
      "Unit Cost",
      "Estimated Stock Value",
      "Expiry Status",
      "Stock Status",
    ];
    const rows = list.map((batch) => [
      batch.medicineName,
      batch.genericName,
      batch.brandName,
      batch.product?.strength || "",
      batch.batch_number || "",
      batch.quantity,
      batch.manufacturing_date || "",
      batch.expiry_date || "",
      batch.classification.days === null ? "" : batch.classification.days,
      batch.supplier || "",
      batch.unitCost.toFixed(2),
      batch.stockValue.toFixed(2),
      batch.classification.label,
      batch.isQuarantined ? "Quarantined" : "Available",
    ]);

    const datePart = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `pharmatrack-expiry-${filenamePart}-${datePart}.csv`,
      headers,
      rows
    );
    showMsg(`Exported ${list.length} ${label} to CSV.`, "success");
  };

  const handleExportFiltered = () => {
    if (filteredBatches.length === 0) {
      showMsg("There are no batches to export with the current filters.", "info");
      return;
    }
    exportBatchesToCsv(filteredBatches, "filtered-batches", "batch record(s)");
  };

  const handleExportReport = () => {
    if (reportBatches.length === 0) {
      showMsg("There are no records to export for this report.", "info");
      return;
    }
    exportBatchesToCsv(
      reportBatches,
      `report-${reportType}`,
      "report record(s)"
    );
  };

  const messageBanner = message.text ? (
    <div
      className={`flex items-start gap-3 rounded-xl border p-4 text-sm font-medium ${
        message.type === "success"
          ? "border-green-200 bg-green-50 text-green-700"
          : message.type === "error"
            ? "border-red-200 bg-red-50 text-red-700"
            : "border-blue-200 bg-blue-50 text-blue-700"
      }`}
      role="status"
    >
      {message.type === "success" ? (
        <CheckCircle2 size={18} className="mt-0.5 flex-shrink-0" />
      ) : message.type === "error" ? (
        <AlertTriangle size={18} className="mt-0.5 flex-shrink-0" />
      ) : (
        <Info size={18} className="mt-0.5 flex-shrink-0" />
      )}
      <span className="min-w-0 break-words">{message.text}</span>
      <button
        type="button"
        onClick={() => setMessage({ text: "", type: "info" })}
        className="ml-auto flex-shrink-0 opacity-70 transition-opacity hover:opacity-100"
        aria-label="Dismiss message"
      >
        <X size={16} />
      </button>
    </div>
  ) : null;

  // ---------- Batch details view ----------
  if (selectedBatchId && detailBatch) {
    const status = detailBatch.classification;
    const detailActionLogs = actionLogs.filter(
      (log) => log.batch_id === detailBatch.id
    );

    return (
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {messageBanner}

        <button
          type="button"
          onClick={closeBatchDetails}
          className={SECONDARY_BUTTON}
        >
          <ArrowLeft size={16} /> Back to Expiry Tracking
        </button>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-[#0d7c78]">
              Batch Details
            </p>
            <h1 className="break-words text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
              {detailBatch.medicineName}
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              {detailBatch.genericName
                ? `Generic: ${detailBatch.genericName}`
                : "Generic name not recorded"}{" "}
              · Batch {detailBatch.batch_number || "-"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={status} />
            {detailBatch.isQuarantined && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                <ShieldAlert size={12} /> Quarantined
              </span>
            )}
          </div>
        </div>

        {status.key === "expired" && (
          <div className="alert-strip alert-error">
            <AlertTriangle size={18} className="mt-0.5 flex-shrink-0" />
            <div className="text-sm">
              <p className="font-semibold">Expired batch warning</p>
              <p className="mt-0.5">
                This batch expired on {formatDateOnly(detailBatch.expiry_date)}{" "}
                ({formatDaysRemaining(status.days)}). Its quantity is excluded
                from usable and dispensable stock. The batch record is kept for
                history and must be handled with a confirmed action.
              </p>
            </div>
          </div>
        )}

        {detailBatch.isQuarantined && status.key !== "expired" && (
          <div className="alert-strip alert-warning">
            <ShieldAlert size={18} className="mt-0.5 flex-shrink-0" />
            <div className="text-sm">
              <p className="font-semibold">Batch is quarantined</p>
              <p className="mt-0.5">
                This batch is excluded from usable stock until it is released.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="card lg:col-span-2">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-gray-900">
              <Package size={18} className="text-[#0d7c78]" /> Medicine and
              batch information
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <DetailField label="Medicine name">
                {detailBatch.medicineName}
              </DetailField>
              <DetailField label="Generic name">
                {detailBatch.genericName || "Not recorded"}
              </DetailField>
              <DetailField label="Brand name">
                {detailBatch.brandName || "Not recorded"}
              </DetailField>
              <DetailField label="Strength / dosage form">
                {[detailBatch.product?.strength, detailBatch.product?.dosage_form]
                  .filter(Boolean)
                  .join(" · ") || "Not recorded"}
              </DetailField>
              <DetailField label="Batch number">
                <span className="font-mono">
                  {detailBatch.batch_number || "-"}
                </span>
              </DetailField>
              <DetailField label="Quantity on hand">
                {detailBatch.quantity.toLocaleString()} unit
                {detailBatch.quantity === 1 ? "" : "s"}
                {(status.key === "expired" || detailBatch.isQuarantined) && (
                  <span className="mt-1 block text-xs font-medium text-red-600">
                    Not dispensable
                  </span>
                )}
              </DetailField>
              <DetailField label="Manufacturing date">
                {formatDateOnly(detailBatch.manufacturing_date)}
              </DetailField>
              <DetailField label="Expiry date">
                {formatDateOnly(detailBatch.expiry_date)}
              </DetailField>
              <DetailField label="Supplier">
                {detailBatch.supplier || "Not recorded"}
              </DetailField>
              <DetailField label="Unit cost">
                {formatCurrency(detailBatch.unitCost)}
              </DetailField>
              <DetailField label="Estimated stock value">
                {formatCurrency(detailBatch.stockValue)}
                <span className="mt-1 block text-xs font-normal text-gray-500">
                  Estimated inventory cost (quantity × unit cost)
                </span>
              </DetailField>
              <DetailField label="Current status">
                <StatusBadge status={status} />
              </DetailField>
              <DetailField label="Days remaining">
                <span
                  className={
                    status.days !== null && status.days < 0
                      ? "text-red-600"
                      : status.days !== null && status.days <= 30
                        ? "text-orange-600"
                        : "text-gray-900"
                  }
                >
                  {formatDaysRemaining(status.days)}
                </span>
              </DetailField>
              <DetailField label="Stock status">
                {detailBatch.isQuarantined ? "Quarantined" : "Available"}
              </DetailField>
            </div>
          </section>

          <section className="space-y-4">
            <div className="card">
              <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-gray-900">
                <Clock size={18} className="text-[#0d7c78]" /> Expiry summary
              </h2>
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-500">Status</span>
                  <StatusBadge status={status} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-500">Days remaining</span>
                  <span className="font-semibold text-gray-900">
                    {formatDaysRemaining(status.days)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-500">Estimated value</span>
                  <span className="font-semibold text-gray-900">
                    {formatCurrency(detailBatch.stockValue)}
                  </span>
                </div>
              </div>
              <p className="mt-3 border-t border-[#e2e8f0] pt-3 text-xs text-gray-500">
                Estimated values are inventory cost values, not confirmed
                financial losses.
              </p>
            </div>

            {status.key === "expired" && detailBatch.quantity > 0 && (
              <div className="card space-y-2">
                <h3 className="text-sm font-bold text-gray-900">
                  Expired stock actions
                </h3>
                {isManager ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openAction("quarantine", detailBatch)}
                      disabled={detailBatch.isQuarantined}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-200 px-4 py-2.5 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <ShieldAlert size={16} />
                      {detailBatch.isQuarantined
                        ? "Already quarantined"
                        : "Mark as quarantined"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openAction("dispose", detailBatch)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50"
                    >
                      <Trash2 size={16} /> Record disposal
                    </button>
                    <button
                      type="button"
                      onClick={() => openAction("return", detailBatch)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 px-4 py-2.5 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-50"
                    >
                      <Undo2 size={16} /> Record supplier return
                    </button>
                  </>
                ) : (
                  <p className="rounded-lg bg-[#f8fafc] p-3 text-xs text-gray-500">
                    Manager access is required to quarantine, dispose or return
                    expired stock.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="card lg:col-span-2">
            <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-gray-900">
              <ClipboardList size={18} className="text-[#0d7c78]" /> Related
              stock movements
            </h2>
            <p className="mb-4 text-xs text-gray-500">
              Complete movement history for this batch.
            </p>

            {detailMovementsLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
                <Loader2 size={18} className="animate-spin text-[#0d7c78]" />
                Loading stock movements...
              </div>
            ) : detailMovementsError ? (
              <div className="alert-strip alert-error text-sm">
                <AlertTriangle size={18} className="mt-0.5 flex-shrink-0" />
                <span className="break-words">{detailMovementsError}</span>
              </div>
            ) : detailMovements.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#e2e8f0] py-10 text-center">
                <ClipboardList
                  size={36}
                  className="mx-auto mb-2 text-gray-300"
                />
                <p className="text-sm text-gray-500">
                  No stock movements recorded for this batch.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-[#e2e8f0]">
                <table className="table w-full">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Quantity</th>
                      <th>Reference</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailMovements.map((movement) => (
                      <tr key={movement.id} className="hover:bg-[#f8fafc]">
                        <td className="text-gray-600">
                          {movement.created_at
                            ? new Date(movement.created_at).toLocaleString()
                            : "-"}
                        </td>
                        <td>
                          <span className="rounded-full border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-1 text-xs font-medium text-gray-700">
                            {MOVEMENT_LABELS[movement.movement_type] ||
                              movement.movement_type ||
                              "-"}
                          </span>
                        </td>
                        <td className="font-semibold text-gray-900">
                          {Number(movement.quantity || 0).toLocaleString()}
                        </td>
                        <td className="font-mono text-xs text-gray-600">
                          {movement.reference_number || "-"}
                        </td>
                        <td className="max-w-xs truncate text-gray-600">
                          {movement.notes || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="card">
            <h2 className="mb-1 flex items-center gap-2 text-base font-bold text-gray-900">
              <ShieldAlert size={18} className="text-[#0d7c78]" /> Expiry action
              log
            </h2>
            <p className="mb-4 text-xs text-gray-500">
              Confirmed quarantine, disposal and return actions.
            </p>
            {detailActionLogs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#e2e8f0] py-8 text-center">
                <p className="text-sm text-gray-500">
                  No expiry actions recorded yet.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {detailActionLogs.map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-gray-900">
                        {ACTION_LABELS[log.action_type] || log.action_type}
                      </p>
                      <span className="flex-shrink-0 text-[10px] text-gray-500">
                        {log.performed_at
                          ? new Date(log.performed_at).toLocaleDateString()
                          : ""}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-gray-600">
                      {Number(log.quantity_affected || 0).toLocaleString()}{" "}
                      unit(s)
                    </p>
                    {log.notes && (
                      <p className="mt-1 break-words text-xs text-gray-500">
                        {log.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {actionModal && renderActionModal()}
      </div>
    );
  }

  // ---------- Main overview ----------
  function renderActionModal() {
    if (!actionModal) return null;
    const batch = classifiedBatches.find(
      (item) => item.id === actionModal.batchId
    );
    if (!batch) return null;
    const copy = ACTION_COPY[actionModal.type];
    const Icon = copy.icon;
    const isQuarantine = actionModal.type === "quarantine";

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label={copy.title}
      >
        <div
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={closeActionModal}
        />
        <div className="relative w-full max-w-md rounded-2xl border border-[#e2e8f0] bg-white p-5 shadow-2xl sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ${copy.iconClass}`}
              >
                <Icon size={19} />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">
                  {copy.title}
                </h3>
                <p className="mt-0.5 text-xs text-gray-500">
                  {batch.medicineName} · Batch {batch.batch_number || "-"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={closeActionModal}
              className="rounded-lg p-1 text-gray-400 hover:bg-[#f8fafc] hover:text-gray-700"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>

          <form onSubmit={handleConfirmAction} className="space-y-4">
            {isQuarantine ? (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                Confirm quarantine of all{" "}
                <span className="font-semibold">
                  {batch.quantity.toLocaleString()} unit(s)
                </span>{" "}
                in this batch. The batch is marked as quarantined and excluded
                from usable stock. The batch record is not deleted.
              </p>
            ) : (
              <p
                className={`rounded-xl border p-3 text-sm ${
                  actionModal.type === "dispose"
                    ? "border-red-200 bg-red-50 text-red-800"
                    : "border-blue-200 bg-blue-50 text-blue-800"
                }`}
              >
                {actionModal.type === "dispose"
                  ? "This records disposal of expired stock. The batch record and all stock movement history stay in the system. This action cannot be undone."
                  : "This records a return of expired stock to the supplier. The batch record and all stock movement history stay in the system."}
                {actionModal.type === "return" &&
                  !(batch.supplier || "").trim() && (
                    <span className="mt-2 block font-semibold text-red-700">
                      No supplier is recorded for this batch. Add a supplier
                      first, or record disposal instead.
                    </span>
                  )}
              </p>
            )}

            {!isQuarantine && (
              <div>
                <label
                  htmlFor="action-quantity"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-500"
                >
                  Quantity ({batch.quantity.toLocaleString()} on hand)
                </label>
                <input
                  id="action-quantity"
                  type="number"
                  min="1"
                  max={batch.quantity}
                  step="1"
                  required
                  value={actionModal.quantity}
                  onChange={(event) =>
                    setActionModal({
                      ...actionModal,
                      quantity: event.target.value,
                    })
                  }
                  className="input-field"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="action-reference"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-500"
              >
                Reference number (optional)
              </label>
              <input
                id="action-reference"
                type="text"
                value={actionModal.reference}
                onChange={(event) =>
                  setActionModal({
                    ...actionModal,
                    reference: event.target.value,
                  })
                }
                placeholder={
                  isQuarantine
                    ? "e.g. quarantine note number"
                    : actionModal.type === "dispose"
                      ? "e.g. disposal certificate number"
                      : "e.g. supplier return note number"
                }
                className="input-field"
              />
            </div>

            <div>
              <label
                htmlFor="action-notes"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-gray-500"
              >
                Notes (optional)
              </label>
              <textarea
                id="action-notes"
                rows={3}
                value={actionModal.notes}
                onChange={(event) =>
                  setActionModal({ ...actionModal, notes: event.target.value })
                }
                placeholder="Add details about this action"
                className="input-field resize-none"
              />
            </div>

            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeActionModal}
                disabled={submitting}
                className={SECONDARY_BUTTON}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className={copy.confirmClass}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Processing...
                  </>
                ) : (
                  copy.confirmLabel
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {messageBanner}

      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-widest text-[#0d7c78]">
            Pharmacy Supply Chain
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">
            Expiry Tracking
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-gray-500">
            Monitor medicine expiry dates, manage expired and at-risk stock,
            review alerts, and generate expiry reports.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <button
            type="button"
            onClick={handleExportFiltered}
            disabled={loading || filteredBatches.length === 0}
            className={SECONDARY_BUTTON}
          >
            <Download size={16} /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => loadData()}
            disabled={loading}
            className={PRIMARY_BUTTON}
          >
            {loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <RefreshCw size={16} />
            )}
            Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-96 items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#0d7c78] border-t-transparent" />
            <p className="text-sm text-gray-500">Loading expiry data...</p>
          </div>
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertTriangle size={40} className="mx-auto mb-3 text-red-500" />
          <h2 className="text-lg font-bold text-red-800">
            Could not load expiry tracking data
          </h2>
          <p className="mx-auto mt-1 max-w-lg break-words text-sm text-red-700">
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => loadData()}
            className={`${PRIMARY_BUTTON} mt-4`}
          >
            <RefreshCw size={16} /> Try again
          </button>
        </div>
      ) : (
        <>
          {/* 1. Expiry Overview Dashboard */}
          <section>
            <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Expiry overview
                </h2>
                <p className="text-sm text-gray-500">
                  Live figures from current batch records. Each batch is counted
                  once in the at-risk totals.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {cards.map((card) => (
                <SummaryCard key={card.title} {...card} />
              ))}
            </div>
            <p className="mt-3 flex items-start gap-2 text-xs text-gray-500">
              <Info size={14} className="mt-0.5 flex-shrink-0" />
              Estimated values use remaining batch quantity × unit cost. These
              are estimated inventory cost values, not confirmed financial
              losses.
            </p>
          </section>

          {/* 2. Expiry Alert Centre */}
          <section>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
                  <ShieldAlert size={20} className="text-[#0d7c78]" /> Expiry
                  alert centre
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Batches approaching expiry, needing urgent attention, or
                  already expired. Thresholds:{" "}
                  {thresholds
                    .slice()
                    .sort((a, b) => b - a)
                    .map((threshold) =>
                      threshold === 0 ? "on expiry" : `${threshold} days`
                    )
                    .join(", ")}
                  .
                </p>
              </div>
              <span
                className={`inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-semibold ${
                  alerts.length > 0
                    ? "bg-red-100 text-red-700"
                    : "bg-green-100 text-green-700"
                }`}
              >
                {alerts.length} active alert{alerts.length === 1 ? "" : "s"}
              </span>
            </div>

            {alerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#e2e8f0] bg-white px-4 py-12 text-center">
                <ShieldAlert size={44} className="mb-3 text-green-400" />
                <p className="text-sm font-medium text-gray-600">
                  No active expiry alerts.
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  No batches with remaining stock have crossed an active alert
                  threshold.
                </p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-sm">
                <div className="max-h-96 overflow-auto">
                  <table className="table w-full">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <th>Medicine</th>
                        <th>Batch number</th>
                        <th>Expiry date</th>
                        <th>Remaining qty</th>
                        <th>Alert level</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {alerts.map((alert) => (
                        <tr key={alert.id} className="hover:bg-[#f8fafc]">
                          <td>
                            <p className="text-sm font-medium text-gray-900">
                              {alert.batch.medicineName}
                            </p>
                            {alert.batch.genericName && (
                              <p className="text-xs text-gray-500">
                                {alert.batch.genericName}
                              </p>
                            )}
                          </td>
                          <td className="font-mono text-sm text-gray-900">
                            {alert.batch.batch_number || "-"}
                          </td>
                          <td className="text-sm text-gray-600">
                            {formatDateOnly(alert.batch.expiry_date)}
                          </td>
                          <td className="text-sm font-semibold text-gray-900">
                            {alert.batch.quantity.toLocaleString()}
                          </td>
                          <td>
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                                alert.level === "error"
                                  ? "bg-red-100 text-red-700"
                                  : alert.level === "warning"
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-blue-100 text-blue-700"
                              }`}
                            >
                              {alert.label}
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              onClick={() => openBatchDetails(alert.batch)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0d7c78] hover:underline"
                            >
                              <Eye size={14} /> View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          {/* 3. Expiry Monitoring Table */}
          <section>
            <div className="mb-4">
              <h2 className="text-lg font-bold text-gray-900">
                Batch expiry monitoring
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Earliest expiry dates are shown first by default.{" "}
                {filteredBatches.length} batch
                {filteredBatches.length === 1 ? "" : "es"} found.
              </p>
            </div>

            <div className="card mb-4 p-4 sm:p-5">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-gray-500">
                <SlidersHorizontal size={14} className="text-[#0d7c78]" />
                Search and filters
              </div>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div className="relative md:col-span-2 xl:col-span-1">
                  <Search
                    size={17}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(event) => {
                      setSearchTerm(event.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search medicine or batch number..."
                    aria-label="Search by medicine name or batch number"
                    className="input-field pl-10"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Filter by expiry status"
                  className="select-field"
                >
                  <option value="all">All expiry statuses</option>
                  <option value="expired">Expired</option>
                  <option value="critical">Critical (0–30 days)</option>
                  <option value="warning">Warning (31–60 days)</option>
                  <option value="upcoming">Upcoming (61–90 days)</option>
                  <option value="safe">Safe (over 90 days)</option>
                </select>

                <select
                  value={supplierFilter}
                  onChange={(event) => {
                    setSupplierFilter(event.target.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Filter by supplier"
                  className="select-field"
                >
                  <option value="all">All suppliers</option>
                  {supplierOptions.map((supplier) => (
                    <option key={supplier} value={supplier}>
                      {supplier}
                    </option>
                  ))}
                </select>

                <select
                  value={sortBy}
                  onChange={(event) => {
                    setSortBy(event.target.value);
                    setCurrentPage(1);
                  }}
                  aria-label="Sort batches"
                  className="select-field"
                >
                  <option value="expiry_asc">Sort: earliest expiry first</option>
                  <option value="expiry_desc">Sort: latest expiry first</option>
                  <option value="medicine_asc">Sort: medicine name (A–Z)</option>
                  <option value="quantity_desc">
                    Sort: highest quantity first
                  </option>
                </select>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label
                    htmlFor="expiry-from"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                  >
                    Expiry date from
                  </label>
                  <input
                    id="expiry-from"
                    type="date"
                    value={expiryFrom}
                    onChange={(event) => {
                      setExpiryFrom(event.target.value);
                      setCurrentPage(1);
                    }}
                    className="input-field"
                  />
                </div>
                <div>
                  <label
                    htmlFor="expiry-to"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                  >
                    Expiry date to
                  </label>
                  <input
                    id="expiry-to"
                    type="date"
                    value={expiryTo}
                    onChange={(event) => {
                      setExpiryTo(event.target.value);
                      setCurrentPage(1);
                    }}
                    className="input-field"
                  />
                </div>
                <div className="flex items-end gap-2 sm:col-span-2">
                  <button
                    type="button"
                    onClick={clearFilters}
                    className={SECONDARY_BUTTON}
                  >
                    <X size={15} /> Clear filters
                  </button>
                </div>
              </div>
            </div>

            {filteredBatches.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#e2e8f0] bg-white px-4 py-14 text-center">
                <Package size={44} className="mb-3 text-gray-300" />
                <p className="text-sm font-medium text-gray-600">
                  {batches.length === 0
                    ? "No batch records found."
                    : "No batches match your search and filters."}
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  {batches.length === 0
                    ? "Receive stock to create batch records."
                    : "Try a different search term or clear the filters."}
                </p>
                {batches.length > 0 && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className={`${SECONDARY_BUTTON} mt-4`}
                  >
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="overflow-x-auto rounded-2xl border border-[#e2e8f0] bg-white shadow-sm">
                  <table className="table w-full">
                    <thead>
                      <tr>
                        <th>Medicine</th>
                        <th>Batch number</th>
                        <th>Available qty</th>
                        <th>Mfg. date</th>
                        <th>Expiry date</th>
                        <th>Days remaining</th>
                        <th>Supplier</th>
                        <th>Unit cost</th>
                        <th>Est. stock value</th>
                        <th>Expiry status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paginatedBatches.map((batch) => {
                        const status = batch.classification;
                        const canAct =
                          isManager &&
                          status.key === "expired" &&
                          batch.quantity > 0;
                        return (
                          <tr
                            key={batch.id}
                            className="group hover:bg-[#f8fafc]"
                          >
                            <td>
                              <button
                                type="button"
                                onClick={() => openBatchDetails(batch)}
                                className="flex items-center gap-3 text-left"
                              >
                                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#0ea5a0]/10 text-sm font-bold text-[#0d7c78]">
                                  {(batch.medicineName || "?").charAt(0).toUpperCase()}
                                </span>
                                <span className="min-w-0">
                                  <span className="block max-w-[220px] truncate text-sm font-semibold text-gray-900 hover:text-[#0d7c78]">
                                    {batch.medicineName}
                                  </span>
                                  <span className="block max-w-[220px] truncate text-xs text-gray-500">
                                    {batch.genericName || "No generic name"}
                                    {batch.product?.strength
                                      ? ` · ${batch.product.strength}`
                                      : ""}
                                  </span>
                                </span>
                              </button>
                            </td>
                            <td className="font-mono text-sm text-gray-900">
                              {batch.batch_number || "-"}
                            </td>
                            <td>
                              <p
                                className={`text-sm font-semibold ${
                                  batch.quantity === 0
                                    ? "text-gray-400"
                                    : status.key === "expired"
                                      ? "text-red-600"
                                      : "text-gray-900"
                                }`}
                              >
                                {batch.quantity.toLocaleString()}
                              </p>
                              {batch.isQuarantined && (
                                <span className="text-[10px] font-semibold uppercase text-amber-600">
                                  Quarantined
                                </span>
                              )}
                              {!batch.isQuarantined &&
                                status.key === "expired" &&
                                batch.quantity > 0 && (
                                  <span className="text-[10px] font-semibold uppercase text-red-500">
                                    Not dispensable
                                  </span>
                                )}
                            </td>
                            <td className="text-sm text-gray-600">
                              {formatDateOnly(batch.manufacturing_date)}
                            </td>
                            <td className="text-sm font-medium text-gray-900">
                              {formatDateOnly(batch.expiry_date)}
                            </td>
                            <td>
                              <span
                                className={`text-xs font-bold ${
                                  status.days !== null && status.days < 0
                                    ? "text-red-600"
                                    : status.days !== null && status.days <= 30
                                      ? "text-orange-600"
                                      : status.days !== null &&
                                          status.days <= 90
                                        ? "text-amber-600"
                                        : "text-gray-700"
                                }`}
                              >
                                {status.days === null
                                  ? "-"
                                  : status.days < 0
                                    ? `${Math.abs(status.days)} day${Math.abs(status.days) === 1 ? "" : "s"} overdue`
                                    : `${status.days} day${status.days === 1 ? "" : "s"}`}
                              </span>
                            </td>
                            <td className="max-w-[160px] truncate text-sm text-gray-600">
                              {batch.supplier || "-"}
                            </td>
                            <td className="font-mono text-sm text-gray-600">
                              {formatCurrency(batch.unitCost)}
                            </td>
                            <td className="text-sm font-semibold text-gray-900">
                              {formatCurrency(batch.stockValue)}
                            </td>
                            <td>
                              <StatusBadge status={status} />
                            </td>
                            <td>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openBatchDetails(batch)}
                                  title="View batch details"
                                  aria-label="View batch details"
                                  className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-[#f8fafc] hover:text-[#0d7c78]"
                                >
                                  <Eye size={16} />
                                </button>
                                {canAct && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openAction("quarantine", batch)
                                      }
                                      disabled={batch.isQuarantined}
                                      title={
                                        batch.isQuarantined
                                          ? "Batch is already quarantined"
                                          : "Mark as quarantined"
                                      }
                                      aria-label="Mark as quarantined"
                                      className="rounded-lg p-2 text-amber-600 transition-colors hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <ShieldAlert size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openAction("dispose", batch)}
                                      title="Record disposal"
                                      aria-label="Record disposal"
                                      className="rounded-lg p-2 text-red-600 transition-colors hover:bg-red-50"
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openAction("return", batch)}
                                      title="Record supplier return"
                                      aria-label="Record supplier return"
                                      className="rounded-lg p-2 text-blue-600 transition-colors hover:bg-blue-50"
                                    >
                                      <Undo2 size={16} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                    <span>
                      Page {safePage} of {totalPages} · Showing{" "}
                      {filteredBatches.length === 0
                        ? 0
                        : (safePage - 1) * pageSize + 1}
                      –
                      {Math.min(safePage * pageSize, filteredBatches.length)} of{" "}
                      {filteredBatches.length}
                    </span>
                    <label className="flex items-center gap-2">
                      Rows:
                      <select
                        value={pageSize}
                        onChange={(event) => {
                          setPageSize(Number(event.target.value));
                          setCurrentPage(1);
                        }}
                        aria-label="Rows per page"
                        className="rounded-lg border border-[#e2e8f0] bg-white px-2 py-1 text-xs text-gray-700"
                      >
                        <option value={10}>10</option>
                        <option value={20}>20</option>
                        <option value={50}>50</option>
                      </select>
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setCurrentPage(Math.max(1, safePage - 1))}
                      disabled={safePage === 1}
                      className={SMALL_SECONDARY}
                    >
                      <ChevronLeft size={14} /> Previous
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentPage(Math.min(totalPages, safePage + 1))
                      }
                      disabled={safePage === totalPages}
                      className={SMALL_SECONDARY}
                    >
                      Next <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* 4. Expired Stock Management */}
          <section>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
                  <AlertTriangle size={20} className="text-red-600" /> Expired
                  stock management
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Expired batches are classified automatically and excluded from
                  usable stock. Records are never deleted automatically. Every
                  quarantine, disposal and return action must be confirmed and is
                  recorded in stock movement history.
                </p>
              </div>
              <span
                className={`inline-flex w-fit flex-shrink-0 items-center rounded-full px-3 py-1 text-xs font-semibold ${
                  expiredWithStock.length > 0
                    ? "bg-red-100 text-red-700"
                    : "bg-green-100 text-green-700"
                }`}
              >
                {expiredWithStock.length} expired batch
                {expiredWithStock.length === 1 ? "" : "es"} with stock
              </span>
            </div>

            {expiredWithStock.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#e2e8f0] bg-white px-4 py-12 text-center">
                <ShieldAlert size={44} className="mb-3 text-green-400" />
                <p className="text-sm font-medium text-gray-600">
                  No expired batches with remaining stock.
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  Expired batches with zero quantity remain in the monitoring
                  history.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {expiredWithStock.map((batch) => (
                  <div key={batch.id} className="card flex flex-col p-4">
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-gray-900">
                          {batch.medicineName}
                        </p>
                        <p className="truncate text-xs text-gray-500">
                          {batch.genericName || "No generic name"} · Batch{" "}
                          <span className="font-mono">
                            {batch.batch_number || "-"}
                          </span>
                        </p>
                      </div>
                      <span className="flex-shrink-0 rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-red-700">
                        Expired
                      </span>
                    </div>

                    <div className="mb-4 grid grid-cols-2 gap-2 text-xs text-gray-600">
                      <p>
                        <span className="font-semibold text-gray-700">Qty:</span>{" "}
                        {batch.quantity.toLocaleString()}
                      </p>
                      <p>
                        <span className="font-semibold text-gray-700">
                          Expired:
                        </span>{" "}
                        {Math.abs(batch.classification.days)} day
                        {Math.abs(batch.classification.days) === 1 ? "" : "s"}{" "}
                        ago
                      </p>
                      <p>
                        <span className="font-semibold text-gray-700">
                          Expiry:
                        </span>{" "}
                        {formatDateOnly(batch.expiry_date)}
                      </p>
                      <p>
                        <span className="font-semibold text-gray-700">
                          Est. value:
                        </span>{" "}
                        {formatCurrency(batch.stockValue)}
                      </p>
                      <p className="col-span-2 truncate">
                        <span className="font-semibold text-gray-700">
                          Supplier:
                        </span>{" "}
                        {batch.supplier || "Not recorded"}
                      </p>
                    </div>

                    {batch.isQuarantined && (
                      <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                        Quarantined — excluded from usable stock.
                      </div>
                    )}

                    <div className="mt-auto space-y-2">
                      <button
                        type="button"
                        onClick={() => openBatchDetails(batch)}
                        className={`${SECONDARY_BUTTON} w-full py-2 text-sm`}
                      >
                        <Eye size={15} /> View batch details
                      </button>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <button
                          type="button"
                          onClick={() => openAction("quarantine", batch)}
                          disabled={!isManager || batch.isQuarantined}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-200 px-2 py-2 text-xs font-semibold text-amber-700 transition-colors hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <ShieldAlert size={14} /> Quarantine
                        </button>
                        <button
                          type="button"
                          onClick={() => openAction("dispose", batch)}
                          disabled={!isManager}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 px-2 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Trash2 size={14} /> Dispose
                        </button>
                        <button
                          type="button"
                          onClick={() => openAction("return", batch)}
                          disabled={!isManager}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 px-2 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Undo2 size={14} /> Return
                        </button>
                      </div>
                      {!isManager && (
                        <p className="text-center text-[11px] text-gray-400">
                          Manager access is required for expiry actions.
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 5. Expiry Reports */}
          <section>
            <div className="mb-4">
              <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
                <FileText size={20} className="text-[#0d7c78]" /> Expiry reports
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Generate expiry reports, filter by date range and supplier, and
                export to CSV. Values are estimated inventory cost.
              </p>
            </div>

            <div className="card space-y-5">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
                <div>
                  <label
                    htmlFor="report-type"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                  >
                    Report type
                  </label>
                  <select
                    id="report-type"
                    value={reportType}
                    onChange={(event) => setReportType(event.target.value)}
                    className="select-field"
                  >
                    {REPORT_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="report-supplier"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                  >
                    Supplier
                  </label>
                  <select
                    id="report-supplier"
                    value={reportSupplier}
                    onChange={(event) => setReportSupplier(event.target.value)}
                    className="select-field"
                  >
                    <option value="all">All suppliers</option>
                    {supplierOptions.map((supplier) => (
                      <option key={supplier} value={supplier}>
                        {supplier}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="report-from"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                  >
                    Expiry date from
                  </label>
                  <input
                    id="report-from"
                    type="date"
                    value={reportFrom}
                    onChange={(event) => setReportFrom(event.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label
                    htmlFor="report-to"
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                  >
                    Expiry date to
                  </label>
                  <input
                    id="report-to"
                    type="date"
                    value={reportTo}
                    onChange={(event) => setReportTo(event.target.value)}
                    className="input-field"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    Batches in report
                  </p>
                  <p className="mt-1 text-xl font-bold text-gray-900">
                    {reportSummary.count.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    Total quantity in report
                  </p>
                  <p className="mt-1 text-xl font-bold text-gray-900">
                    {reportSummary.quantity.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    Estimated stock value
                  </p>
                  <p className="mt-1 text-xl font-bold text-gray-900">
                    {formatCurrency(reportSummary.value)}
                  </p>
                  <p className="mt-1 text-[11px] text-gray-500">
                    Estimated inventory cost, not confirmed loss
                  </p>
                </div>
                <div className="rounded-xl border border-red-100 bg-red-50/60 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-red-600">
                    Total expired quantities
                  </p>
                  <p className="mt-1 text-xl font-bold text-red-700">
                    {stats.expiredUnits.toLocaleString()} units
                  </p>
                  <p className="mt-1 text-[11px] text-red-600">
                    All expired batches · Est. {formatCurrency(stats.expiredValue)}
                  </p>
                </div>
              </div>

              {reportBatches.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#e2e8f0] px-4 py-10 text-center">
                  <FileText size={38} className="mb-2 text-gray-300" />
                  <p className="text-sm font-medium text-gray-600">
                    No records match this report.
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    Change the report type, supplier, or expiry date range.
                  </p>
                </div>
              ) : (
                <div className="overflow-auto rounded-xl border border-[#e2e8f0]">
                  <div className="max-h-96 overflow-auto">
                    <table className="table w-full">
                      <thead className="sticky top-0 z-10">
                        <tr>
                          <th>Medicine / Generic</th>
                          <th>Batch</th>
                          <th>Qty</th>
                          <th>Expiry date</th>
                          <th>Days remaining</th>
                          <th>Supplier</th>
                          <th>Unit cost</th>
                          <th>Est. stock value</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportBatches.slice(0, 100).map((batch) => (
                          <tr key={batch.id} className="hover:bg-[#f8fafc]">
                            <td>
                              <p className="text-sm font-medium text-gray-900">
                                {batch.medicineName}
                              </p>
                              <p className="text-xs text-gray-500">
                                {batch.genericName || "No generic name"}
                              </p>
                            </td>
                            <td className="font-mono text-sm text-gray-900">
                              {batch.batch_number || "-"}
                            </td>
                            <td className="text-sm font-semibold text-gray-900">
                              {batch.quantity.toLocaleString()}
                            </td>
                            <td className="text-sm text-gray-600">
                              {formatDateOnly(batch.expiry_date)}
                            </td>
                            <td className="text-sm text-gray-600">
                              {formatDaysRemaining(batch.classification.days)}
                            </td>
                            <td className="max-w-[150px] truncate text-sm text-gray-600">
                              {batch.supplier || "-"}
                            </td>
                            <td className="font-mono text-sm text-gray-600">
                              {formatCurrency(batch.unitCost)}
                            </td>
                            <td className="text-sm font-semibold text-gray-900">
                              {formatCurrency(batch.stockValue)}
                            </td>
                            <td>
                              <StatusBadge status={batch.classification} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {reportBatches.length > 100 && (
                    <p className="border-t border-[#e2e8f0] bg-[#f8fafc] px-4 py-2 text-xs text-gray-500">
                      Preview shows the first 100 records. CSV export includes
                      all {reportBatches.length} records.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-col gap-3 border-t border-[#e2e8f0] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-gray-500">
                  CSV export uses the report type, supplier and expiry date
                  filters above. Estimated values are inventory cost, not
                  confirmed financial losses.
                </p>
                <button
                  type="button"
                  onClick={handleExportReport}
                  disabled={reportBatches.length === 0}
                  className={`${PRIMARY_BUTTON} w-full sm:w-auto`}
                >
                  <Download size={16} /> Export report (CSV)
                </button>
              </div>
            </div>
          </section>
        </>
      )}

      {actionModal && renderActionModal()}
    </div>
  );
}

export default ExpiryTracking;
