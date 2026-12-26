import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import { voidStockMovement } from "../services/stockManagement";
import { ConfirmModal } from "../components/ConfirmModal";
import { useToast } from "../components/Toast";
import { Modal, MOVEMENT_TYPE_META, Badge, formatDateTime } from "./stock-management/shared";
import { Activity, Ban, Search, ShieldCheck } from "lucide-react";

const DATE_FILTERS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "custom", label: "Custom Range" },
];

const STATUS_FILTERS = [
  { value: "all", label: "All statuses" },
  { value: "recorded", label: "Recorded only" },
  { value: "voided", label: "Voided only" },
];

function startOfDay(date = new Date()) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function startOfWeek(date = new Date()) {
  const result = startOfDay(date);
  const day = result.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  result.setDate(result.getDate() + diff);
  return result;
}

function startOfMonth(date = new Date()) {
  const result = startOfDay(date);
  result.setDate(1);
  return result;
}

function movementMeta(type) {
  return MOVEMENT_TYPE_META[type] || {
    label: type || "Movement",
    sign: 0,
    badge: "bg-gray-100 text-gray-700 border-gray-200",
  };
}

function StaffActivity({ role, profile }) {
  const isManager = role === "manager";
  const toast = useToast();

  const [profiles, setProfiles] = useState([]);
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [staffFilter, setStaffFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [medicineFilter, setMedicineFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("today");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [search, setSearch] = useState("");
  const [selectedMovement, setSelectedMovement] = useState(null);
  const [drugFocusId, setDrugFocusId] = useState(null);

  const [voidTarget, setVoidTarget] = useState(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidNotes, setVoidNotes] = useState("");
  const [voidError, setVoidError] = useState("");
  const [voidBusy, setVoidBusy] = useState(false);

  const loadActivity = useCallback(async () => {
    if (!isManager) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");
    try {
      const [profilesResult, productsResult, batchesResult, movementsResult] =
        await Promise.all([
          supabase.from("profiles").select("id, full_name, role, is_active"),
          supabase.from("products").select("*"),
          supabase.from("product_batches").select("*"),
          supabase
            .from("stock_movements")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(5000),
        ]);

      if (profilesResult.error) throw profilesResult.error;
      if (productsResult.error) throw productsResult.error;
      if (batchesResult.error) throw batchesResult.error;
      if (movementsResult.error) throw movementsResult.error;

      setProfiles(profilesResult.data || []);
      setProducts(productsResult.data || []);
      setBatches(batchesResult.data || []);
      setMovements(movementsResult.data || []);
    } catch (err) {
      setError(err.message || "Could not load staff activity.");
    } finally {
      setLoading(false);
    }
  }, [isManager]);

  useEffect(() => {
    loadActivity();
  }, [loadActivity]);

  const staffProfiles = useMemo(
    () => profiles.filter((item) => item.role === "staff"),
    [profiles]
  );

  const profileById = useMemo(() => {
    const map = new Map();
    profiles.forEach((item) => map.set(item.id, item));
    return map;
  }, [profiles]);

  const batchById = useMemo(() => {
    const map = new Map();
    batches.forEach((batch) => map.set(batch.id, batch));
    return map;
  }, [batches]);

  const productById = useMemo(() => {
    const map = new Map();
    products.forEach((product) => map.set(product.id, product));
    return map;
  }, [products]);

  const productByBatchId = useMemo(() => {
    const map = new Map();
    batches.forEach((batch) => {
      map.set(batch.id, productById.get(batch.product_id) || null);
    });
    return map;
  }, [batches, productById]);

  const productName = useCallback(
    (product) => {
      if (!product) return "Unknown";
      return `${product.generic_name || "Unknown"} ${product.strength || ""}`.trim();
    },
    []
  );

  const movementProduct = useCallback(
    (movement) => productByBatchId.get(movement.batch_id) || null,
    [productByBatchId]
  );

  const movementTypes = useMemo(() => {
    const types = new Set(movements.map((item) => item.movement_type));
    return ["all", ...Array.from(types).sort()];
  }, [movements]);

  const filteredMovements = useMemo(() => {
    const now = new Date();
    let rangeStart = null;
    let rangeEnd = null;

    if (dateFilter === "today") {
      rangeStart = startOfDay(now);
      rangeEnd = new Date(rangeStart);
      rangeEnd.setDate(rangeEnd.getDate() + 1);
    } else if (dateFilter === "week") {
      rangeStart = startOfWeek(now);
      rangeEnd = new Date(rangeStart);
      rangeEnd.setDate(rangeEnd.getDate() + 7);
    } else if (dateFilter === "month") {
      rangeStart = startOfMonth(now);
      rangeEnd = new Date(rangeStart);
      rangeEnd.setMonth(rangeEnd.getMonth() + 1);
    } else if (dateFilter === "custom") {
      if (customStart) rangeStart = new Date(customStart);
      if (customEnd) {
        rangeEnd = new Date(customEnd);
        rangeEnd.setDate(rangeEnd.getDate() + 1);
      }
    }

    return movements.filter((movement) => {
      if (staffFilter !== "all" && movement.created_by !== staffFilter) return false;
      if (typeFilter !== "all" && movement.movement_type !== typeFilter) return false;
      if (statusFilter === "recorded" && movement.voided_at) return false;
      if (statusFilter === "voided" && !movement.voided_at) return false;

      const movementDate = new Date(movement.created_at);
      if (rangeStart && movementDate < rangeStart) return false;
      if (rangeEnd && movementDate >= rangeEnd) return false;

      const staff = profileById.get(movement.created_by);
      const staffName = (staff?.full_name || "").toLowerCase();
      const product = productByBatchId.get(movement.batch_id);
      const medicineName = `${product?.generic_name || ""} ${product?.strength || ""} ${product?.brand_name || ""}`.toLowerCase();
      const query = search.trim().toLowerCase();
      const medicineQuery = medicineFilter.trim().toLowerCase();

      if (query && !staffName.includes(query) && !medicineName.includes(query) && !(movement.reference_number || "").toLowerCase().includes(query)) {
        return false;
      }
      if (medicineQuery && !medicineName.includes(medicineQuery)) {
        return false;
      }

      return true;
    });
  }, [
    movements,
    staffFilter,
    typeFilter,
    statusFilter,
    dateFilter,
    customStart,
    customEnd,
    search,
    medicineFilter,
    profileById,
    productByBatchId,
  ]);

  const todayStart = startOfDay(new Date());
  const todayMovements = useMemo(
    () =>
      movements.filter(
        (item) => new Date(item.created_at) >= todayStart && !item.voided_at
      ),
    [movements, todayStart]
  );

  const totalStaff = staffProfiles.length;
  const activeStaff = staffProfiles.filter((item) => item.is_active !== false).length;
  const activitiesToday = todayMovements.length;
  const dispensingToday = todayMovements.filter((item) => item.movement_type === "dispensed").length;
  const stockOperationsToday = todayMovements.length;

  const drugMovements = useMemo(() => {
    if (!drugFocusId) return [];
    return movements
      .filter((movement) => movementProduct(movement)?.id === drugFocusId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }, [drugFocusId, movements, movementProduct]);

  const drugFocus = drugFocusId ? productById.get(drugFocusId) : null;

  function possibleDuplicates(movement) {
    if (!movement) return [];
    return movements.filter(
      (item) =>
        item.id !== movement.id &&
        !item.voided_at &&
        item.batch_id === movement.batch_id &&
        item.movement_type === movement.movement_type &&
        Number(item.quantity) === Number(movement.quantity)
    );
  }

  function openVoid(movement) {
    setVoidTarget(movement);
    setVoidReason("");
    setVoidNotes("");
    setVoidError("");
  }

  async function handleVoid() {
    if (!voidTarget) return;
    const reason = voidReason.trim();
    if (reason.length < 5) {
      setVoidError("Enter a reason with at least 5 characters.");
      return;
    }

    setVoidBusy(true);
    setVoidError("");
    try {
      await voidStockMovement(voidTarget.id, reason, voidNotes.trim());
      toast.success(
        "The transaction is voided. The stock balance is corrected and both records are kept.",
        "Transaction voided"
      );
      setVoidTarget(null);
      setVoidReason("");
      setVoidNotes("");
      setSelectedMovement(null);
      await loadActivity();
    } catch (err) {
      setVoidError(err.message || "Could not void this transaction.");
    } finally {
      setVoidBusy(false);
    }
  }

  if (!isManager) {
    return (
      <div className="px-8 py-8 max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Staff Activity</h1>
        <p className="text-red-600 text-sm">Manager access required.</p>
      </div>
    );
  }

  const voidMovementMeta = voidTarget ? movementMeta(voidTarget.movement_type) : null;

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Activity size={24} className="text-[#0d7c78]" />
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Staff Activity</h1>
          <p className="text-gray-500 text-sm">
            Monitor staff actions and stock movements recorded in the system.
          </p>
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Total Staff</p>
          <p className="text-3xl font-bold text-gray-900">{totalStaff}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Active Staff</p>
          <p className="text-3xl font-bold text-green-700">{activeStaff}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Activities Today</p>
          <p className="text-3xl font-bold text-[#0d7c78]">{activitiesToday}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Dispensing Today</p>
          <p className="text-3xl font-bold text-blue-700">{dispensingToday}</p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Stock Operations Today</p>
          <p className="text-3xl font-bold text-purple-700">{stockOperationsToday}</p>
        </div>
      </div>

      <div className="card p-5">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-7 gap-4">
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Staff Member</label>
            <select className="select-field" value={staffFilter} onChange={(e) => setStaffFilter(e.target.value)}>
              <option value="all">All staff</option>
              {staffProfiles.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.full_name || "Unnamed"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Activity Type</label>
            <select className="select-field" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              {movementTypes.map((type) => (
                <option key={type} value={type}>
                  {type === "all" ? "All types" : movementMeta(type).label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Status</label>
            <select className="select-field" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              {STATUS_FILTERS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Medicine</label>
            <input
              type="text"
              className="input-field"
              placeholder="Search medicine"
              value={medicineFilter}
              onChange={(e) => setMedicineFilter(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Date Range</label>
            <select className="select-field" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}>
              {DATE_FILTERS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Search</label>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                className="input-field pl-10"
                placeholder="Staff, medicine or reference"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="flex items-end">
            <div className="text-xs text-gray-500 w-full">
              {dateFilter === "custom" && (
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" className="input-field" value={customStart} onChange={(e) => setCustomStart(e.target.value)} />
                  <input type="date" className="input-field" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="card p-8 text-center text-gray-400">Loading activity...</div>
      ) : filteredMovements.length === 0 ? (
        <div className="card p-8 text-center text-gray-400">No activity found.</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Staff Member</th>
                <th>Activity Type</th>
                <th>Description</th>
                <th>Medicine / Product</th>
                <th>Quantity</th>
                <th>Date / Time</th>
                <th>Reference ID</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredMovements.map((movement) => {
                const staff = profileById.get(movement.created_by);
                const product = movementProduct(movement);
                const isVoided = Boolean(movement.voided_at);
                return (
                  <tr key={movement.id} className={isVoided ? "opacity-60" : ""}>
                    <td className="font-medium text-gray-900">{staff?.full_name || "Unknown staff"}</td>
                    <td>{movementMeta(movement.movement_type).label}</td>
                    <td>{movement.notes || movement.reason || "Stock movement recorded"}</td>
                    <td>
                      {product ? (
                        <button
                          type="button"
                          className="text-left text-[#0d7c78] hover:underline"
                          onClick={() => setDrugFocusId(product.id)}
                          title="Open this drug's transaction history"
                        >
                          {productName(product)}
                        </button>
                      ) : (
                        "Unknown"
                      )}
                    </td>
                    <td>{movement.quantity}</td>
                    <td>{formatDateTime(movement.created_at)}</td>
                    <td className="font-mono text-xs">{movement.reference_number || movement.id}</td>
                    <td>
                      <Badge
                        className={
                          isVoided
                            ? "bg-red-50 text-red-700 border-red-200"
                            : "bg-green-50 text-green-700 border-green-200"
                        }
                      >
                        {isVoided ? "Voided" : "Recorded"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap">
                      <button
                        type="button"
                        className="btn-ghost text-xs py-1 px-2"
                        onClick={() => setSelectedMovement(movement)}
                      >
                        View
                      </button>
                      {product && (
                        <button
                          type="button"
                          className="btn-ghost text-xs py-1 px-2"
                          onClick={() => setDrugFocusId(product.id)}
                        >
                          Drug history
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedMovement && (
        <Modal
          title="Activity details"
          subtitle={formatDateTime(selectedMovement.created_at)}
          size="lg"
          onClose={() => setSelectedMovement(null)}
          footer={
            <>
              <button
                type="button"
                className="btn-secondary text-sm"
                onClick={() => setSelectedMovement(null)}
              >
                Close
              </button>
              {!selectedMovement.voided_at && !selectedMovement.reversal_of && (
                <button
                  type="button"
                  className="btn-primary text-sm bg-red-600 hover:bg-red-700"
                  onClick={() => openVoid(selectedMovement)}
                >
                  <Ban size={15} className="mr-2" />
                  Void transaction
                </button>
              )}
            </>
          }
        >
          <div className="space-y-4 text-sm">
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 space-y-2">
              <p><span className="text-gray-500">Staff member:</span> <strong>{profileById.get(selectedMovement.created_by)?.full_name || "Unknown staff"}</strong></p>
              <p><span className="text-gray-500">Activity type:</span> <strong>{movementMeta(selectedMovement.movement_type).label}</strong></p>
              <p><span className="text-gray-500">Medicine:</span> <strong>{productName(movementProduct(selectedMovement))}</strong></p>
              <p><span className="text-gray-500">Batch:</span> <strong>{batchById.get(selectedMovement.batch_id)?.batch_number || "-"}</strong></p>
              <p><span className="text-gray-500">Expiry:</span> <strong>{batchById.get(selectedMovement.batch_id)?.expiry_date || "-"}</strong></p>
              <p><span className="text-gray-500">Quantity:</span> <strong>{selectedMovement.quantity}</strong></p>
              <p><span className="text-gray-500">Reason:</span> <strong>{selectedMovement.reason || "-"}</strong></p>
              <p><span className="text-gray-500">Reference:</span> <strong className="font-mono text-xs">{selectedMovement.reference_number || selectedMovement.id}</strong></p>
              <p>
                <span className="text-gray-500">Status:</span>{" "}
                <Badge className={selectedMovement.voided_at ? "bg-red-50 text-red-700 border-red-200" : "bg-green-50 text-green-700 border-green-200"}>
                  {selectedMovement.voided_at ? "Voided" : "Recorded"}
                </Badge>
              </p>
              {selectedMovement.reversal_of && (
                <p className="text-xs text-amber-700">
                  This is a reversal record for transaction <span className="font-mono">{selectedMovement.reversal_of}</span>.
                </p>
              )}
            </div>

            {selectedMovement.notes && (
              <div>
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Notes</p>
                <p className="text-sm text-gray-700 whitespace-pre-wrap">{selectedMovement.notes}</p>
              </div>
            )}

            {selectedMovement.voided_at && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-4 space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-red-700">Void information</p>
                <p><span className="text-gray-500">Voided by:</span> <strong>{profileById.get(selectedMovement.voided_by)?.full_name || "Unknown manager"}</strong></p>
                <p><span className="text-gray-500">Voided on:</span> <strong>{formatDateTime(selectedMovement.voided_at)}</strong></p>
                <p><span className="text-gray-500">Reason:</span> <strong>{selectedMovement.void_reason || "-"}</strong></p>
              </div>
            )}

            {!selectedMovement.voided_at && (() => {
              const duplicates = possibleDuplicates(selectedMovement);
              if (duplicates.length === 0) return null;
              return (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2">
                    Possible duplicate entries ({duplicates.length})
                  </p>
                  <ul className="space-y-1 text-xs text-amber-900">
                    {duplicates.slice(0, 5).map((item) => (
                      <li key={item.id}>
                        {formatDateTime(item.created_at)} · {profileById.get(item.created_by)?.full_name || "Unknown staff"} · Qty {item.quantity}
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-amber-800 mt-2">
                    Same batch, type and quantity. Check these entries before you void one.
                  </p>
                </div>
              );
            })()}
          </div>
        </Modal>
      )}

      {drugFocus && (
        <Modal
          title="Drug transaction history"
          subtitle={productName(drugFocus)}
          size="lg"
          onClose={() => setDrugFocusId(null)}
          footer={
            <button type="button" className="btn-secondary text-sm" onClick={() => setDrugFocusId(null)}>
              Close
            </button>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-gray-500">
              {drugMovements.length} recorded transaction{drugMovements.length === 1 ? "" : "s"} for this drug, newest first.
              Voided entries stay in the list and show their reason.
            </p>
            {drugMovements.length === 0 ? (
              <div className="text-sm text-gray-400 py-6 text-center">No transactions for this drug yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date / Time</th>
                      <th>Type</th>
                      <th>Batch</th>
                      <th className="text-right">Qty</th>
                      <th>Staff</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {drugMovements.map((item) => (
                      <tr key={item.id} className={item.voided_at ? "opacity-60" : ""}>
                        <td className="text-xs">{formatDateTime(item.created_at)}</td>
                        <td className="text-xs">{movementMeta(item.movement_type).label}</td>
                        <td className="text-xs">{batchById.get(item.batch_id)?.batch_number || "-"}</td>
                        <td className="text-right font-semibold">{item.quantity}</td>
                        <td className="text-xs">{profileById.get(item.created_by)?.full_name || "-"}</td>
                        <td>
                          <Badge className={item.voided_at ? "bg-red-50 text-red-700 border-red-200" : "bg-green-50 text-green-700 border-green-200"}>
                            {item.voided_at ? "Voided" : "Recorded"}
                          </Badge>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="text-xs text-[#0d7c78] hover:underline"
                            onClick={() => setSelectedMovement(item)}
                          >
                            Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Modal>
      )}

      {voidTarget && (
        <ConfirmModal
          title="Void transaction"
          description="The original transaction stays in the audit trail and is marked as voided. Stock is corrected with a balancing reversal record."
          itemName={`${voidMovementMeta?.label || "Transaction"} · Qty ${voidTarget.quantity} · ${productName(movementProduct(voidTarget))}`}
          warning="This does not delete data. The manager, date, time and reason are recorded."
          type="warning"
          confirmLabel="Void transaction"
          cancelLabel="Cancel"
          loading={voidBusy}
          onCancel={() => {
            if (!voidBusy) {
              setVoidTarget(null);
              setVoidError("");
            }
          }}
          onConfirm={handleVoid}
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                Reason for voiding <span className="text-red-600">*</span>
              </label>
              <textarea
                className="input-field min-h-[80px]"
                placeholder="For example: duplicate entry, wrong quantity or wrong medicine"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                disabled={voidBusy}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                Extra notes (optional)
              </label>
              <textarea
                className="input-field min-h-[60px]"
                value={voidNotes}
                onChange={(e) => setVoidNotes(e.target.value)}
                disabled={voidBusy}
              />
            </div>
            {voidError && (
              <div className="alert-error text-sm" role="alert">
                {voidError}
              </div>
            )}
          </div>
        </ConfirmModal>
      )}

      <p className="text-xs text-gray-400 flex items-center gap-1">
        <ShieldCheck size={12} />
        Activity is loaded from recorded stock movements and staff profiles. Manager-only corrections are logged.
      </p>
    </div>
  );
}

export default StaffActivity;
