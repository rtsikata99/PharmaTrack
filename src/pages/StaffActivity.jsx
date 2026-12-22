import { useEffect, useMemo, useState } from "react";
import { supabase } from "../services/supabase";
import {
  Activity,
  Calendar,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

const DATE_FILTERS = [
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "custom", label: "Custom Range" },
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

function StaffActivity({ role, profile }) {
  const isManager = role === "manager";

  const [profiles, setProfiles] = useState([]);
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [staffFilter, setStaffFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [medicineFilter, setMedicineFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("today");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [search, setSearch] = useState("");
  const [selectedMovement, setSelectedMovement] = useState(null);

  useEffect(() => {
    if (!isManager) {
      setLoading(false);
      return;
    }

    let active = true;

    async function load() {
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

        if (!active) return;
        setProfiles(profilesResult.data || []);
        setProducts(productsResult.data || []);
        setBatches(batchesResult.data || []);
        setMovements(movementsResult.data || []);
      } catch (err) {
        if (!active) return;
        setError(err.message || "Could not load staff activity.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [isManager]);

  const staffProfiles = useMemo(
    () => profiles.filter((item) => item.role === "staff"),
    [profiles]
  );

  const profileById = useMemo(() => {
    const map = new Map();
    profiles.forEach((item) => map.set(item.id, item));
    return map;
  }, [profiles]);

  const productByBatchId = useMemo(() => {
    const batchMap = new Map(batches.map((batch) => [batch.id, batch]));
    const map = new Map();
    batchMap.forEach((batch, batchId) => {
      const product = products.find((item) => item.id === batch.product_id);
      map.set(batchId, product || null);
    });
    return map;
  }, [batches, products]);

  const batchById = useMemo(() => {
    const map = new Map();
    batches.forEach((batch) => map.set(batch.id, batch));
    return map;
  }, [batches]);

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
      movements.filter((item) => new Date(item.created_at) >= todayStart),
    [movements, todayStart]
  );

  const totalStaff = staffProfiles.length;
  const activeStaff = staffProfiles.filter((item) => item.is_active !== false).length;
  const activitiesToday = todayMovements.length;
  const dispensingToday = todayMovements.filter((item) => item.movement_type === "dispensed").length;
  const stockOperationsToday = todayMovements.length;

  if (!isManager) {
    return (
      <div className="px-8 py-8 max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Staff Activity</h1>
        <p className="text-red-600 text-sm">Manager access required.</p>
      </div>
    );
  }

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
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-4">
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
                  {type === "all" ? "All types" : type}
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
            <div className="text-xs text-gray-500">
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
                const product = productByBatchId.get(movement.batch_id);
                const batch = batchById.get(movement.batch_id);
                const medicineName = product
                  ? `${product.generic_name || "Unknown"} ${product.strength || ""}`.trim()
                  : "Unknown";
                return (
                  <tr key={movement.id}>
                    <td className="font-medium text-gray-900">{staff?.full_name || "Unknown staff"}</td>
                    <td className="capitalize">{movement.movement_type}</td>
                    <td>{movement.notes || movement.reason || "Stock movement recorded"}</td>
                    <td>{medicineName}</td>
                    <td>{movement.quantity}</td>
                    <td>{new Date(movement.created_at).toLocaleString()}</td>
                    <td className="font-mono text-xs">{movement.reference_number || movement.id}</td>
                    <td>
                      <span className="badge badge-success">Recorded</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn-ghost text-xs py-1 px-2"
                        onClick={() => setSelectedMovement(movement)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {selectedMovement && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">Activity Details</h2>
              <button type="button" className="text-gray-400 hover:text-gray-600" onClick={() => setSelectedMovement(null)}>
                <X size={20} />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Staff Member</span>
                <span className="font-medium text-gray-900 text-right">
                  {profileById.get(selectedMovement.created_by)?.full_name || "Unknown staff"}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Activity Type</span>
                <span className="font-medium text-gray-900 capitalize">{selectedMovement.movement_type}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Medicine</span>
                <span className="font-medium text-gray-900 text-right">
                  {(() => {
                    const product = productByBatchId.get(selectedMovement.batch_id);
                    return product ? `${product.generic_name || "Unknown"} ${product.strength || ""}`.trim() : "Unknown";
                  })()}
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Quantity</span>
                <span className="font-medium text-gray-900">{selectedMovement.quantity}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Batch Number</span>
                <span className="font-medium text-gray-900">{batchById.get(selectedMovement.batch_id)?.batch_number || "-"}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Date / Time</span>
                <span className="font-medium text-gray-900">{new Date(selectedMovement.created_at).toLocaleString()}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Reference ID</span>
                <span className="font-medium text-gray-900 font-mono text-xs">{selectedMovement.reference_number || selectedMovement.id}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-gray-500">Status</span>
                <span className="font-medium text-gray-900">Recorded</span>
              </div>
            </div>
            <button type="button" className="btn-primary w-full" onClick={() => setSelectedMovement(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      <p className="text-xs text-gray-400 flex items-center gap-1">
        <ShieldCheck size={12} />
        Activity is loaded from recorded stock movements and staff profiles.
      </p>
    </div>
  );
}

export default StaffActivity;
