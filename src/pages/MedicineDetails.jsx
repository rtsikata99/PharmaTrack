import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "../services/supabase";
import {
  ArrowLeft,
  Pill,
  Package,
  CalendarClock,
  Activity,
  AlertCircle,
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

function formatDate(dateText) {
  if (!dateText) return "-";
  const date = new Date(dateText);
  if (Number.isNaN(date.getTime())) return dateText;
  return date.toLocaleDateString();
}

function movementLabel(type) {
  switch (type) {
    case "received":
      return "Stock received";
    case "dispensed":
      return "Stock issued";
    case "adjustment_in":
    case "adjustment_out":
      return "Stock adjustment";
    case "customer_return":
    case "customer_return_release":
    case "supplier_return":
    case "return":
      return "Return";
    case "damaged":
      return "Damaged";
    case "expired":
      return "Expired";
    case "transfer":
      return "Transfer";
    case "quarantined":
      return "Quarantined";
    case "disposed":
      return "Disposed";
    default:
      return type || "Movement";
  }
}

export default function MedicineDetails() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [batches, setBatches] = useState([]);
  const [movements, setMovements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const { data: productData, error: productError } = await supabase
          .from("products")
          .select("*")
          .eq("id", id)
          .single();

        if (productError) throw productError;
        if (!productData) throw new Error("Medicine not found.");

        if (!active) return;
        setProduct(productData);

        const { data: batchData, error: batchError } = await supabase
          .from("product_batches")
          .select("*")
          .eq("product_id", id)
          .order("expiry_date", { ascending: true });

        if (batchError) throw batchError;

        const loadedBatches = batchData || [];
        if (!active) return;
        setBatches(loadedBatches);

        const batchIds = loadedBatches.map((batch) => batch.id);
        if (batchIds.length === 0) {
          if (active) setMovements([]);
          return;
        }

        const { data: movementData, error: movementError } = await supabase
          .from("stock_movements")
          .select("*")
          .in("batch_id", batchIds)
          .order("created_at", { ascending: false });

        if (movementError) throw movementError;
        if (!active) return;
        setMovements(movementData || []);
      } catch (err) {
        if (!active) return;
        const message = err?.message || "Could not load medicine details.";
        if (/no rows/i.test(message) || err?.code === "PGRST116") {
          setError("Medicine not found.");
        } else {
          setError(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [id]);

  function handleBack() {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/");
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#e2e8f0] border-t-[#0ea5a0]" />
          <p className="text-sm font-medium text-gray-500">
            Loading medicine details...
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="card max-w-md w-full text-center">
          <AlertCircle size={40} className="mx-auto mb-3 text-red-500" />
          <h2 className="text-lg font-bold text-gray-900 mb-2">
            {error === "Medicine not found."
              ? "Medicine not found"
              : "Could not load medicine"}
          </h2>
          <p className="text-sm text-gray-500 mb-4">{error}</p>
          <button type="button" className="btn-primary" onClick={handleBack}>
            <ArrowLeft size={16} className="mr-2" />
            Back
          </button>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="card max-w-md w-full text-center">
          <AlertCircle size={40} className="mx-auto mb-3 text-gray-400" />
          <h2 className="text-lg font-bold text-gray-900 mb-2">
            Medicine not found
          </h2>
          <p className="text-sm text-gray-500 mb-4">
            The requested medicine record does not exist.
          </p>
          <button type="button" className="btn-primary" onClick={handleBack}>
            <ArrowLeft size={16} className="mr-2" />
            Back
          </button>
        </div>
      </div>
    );
  }

  const totalStock = batches
    .filter((batch) => !isExpired(batch.expiry_date))
    .reduce(
      (total, batch) => total + Number(batch.quantity_on_hand || 0),
      0
    );

  let stockStatus = "In Stock";
  let stockStatusClass = "badge-success";
  if (totalStock === 0) {
    stockStatus = "Out of Stock";
    stockStatusClass = "badge-error";
  } else if (totalStock <= Number(product.reorder_level || 0)) {
    stockStatus = "Low Stock";
    stockStatusClass = "badge-warning";
  }

  const earliestExpiry = batches
    .map((batch) => batch.expiry_date)
    .filter(Boolean)
    .sort()[0] || null;

  const batchById = new Map(batches.map((batch) => [batch.id, batch]));

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="px-8 py-8 max-w-7xl mx-auto space-y-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="btn-ghost flex items-center gap-2"
            >
              <ArrowLeft size={16} />
              Back
            </button>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#0d7c78] mb-1">
                Medicine Details
              </p>
              <h1 className="text-2xl font-bold text-gray-900">
                {product.generic_name} {product.strength || ""}
              </h1>
              <p className="text-sm text-gray-500">
                {product.brand_name ? `${product.brand_name} · ` : ""}
                {product.sku || "No SKU"}
              </p>
            </div>
          </div>
          <div className="w-12 h-12 bg-[#0ea5a0]/10 rounded-2xl flex items-center justify-center text-[#0d7c78]">
            <Pill size={24} />
          </div>
        </div>

        {/* Medicine Information */}
        <section className="card">
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            Medicine Information
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Generic Name
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.generic_name || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Brand Name
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.brand_name || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Strength
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.strength || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Dosage Form
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.dosage_form || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Manufacturer
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.manufacturer || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                SKU
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.sku || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Category
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.category || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Unit of Measure
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.unit_of_measure || "-"}
              </p>
            </div>
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4">
              <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">
                Reorder Level
              </p>
              <p className="text-sm font-medium text-gray-900">
                {product.reorder_level ?? "-"}
              </p>
            </div>
          </div>
        </section>

        {/* Stock Overview */}
        <section>
          <h2 className="text-lg font-bold text-gray-900 mb-4">Stock Overview</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="stat-card">
              <div className="flex items-center justify-between mb-6">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  Total Available Stock
                </span>
                <div className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-md text-[#0ea5a0] bg-[#0ea5a0]/10">
                  <Package size={22} />
                </div>
              </div>
              <h2 className="text-3xl font-bold text-gray-900 mb-1">
                {totalStock.toLocaleString()}
              </h2>
              <p className="text-xs text-gray-500">Units available</p>
            </div>
            <div className="stat-card">
              <div className="flex items-center justify-between mb-6">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  Number of Batches
                </span>
                <div className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-md text-blue-600 bg-blue-50">
                  <Pill size={22} />
                </div>
              </div>
              <h2 className="text-3xl font-bold text-gray-900 mb-1">
                {batches.length.toLocaleString()}
              </h2>
              <p className="text-xs text-gray-500">Recorded batches</p>
            </div>
            <div className="stat-card">
              <div className="flex items-center justify-between mb-6">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  Stock Status
                </span>
                <div className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-md text-amber-600 bg-amber-50">
                  <AlertCircle size={22} />
                </div>
              </div>
              <h2 className="text-3xl font-bold text-gray-900 mb-1">
                <span className={`badge ${stockStatusClass}`}>{stockStatus}</span>
              </h2>
              <p className="text-xs text-gray-500">Current status</p>
            </div>
            <div className="stat-card">
              <div className="flex items-center justify-between mb-6">
                <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
                  Earliest Batch Expiry
                </span>
                <div className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-md text-amber-600 bg-amber-50">
                  <CalendarClock size={22} />
                </div>
              </div>
              <h2 className="text-3xl font-bold text-gray-900 mb-1">
                {earliestExpiry ? formatDate(earliestExpiry) : "-"}
              </h2>
              <p className="text-xs text-gray-500">Earliest expiry date</p>
            </div>
          </div>
        </section>

        {/* Batch Information */}
        <section className="card">
          <h2 className="text-lg font-bold text-gray-900 mb-4">
            Batch Information
          </h2>
          {batches.length === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center text-gray-400 text-sm">
              <Package size={40} className="mb-2 text-gray-300" />
              No batches recorded for this medicine.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Batch Number</th>
                    <th>Quantity Remaining</th>
                    <th>Expiry Date</th>
                    <th>Unit Cost</th>
                    <th>Stock Status</th>
                    <th>Supplier</th>
                  </tr>
                </thead>
                <tbody>
                  {batches.map((batch) => (
                    <tr key={batch.id}>
                      <td>{batch.batch_number || "-"}</td>
                      <td>{Number(batch.quantity_on_hand || 0)}</td>
                      <td>{batch.expiry_date || "-"}</td>
                      <td>{Number(batch.unit_cost || 0).toFixed(2)}</td>
                      <td>{batch.stock_status || "available"}</td>
                      <td>{batch.supplier || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Stock Movement History */}
        <section className="card">
          <div className="flex items-center gap-2 mb-4">
            <Activity size={20} className="text-[#0d7c78]" />
            <h2 className="text-lg font-bold text-gray-900">
              Stock Movement History
            </h2>
          </div>
          {movements.length === 0 ? (
            <div className="h-40 flex flex-col items-center justify-center text-gray-400 text-sm">
              <Activity size={40} className="mb-2 text-gray-300" />
              No stock movements recorded for this medicine.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Movement</th>
                    <th>Batch</th>
                    <th>Quantity</th>
                    <th>Reference / Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((movement) => {
                    const batch = batchById.get(movement.batch_id);
                    return (
                      <tr key={movement.id}>
                        <td>{formatDate(movement.created_at)}</td>
                        <td>{movementLabel(movement.movement_type)}</td>
                        <td>{batch?.batch_number || "-"}</td>
                        <td>{Number(movement.quantity || 0)}</td>
                        <td>
                          {movement.reference_number
                            ? movement.reference_number
                            : movement.notes || "-"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
