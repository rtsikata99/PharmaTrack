import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Filter,
  History,
  RefreshCw,
  Search,
} from "lucide-react";
import { supabase } from "../../services/supabase";
import {
  fetchCatalogue,
  fetchStaffDirectory,
  getErrorMessage,
  productLabel,
} from "../../services/stockManagement";
import {
  Alert,
  Badge,
  EmptyState,
  LoadingBlock,
  Modal,
  MOVEMENT_FILTERS,
  MOVEMENT_TYPE_META,
  Spinner,
  StockPageHeader,
  formatDateTime,
} from "./shared";

function MovementHistory({ onBack }) {
  const [movements, setMovements] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [catalogue, setCatalogue] = useState({ products: [], batches: [] });
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");

  const [medicineSearch, setMedicineSearch] = useState("");
  const [batchSearch, setBatchSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [staffFilter, setStaffFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const [detail, setDetail] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [movResult, profileResult, cat, staffList] = await Promise.all([
        supabase.from("stock_movements").select("*").order("created_at", { ascending: false }).limit(2000),
        supabase.from("profiles").select("id, full_name, role"),
        fetchCatalogue(),
        fetchStaffDirectory(),
      ]);
      if (movResult.error) throw movResult.error;
      if (profileResult.error) throw profileResult.error;
      setMovements(movResult.data || []);
      setProfiles(profileResult.data || []);
      setCatalogue(cat);
      setStaff(staffList || []);
    } catch (err) {
      console.error("Movement history load error:", err);
      setLoadError(getErrorMessage(err, "Could not load movement history."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const batchMap = useMemo(() => {
    const map = {};
    catalogue.batches.forEach((b) => {
      map[b.id] = b;
    });
    return map;
  }, [catalogue.batches]);

  const productMap = useMemo(() => {
    const map = {};
    catalogue.products.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [catalogue.products]);

  const profileMap = useMemo(() => {
    const map = {};
    profiles.forEach((p) => {
      map[p.id] = p.full_name || p.id;
    });
    return map;
  }, [profiles]);

  const movementTypeMeta = (type) => MOVEMENT_TYPE_META[type] || { label: type || "Movement", badge: "bg-gray-100 text-gray-700 border-gray-200" };

  const filtered = useMemo(() => {
    const medicineQuery = medicineSearch.trim().toLowerCase();
    const batchQuery = batchSearch.trim().toLowerCase();
    const selectedFilter = MOVEMENT_FILTERS.find((f) => f.value === typeFilter);
    const allowedTypes = selectedFilter?.types || null;

    return movements.filter((m) => {
      const batch = batchMap[m.batch_id];
      const product = batch ? productMap[batch.product_id] : null;
      const productName = product ? productLabel(product) : "";
      const batchNumber = batch?.batch_number || "";

      if (medicineQuery && !productName.toLowerCase().includes(medicineQuery) && !batchNumber.toLowerCase().includes(medicineQuery)) {
        return false;
      }
      if (batchQuery && !batchNumber.toLowerCase().includes(batchQuery)) {
        return false;
      }
      if (allowedTypes && !allowedTypes.includes(m.movement_type)) {
        return false;
      }
      if (staffFilter !== "all" && m.created_by !== staffFilter) {
        return false;
      }
      if (fromDate) {
        const created = new Date(m.created_at);
        const from = new Date(fromDate + "T00:00:00");
        if (created < from) return false;
      }
      if (toDate) {
        const created = new Date(m.created_at);
        const to = new Date(toDate + "T23:59:59");
        if (created > to) return false;
      }
      return true;
    });
  }, [movements, batchMap, productMap, medicineSearch, batchSearch, typeFilter, staffFilter, fromDate, toDate]);

  function exportCsv() {
    const headers = [
      "Date/Time",
      "Medicine",
      "Batch",
      "Movement type",
      "Quantity",
      "Reference",
      "Reason",
      "User",
    ];
    const rows = filtered.map((m) => {
      const batch = batchMap[m.batch_id];
      const product = batch ? productMap[batch.product_id] : null;
      const meta = movementTypeMeta(m.movement_type);
      return [
        formatDateTime(m.created_at),
        product ? productLabel(product) : "",
        batch?.batch_number || "",
        meta.label,
        m.quantity,
        m.reference_number || "",
        m.reason || "",
        profileMap[m.created_by] || m.created_by || "",
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `stock-movements-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
      <StockPageHeader
        icon={History}
        title="Stock Movement History"
        description="Searchable audit trail of every stock change. Records cannot be edited or deleted."
        onBack={onBack}
        actions={
          <>
            <button type="button" className="btn-secondary text-sm" onClick={loadAll} disabled={loading}>
              {loading ? <Spinner size={15} className="mr-2" /> : <RefreshCw size={15} className="mr-2" />}
              Refresh
            </button>
            <button type="button" className="btn-primary text-sm" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download size={15} className="mr-2" />
              Export CSV
            </button>
          </>
        }
      />

      {error && <Alert type="error" onClose={() => setError("")}>{error}</Alert>}
      {loadError && (
        <Alert type="error">
          {loadError} Check that <code>supabase/008_stock_management.sql</code> has been run.
        </Alert>
      )}

      <section className="card">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              className="input-field pl-9"
              placeholder="Search medicine"
              value={medicineSearch}
              onChange={(e) => setMedicineSearch(e.target.value)}
            />
          </div>
          <div className="relative">
            <Filter size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              className="input-field pl-9"
              placeholder="Search batch number"
              value={batchSearch}
              onChange={(e) => setBatchSearch(e.target.value)}
            />
          </div>
          <select
            className="select-field"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            {MOVEMENT_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
          <select
            className="select-field"
            value={staffFilter}
            onChange={(e) => setStaffFilter(e.target.value)}
          >
            <option value="all">All staff</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name || s.id}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">From date</label>
            <input type="date" className="input-field" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">To date</label>
            <input type="date" className="input-field" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </div>
      </section>

      {loading ? (
        <div className="card"><LoadingBlock label="Loading movement history..." /></div>
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState icon={History} title="No movements found" description="Try changing the filters or record a stock transaction." />
        </div>
      ) : (
        <section className="card">
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Medicine</th>
                  <th>Batch</th>
                  <th>Movement type</th>
                  <th className="text-right">Qty</th>
                  <th>Reference</th>
                  <th>User</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => {
                  const batch = batchMap[m.batch_id];
                  const product = batch ? productMap[batch.product_id] : null;
                  const meta = movementTypeMeta(m.movement_type);
                  return (
                    <tr key={m.id}>
                      <td className="text-xs">{formatDateTime(m.created_at)}</td>
                      <td>{product ? productLabel(product) : "Unknown"}</td>
                      <td>{batch?.batch_number || "-"}</td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge className={meta.badge}>{meta.label}</Badge>
                          {m.voided_at && (
                            <Badge className="bg-red-50 text-red-700 border-red-200">Voided</Badge>
                          )}
                        </div>
                      </td>
                      <td className="text-right font-semibold">{m.quantity}</td>
                      <td className="text-xs">{m.reference_number || "-"}</td>
                      <td className="text-xs">{profileMap[m.created_by] || "-"}</td>
                      <td>
                        <button
                          type="button"
                          className="text-xs text-[#0d7c78] hover:underline"
                          onClick={() => setDetail(m)}
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-gray-400 mt-3">
            Showing {filtered.length} of {movements.length} records.
          </p>
        </section>
      )}

      {detail && (
        <Modal
          title="Transaction details"
          subtitle={formatDateTime(detail.created_at)}
          onClose={() => setDetail(null)}
          size="md"
        >
          {(() => {
            const batch = batchMap[detail.batch_id];
            const product = batch ? productMap[batch.product_id] : null;
            const meta = movementTypeMeta(detail.movement_type);
            return (
              <div className="space-y-3 text-sm">
                <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 space-y-1.5">
                  <p><span className="text-gray-500">Medicine:</span> <strong>{product ? productLabel(product) : "Unknown"}</strong></p>
                  <p><span className="text-gray-500">Batch:</span> <strong>{batch?.batch_number || "-"}</strong></p>
                  <p><span className="text-gray-500">Expiry:</span> <strong>{batch?.expiry_date || "-"}</strong></p>
                  <p><span className="text-gray-500">Movement type:</span> <strong>{meta.label}</strong></p>
                  <p><span className="text-gray-500">Quantity:</span> <strong>{detail.quantity}</strong></p>
                  <p><span className="text-gray-500">Reference:</span> <strong>{detail.reference_number || "-"}</strong></p>
                  <p><span className="text-gray-500">Reason:</span> <strong>{detail.reason || "-"}</strong></p>
                  <p><span className="text-gray-500">User:</span> <strong>{profileMap[detail.created_by] || detail.created_by || "-"}</strong></p>
                </div>
                {detail.notes && (
                  <div>
                    <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-1">Notes</p>
                    <p className="text-sm text-gray-700 whitespace-pre-wrap">{detail.notes}</p>
                  </div>
                )}
                {detail.voided_at && (
                  <div className="rounded-xl bg-red-50 border border-red-200 p-4 space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-red-700">Voided transaction</p>
                    <p><span className="text-gray-500">Voided by:</span> <strong>{profileMap[detail.voided_by] || "-"}</strong></p>
                    <p><span className="text-gray-500">Voided on:</span> <strong>{formatDateTime(detail.voided_at)}</strong></p>
                    <p><span className="text-gray-500">Reason:</span> <strong>{detail.void_reason || "-"}</strong></p>
                  </div>
                )}
              </div>
            );
          })()}
        </Modal>
      )}
    </div>
  );
}

export default MovementHistory;
