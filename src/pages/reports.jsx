import { useEffect, useState } from "react";
import { supabase } from "../services/supabase";
import { TrendingUp, AlertTriangle, Package, CalendarClock } from "lucide-react";

function Reports() {
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  const totalValue = batches.reduce((sum, b) => sum + Number(b.unit_cost || 0) * Number(b.quantity_on_hand || 0), 0);
  const expiring30 = batches.filter(b => {
    const d = daysUntil(b.expiry_date);
    return d !== null && d >= 0 && d <= 30 && Number(b.quantity_on_hand) > 0;
  }).length;
  const expired = batches.filter(b => isExpired(b.expiry_date) && Number(b.quantity_on_hand) > 0).length;
  const lowStock = products.filter(p => {
    const s = getStock(p.id);
    return s > 0 && s <= Number(p.reorder_level || 0);
  }).length;

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Reports &amp; Analytics</h1>
        <p className="text-gray-500 text-sm">Generate and view pharmacy inventory reports.</p>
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
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Expiring (30 days)</h3>
              <p className="text-sm text-gray-500">Urgent attention needed</p>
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
            <div className="w-10 h-10 rounded-xl bg-orange-50 flex items-center justify-center text-orange-600">
              <Package size={20} />
            </div>
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mt-1">{lowStock}</h2>
        </div>
        <div className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Stock Value</h3>
              <p className="text-sm text-gray-500">Total purchase value</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
              <TrendingUp size={20} />
            </div>
          </div>
          <h2 className="text-3xl font-bold text-gray-900 mt-1">${totalValue.toLocaleString()}</h2>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="card">
          <h2 className="text-lg font-bold text-gray-900 mb-6">Expired Drugs Report</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Batch</th>
                  <th>Quantity</th>
                  <th>Expiry Date</th>
                  <th>Days Overdue</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="5" className="text-center py-8">Loading...</td></tr>
                ) : (
                  batches
                    .filter(b => isExpired(b.expiry_date) && Number(b.quantity_on_hand) > 0)
                    .sort((a, b) => (a.expiry_date || "").localeCompare(b.expiry_date || ""))
                    .map(batch => {
                      const days = daysUntil(batch.expiry_date);
                      return (
                        <tr key={batch.id}>
                          <td>{batch.product_id}</td>
                          <td>{batch.batch_number || "-"}</td>
                          <td>{batch.quantity_on_hand}</td>
                          <td>{batch.expiry_date || "-"}</td>
                          <td className="text-red-600 font-semibold">{Math.abs(days || 0)} days</td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h2 className="text-lg font-bold text-gray-900 mb-6">Low Stock Report</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Available</th>
                  <th>Reorder Level</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="3" className="text-center py-8">Loading...</td></tr>
                ) : (
                  products
                    .filter(p => {
                      const s = getStock(p.id);
                      return s > 0 && s <= Number(p.reorder_level || 0);
                    })
                    .map(product => (
                      <tr key={product.id}>
                        <td>{product.generic_name} {product.strength || ""}</td>
                        <td>{getStock(product.id)}</td>
                        <td>{product.reorder_level}</td>
                      </tr>
                    ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <h2 className="text-lg font-bold text-gray-900 mb-6">Stock Valuation</h2>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Batch</th>
                  <th>Qty</th>
                  <th>Unit Cost</th>
                  <th>Total Value</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="5" className="text-center py-8">Loading...</td></tr>
                ) : (
                  batches
                    .sort((a, b) => (a.expiry_date || "").localeCompare(b.expiry_date || ""))
                    .map(batch => {
                      const unitCost = Number(batch.unit_cost || 0);
                      const qty = Number(batch.quantity_on_hand || 0);
                      return (
                        <tr key={batch.id}>
                          <td>{batch.product_id}</td>
                          <td>{batch.batch_number || "-"}</td>
                          <td>{qty}</td>
                          <td>${unitCost.toFixed(2)}</td>
                          <td>${(unitCost * qty).toFixed(2)}</td>
                        </tr>
                      );
                    })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Reports;
