import { useEffect, useState } from "react";
import { supabase } from "../../services/supabase";

function MyActivity({ profile }) {
  const [movements, setMovements] = useState([]);
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: mData, error: mErr } = await supabase
          .from("stock_movements")
          .select("*")
          .eq("created_by", profile?.id)
          .order("created_at", { ascending: false });
        if (mErr) throw mErr;
        const { data: pData } = await supabase.from("products").select("*");
        const { data: bData } = await supabase.from("product_batches").select("*");
        if (!active) return;
        setMovements(mData || []);
        setProducts(pData || []);
        setBatches(bData || []);
      } catch (err) {
        if (!active) return;
        setError(err.message || "Could not load activity.");
      } finally {
        if (active) setLoading(false);
      }
    }
    if (profile?.id) load();
    return () => {
      active = false;
    };
  }, [profile?.id]);

  function productName(batchId) {
    const b = batches.find((x) => x.id === batchId);
    const p = b ? products.find((x) => x.id === b.product_id) : null;
    return p ? `${p.generic_name} ${p.strength || ""}`.trim() : "Unknown";
  }

  const filtered = movements.filter((m) => {
    if (typeFilter !== "all" && m.movement_type !== typeFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const name = productName(m.batch_id).toLowerCase();
      if (!name.includes(q) && !(m.reference_number || "").toLowerCase().includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto">
      <h1 className="text-2xl font-bold text-gray-900 mb-2">My Activity</h1>
      <p className="text-gray-500 text-sm mb-6">Your recorded transactions.</p>
      {error && <div className="alert-error mb-4">{error}</div>}
      <div className="flex flex-wrap gap-3 mb-4">
        <input
          type="text"
          placeholder="Search medicine or reference..."
          className="input-field max-w-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="input-field w-40" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="all">All types</option>
          <option value="dispensed">Dispensed</option>
          <option value="received">Received</option>
          <option value="return">Return</option>
          <option value="damaged">Damaged</option>
          <option value="expired">Expired</option>
          <option value="transfer">Transfer</option>
        </select>
      </div>
      {loading ? (
        <div className="h-40 flex items-center justify-center text-gray-400 text-sm">Loading...</div>
      ) : filtered.length === 0 ? (
        <div className="h-40 flex items-center justify-center text-gray-400 text-sm">No activity found.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500 uppercase border-b">
                <th className="py-2 pr-4">Medicine</th>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2 pr-4">Qty</th>
                <th className="py-2 pr-4">Batch</th>
                <th className="py-2 pr-4">Reference</th>
                <th className="py-2">Date / Time</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => {
                const b = batches.find((x) => x.id === m.batch_id);
                return (
                  <tr key={m.id} className="border-b last:border-0">
                    <td className="py-2 pr-4 text-gray-900">{productName(m.batch_id)}</td>
                    <td className="py-2 pr-4 capitalize">{m.movement_type}</td>
                    <td className="py-2 pr-4">{m.quantity}</td>
                    <td className="py-2 pr-4">{b?.batch_number || "-"}</td>
                    <td className="py-2 pr-4">{m.reference_number || "-"}</td>
                    <td className="py-2 text-gray-500">{new Date(m.created_at).toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default MyActivity;
