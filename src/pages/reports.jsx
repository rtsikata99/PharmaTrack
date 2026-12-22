import { useEffect, useState, useMemo } from "react";
import { supabase } from "../services/supabase";
import { TrendingUp, AlertTriangle, Package, CalendarClock, Download } from "lucide-react";

function Reports() {
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expiryFilter, setExpiryFilter] = useState("all");

  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  function startOfToday() {
    const today = new Date(); today.setHours(0, 0, 0, 0); return today;
  }
  function daysUntil(dateText) {
    if (!dateText) return null;
    return Math.ceil((new Date(dateText + "T00:00:00") - startOfToday()) / MS_PER_DAY);
  }
  function isExpired(dateText) {
    const d = daysUntil(dateText); return d !== null && d < 0;
  }
  function getStock(productId) {
    return batches
      .filter(b => b.product_id === productId && !isExpired(b.expiry_date))
      .reduce((t, b) => t + Number(b.quantity_on_hand || 0), 0);
  }
  function productName(id) {
    const p = products.find(x => x.id === id);
    return p ? `${p.generic_name} ${p.strength || ""}`.trim() : "Unknown";
  }

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const [pRes, bRes] = await Promise.all([
          supabase.from("products").select("*").order("generic_name"),
          supabase.from("product_batches").select("*")
        ]);
        if (pRes.error) throw pRes.error;
        if (bRes.error) throw bRes.error;
        setProducts(pRes.data || []);
        setBatches(bRes.data || []);
      } catch (err) {
        setError(err.message || "Could not load reports.");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      const d = daysUntil(b.expiry_date);
      if (expiryFilter === "expired") return d !== null && d < 0 && Number(b.quantity_on_hand) > 0;
      if (expiryFilter === "30") return d !== null && d >= 0 && d <= 30 && Number(b.quantity_on_hand) > 0;
      if (expiryFilter === "90") return d !== null && d >= 0 && d <= 90 && Number(b.quantity_on_hand) > 0;
      return true;
    });
  }, [batches, expiryFilter]);

  const totalValue = filteredBatches.reduce((sum, b) => sum + Number(b.unit_cost || 0) * Number(b.quantity_on_hand || 0), 0);
  const expiring30 = batches.filter(b => {
    const d = daysUntil(b.expiry_date);
    return d !== null && d >= 0 && d <= 30 && Number(b.quantity_on_hand) > 0;
  }).length;
  const expired = batches.filter(b => isExpired(b.expiry_date) && Number(b.quantity_on_hand) > 0).length;
  const lowStock = products.filter(p => {
    const s = getStock(p.id);
    return s > 0 && s <= Number(p.reorder_level || 0);
  }).length;

  function exportCsv() {
    const rows = [
      ["Medicine", "Batch", "Expiry", "Quantity", "Unit Cost", "Value"],
      ...filteredBatches.map((b) => [
        productName(b.product_id),
        b.batch_number || "",
        b.expiry_date || "",
        b.quantity_on_hand ?? 0,
        b.unit_cost ?? 0,
        (Number(b.unit_cost || 0) * Number(b.quantity_on_hand || 0)).toFixed(2),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pharmatrack-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto space-y-8">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reports &amp; Analytics</h1>
          <p className="text-gray-500 text-sm">Generate and view pharmacy inventory reports.</p>
        </div>
        <div className="flex items-center gap-3">
          <select className="input-field w-44" value={expiryFilter} onChange={(e) => setExpiryFilter(e.target.value)}>
            <option value="all">All batches</option>
            <option value="30">Expiring in 30 days</option>
            <option value="90">Expiring in 90 days</option>
            <option value="expired">Expired</option>
          </select>
          <button onClick={exportCsv} className="btn-primary text-sm flex items-center gap-2">
            <Download size={16} /> Export CSV
          </button>
        </div>
      </div>

      {error && <div className="alert-error text-sm">{error}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Expired Stock</h3>
              <p className="text-sm text-gray-500">Batches past expiry</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center text-red-600">
              <AlertTriangle size={20} />
            </div>
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mt-1">{expired}</h2>
        </div>
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Expiring Soon</h3>
              <p className="text-sm text-gray-500">Within 30 days</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
              <CalendarClock size={20} />
            </div>
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mt-1">{expiring30}</h2>
        </div>
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Low Stock</h3>
              <p className="text-sm text-gray-500">Below reorder level</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
              <Package size={20} />
            </div>
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mt-1">{lowStock}</h2>
        </div>
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Inventory Value</h3>
              <p className="text-sm text-gray-500">Filtered batches</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#0ea5a0]/10 flex items-center justify-center text-[#0d7c78]">
              <TrendingUp size={20} />
            </div>
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mt-1">{totalValue.toFixed(2)}</h2>
        </div>
      </div>

      <div className="card">
        <h3 className="text-lg font-bold text-gray-900 mb-4">Batch Details</h3>
        {loading ? (
          <div className="h-40 flex items-center justify-center text-gray-400 text-sm">Loading...</div>
        ) : filteredBatches.length === 0 ? (
          <div className="h-40 flex items-center justify-center text-gray-400 text-sm">No batches match this filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Batch</th>
                  <th>Expiry</th>
                  <th>Qty</th>
                  <th>Unit Cost</th>
                  <th>Value</th>
                </tr>
              </thead>
              <tbody>
                {filteredBatches.map((b) => (
                  <tr key={b.id}>
                    <td>{productName(b.product_id)}</td>
                    <td>{b.batch_number || "-"}</td>
                    <td>{b.expiry_date || "-"}</td>
                    <td>{b.quantity_on_hand ?? 0}</td>
                    <td>{Number(b.unit_cost || 0).toFixed(2)}</td>
                    <td>{(Number(b.unit_cost || 0) * Number(b.quantity_on_hand || 0)).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default Reports;
