import { useEffect, useState } from "react";
import { supabase } from "../services/supabase";
import { deleteDrug, receiveStock, restoreDrug } from "../services/stockManagement";
import { ConfirmModal } from "../components/ConfirmModal";
import { useToast } from "../components/Toast";
import { Pill, Package, Search, Trash2, Edit3, PlusCircle, ArchiveRestore } from "lucide-react";

const MS_PER_DAY = 1000 * 60 * 60 * 24;

// Older records can hold JSON text or objects instead of plain text.
// This turns any stored value into readable text for display and search.
function flattenDrugValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => flattenDrugValue(item)).filter(Boolean).join(", ");
  }
  if (typeof value === "object") {
    for (const key of [
      "generic_name", "name", "drug_name", "label", "brand_name",
      "strength", "text", "value", "title"
    ]) {
      const flat = flattenDrugValue(value[key]);
      if (flat) return flat;
    }
    return Object.entries(value)
      .map(([key, item]) => {
        const flat = flattenDrugValue(item);
        return flat ? `${key}: ${flat}` : "";
      })
      .filter(Boolean)
      .join(" · ");
  }
  return "";
}

function safeText(value, fallback = "") {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return fallback;
    const looksLikeJson =
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"));
    if (looksLikeJson) {
      try {
        const flat = flattenDrugValue(JSON.parse(trimmed));
        if (flat) return flat;
      } catch {
        // Not valid JSON. Show the original text.
      }
    }
    return trimmed;
  }
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "object") {
    const flat = flattenDrugValue(value);
    if (flat) return flat;
    try {
      return JSON.stringify(value);
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function drugLabel(product) {
  if (!product) return "Unknown drug";
  return `${safeText(product.generic_name, "Unknown drug")} ${safeText(product.strength)}`.trim();
}

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function daysUntil(dateText) {
  if (!dateText) return null;
  return Math.ceil((new Date(dateText + "T00:00:00") - startOfToday()) / MS_PER_DAY);
}

function getExpiryInfo(dateText) {
  const days = daysUntil(dateText);
  if (days === null) return { label: "Unknown", level: "info", days };
  if (days < 0) return { label: "Expired", level: "error", days };
  if (days <= 7) return { label: `Critical (${days}d)`, level: "error", days };
  if (days <= 30) return { label: `Urgent (${days}d)`, level: "error", days };
  if (days <= 90) return { label: `Warning (${days}d)`, level: "warning", days };
  if (days <= 180) return { label: `Early (${days}d)`, level: "info", days };
  return { label: `${days} days`, level: "success", days };
}

function isExpired(dateText) {
  const days = daysUntil(dateText);
  return days !== null && days < 0;
}

function Inventory({ role }) {
  const isManager = role === "manager";
  const toast = useToast();

  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [showProductForm, setShowProductForm] = useState(false);
  const [showBatchForm, setShowBatchForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [deletingProduct, setDeletingProduct] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [restoringProduct, setRestoringProduct] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [createdProduct, setCreatedProduct] = useState(null);
  const [showArchived, setShowArchived] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");

  const [formData, setFormData] = useState({
    sku: "",
    generic_name: "",
    brand_name: "",
    strength: "",
    dosage_form: "",
    category: "",
    manufacturer: "",
    unit_of_measure: "unit",
    reorder_level: 10
  });

  const [batchData, setBatchData] = useState({
    product_id: "",
    batch_number: "",
    manufacturing_date: "",
    expiry_date: "",
    supplier: "",
    quantity_on_hand: "",
    unit_cost: "",
    selling_price: ""
  });

  async function fetchInventory() {
    try {
      setLoading(true);
      const { data: productData, error: productError } = await supabase
        .from("products")
        .select("*")
        .order("generic_name");

      if (productError) throw productError;

      const { data: batchData, error: batchError } = await supabase
        .from("product_batches")
        .select("*");

      if (batchError) throw batchError;

      setProducts(productData || []);
      setBatches(batchData || []);
    } catch (err) {
      console.error("Inventory loading error:", err);
      setError(err.message || "Could not load inventory.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        await fetchInventory();
      } catch (err) {
        console.error("Inventory loading error:", err);
        setError(err.message || "Could not load inventory.");
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    return () => {
      active = false;
    };
  }, []);

  async function handleAddProduct(e) {
    e.preventDefault();
    if (!isManager) return;
    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const { data, error } = await supabase
        .from("products")
        .insert([{
          ...formData,
          sku: formData.sku.trim(),
          generic_name: formData.generic_name.trim(),
          reorder_level: Number(formData.reorder_level)
        }])
        .select()
        .single();

      if (error) throw error;

      setCreatedProduct(data);
      setFormData({
        sku: "", generic_name: "", brand_name: "", strength: "",
        dosage_form: "", category: "", manufacturer: "",
        unit_of_measure: "unit", reorder_level: 10
      });
      setShowProductForm(false);
      setSuccess("Product registered successfully.");
      await fetchInventory();
    } catch (err) {
      console.error("Product registration error:", err);
      setError(err.message || "Could not register product.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateProduct(e) {
    e.preventDefault();
    if (!isManager || !editingProduct) return;
    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const { error } = await supabase
        .from("products")
        .update({
          sku: formData.sku.trim(),
          generic_name: formData.generic_name.trim(),
          brand_name: formData.brand_name.trim(),
          strength: formData.strength.trim(),
          dosage_form: formData.dosage_form.trim(),
          category: formData.category.trim(),
          manufacturer: formData.manufacturer.trim(),
          unit_of_measure: formData.unit_of_measure,
          reorder_level: Number(formData.reorder_level)
        })
        .eq("id", editingProduct.id);

      if (error) throw error;

      setEditingProduct(null);
      setFormData({
        sku: "", generic_name: "", brand_name: "", strength: "",
        dosage_form: "", category: "", manufacturer: "",
        unit_of_measure: "unit", reorder_level: 10
      });
      setSuccess("Product updated successfully.");
      await fetchInventory();
    } catch (err) {
      console.error("Product update error:", err);
      setError(err.message || "Could not update product.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct(productId) {
    if (!isManager) return;

    setDeletingProduct(productId);
    setDeleteError("");
    setError("");
    setSuccess("");

    try {
      const result = await deleteDrug(productId);

      // Do not trust the reply alone. Read the drug back and confirm what
      // really happened in the database before any success message.
      const { data: check, error: checkError } = await supabase
        .from("products")
        .select("id, archived_at, archive_reason, generic_name")
        .eq("id", productId)
        .maybeSingle();

      if (checkError) throw checkError;

      const stillListed = Boolean(check && !check.archived_at);
      if (stillListed) {
        throw new Error(
          "The database reported no change, so this drug is still in inventory. Nothing was deleted."
        );
      }

      if (check?.archived_at || result?.status === "archived") {
        const reason = result?.reason || check?.archive_reason ||
          "This drug has stock history, so it was archived instead of deleted. Its history is kept.";
        setSuccess(`${safeText(result?.generic_name || check?.generic_name, "The drug")} was archived. ${reason}`);
        toast.success(reason, "Drug archived, not deleted");
      } else {
        setSuccess("Drug deleted from inventory.");
        toast.success("The drug was deleted from inventory.", "Drug deleted");
      }

      setPendingDelete(null);
      await fetchInventory();
    } catch (err) {
      console.error("Product delete error:", err);
      const message = err.message || "The drug could not be deleted. Please try again.";
      setDeleteError(message);
      toast.error(message, "Deletion failed");
    } finally {
      setDeletingProduct(null);
    }
  }

  async function handleRestoreProduct(product) {
    if (!isManager || !product) return;
    setRestoringProduct(product.id);
    setError("");
    setSuccess("");
    try {
      await restoreDrug(product.id);
      setSuccess(`${drugLabel(product)} was restored to the active inventory list.`);
      toast.success("The drug is active again.", "Drug restored");
      await fetchInventory();
    } catch (err) {
      console.error("Product restore error:", err);
      const message = err.message || "The drug could not be restored.";
      setError(message);
      toast.error(message, "Restore failed");
    } finally {
      setRestoringProduct(null);
    }
  }

  async function handleAddBatch(e) {
    e.preventDefault();
    if (!isManager) return;

    setError("");
    setSuccess("");
    setSaving(true);

    try {
      const quantity = Number(batchData.quantity_on_hand);
      const unitCost = Number(batchData.unit_cost);
      const sellingPrice = Number(batchData.selling_price);

      if (!Number.isInteger(quantity) || quantity <= 0) {
        throw new Error("Quantity must be a positive whole number.");
      }

      if (!batchData.expiry_date) {
        throw new Error("Please enter an expiry date.");
      }

      const expiry = new Date(batchData.expiry_date + "T00:00:00");
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (expiry <= today) {
        throw new Error("Expiry date must be in the future.");
      }

      if (unitCost < 0 || sellingPrice < 0) {
        throw new Error("Prices cannot be negative.");
      }

      await receiveStock({
        productId: batchData.product_id,
        batchNumber: batchData.batch_number.trim(),
        manufacturingDate: batchData.manufacturing_date || null,
        expiryDate: batchData.expiry_date,
        supplier: batchData.supplier.trim() || null,
        quantity,
        unitCost,
        sellingPrice,
      });

      setBatchData({
        product_id: "", batch_number: "", manufacturing_date: "",
        expiry_date: "", supplier: "", quantity_on_hand: "",
        unit_cost: "", selling_price: ""
      });
      setShowBatchForm(false);
      setSuccess("Stock received successfully.");
      await fetchInventory();
    } catch (err) {
      console.error("Stock receiving error:", err);
      setError(err.message || "Could not receive stock.");
      await fetchInventory();
    } finally {
      setSaving(false);
    }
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

  const activeProducts = products.filter(product => !product.archived_at);
  const archivedProducts = products.filter(product => !!product.archived_at);

  const lowStock = activeProducts.filter(product => {
    const stock = getStock(product.id);
    return stock > 0 && stock <= Number(product.reorder_level || 0);
  }).length;

  const outOfStock = activeProducts.filter(product => getStock(product.id) === 0).length;

  const expiringSoon = batches.filter(batch => {
    const days = daysUntil(batch.expiry_date);
    return days !== null && days >= 0 && days <= 90 && Number(batch.quantity_on_hand) > 0;
  }).length;

  const expiredBatches = batches.filter(
    batch => isExpired(batch.expiry_date) && Number(batch.quantity_on_hand) > 0
  ).length;

  const sortedBatches = [...batches].sort((a, b) => {
    const dateA = a.expiry_date || "9999-12-31";
    const dateB = b.expiry_date || "9999-12-31";
    return dateA.localeCompare(dateB);
  });

  function getProductName(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return "Unknown product";
    return drugLabel(product);
  }

  const lowStockProducts = activeProducts.filter(product => {
    const stock = getStock(product.id);
    return stock <= Number(product.reorder_level || 0);
  });

  const listedProducts = showArchived
    ? [...activeProducts, ...archivedProducts]
    : activeProducts;

  const filteredProducts = listedProducts.filter(product => {
    const search = searchTerm.toLowerCase();
    return [
      product.generic_name,
      product.brand_name,
      product.sku,
      product.strength,
      product.category,
      product.manufacturer
    ]
      .map(value => safeText(value))
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(search);
  });

  return (
    <div className="px-8 py-8 max-w-7xl mx-auto space-y-8">

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Drug Inventory</h1>
          <p className="text-gray-500 text-sm">Manage medicines, stock levels and expiry dates.</p>
        </div>
        <div className="flex gap-2">
          {isManager ? (
            <>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setShowProductForm(!showProductForm);
                  setShowBatchForm(false);
                  setEditingProduct(null);
                  setError("");
                  setSuccess("");
                }}
              >
                <Pill size={16} className="mr-2" />
                Add Product
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setShowBatchForm(!showBatchForm);
                  setShowProductForm(false);
                  setEditingProduct(null);
                  setError("");
                  setSuccess("");
                }}
              >
                <Package size={16} className="mr-2" />
                Receive Stock
              </button>
            </>
          ) : (
            <span className="text-sm font-semibold text-gray-600 bg-gray-100 px-3 py-1.5 rounded-lg">
              View only – manager required to change stock
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="alert-error text-sm">{error}</div>
      )}
      {success && (
        <div className="alert-success text-sm">{success}</div>
      )}

      {/* Add Product Form */}
      {isManager && showProductForm && !editingProduct && (
        <div className="card">
          <form onSubmit={handleAddProduct} className="space-y-4">
            <h2 className="text-lg font-bold text-gray-900 mb-2">Register New Product</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="col-span-full md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Generic Name
                </label>
                <input
                  placeholder="Generic Name"
                  required
                  className="input-field"
                  value={formData.generic_name}
                  onChange={e => setFormData({ ...formData, generic_name: e.target.value })}
                />
              </div>
              <div className="col-span-full md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Brand Name
                </label>
                <input
                  placeholder="Brand Name"
                  className="input-field"
                  value={formData.brand_name}
                  onChange={e => setFormData({ ...formData, brand_name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  SKU
                </label>
                <input
                  placeholder="SKU / Product Code"
                  required
                  className="input-field"
                  value={formData.sku}
                  onChange={e => setFormData({ ...formData, sku: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Strength
                </label>
                <input
                  placeholder="e.g. 500mg"
                  className="input-field"
                  value={formData.strength}
                  onChange={e => setFormData({ ...formData, strength: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Dosage Form
                </label>
                <input
                  placeholder="e.g. Tablet"
                  className="input-field"
                  value={formData.dosage_form}
                  onChange={e => setFormData({ ...formData, dosage_form: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Category
                </label>
                <input
                  placeholder="e.g. Antibiotic"
                  className="input-field"
                  value={formData.category}
                  onChange={e => setFormData({ ...formData, category: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Manufacturer
                </label>
                <input
                  placeholder="Manufacturer"
                  className="input-field"
                  value={formData.manufacturer}
                  onChange={e => setFormData({ ...formData, manufacturer: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Unit of Measure
                </label>
                <select
                  className="select-field"
                  value={formData.unit_of_measure}
                  onChange={e => setFormData({ ...formData, unit_of_measure: e.target.value })}
                >
                  <option value="unit">Unit</option>
                  <option value="tablet">Tablet</option>
                  <option value="capsule">Capsule</option>
                  <option value="bottle">Bottle</option>
                  <option value="pack">Pack</option>
                  <option value="vial">Vial</option>
                  <option value="ampoule">Ampoule</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Reorder Level
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  className="input-field"
                  value={formData.reorder_level}
                  onChange={e => setFormData({ ...formData, reorder_level: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowProductForm(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Product"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Product Form */}
      {isManager && showProductForm && editingProduct && (
        <div className="card border-blue-200">
          <form onSubmit={handleUpdateProduct} className="space-y-4">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-bold text-blue-900">Edit Product</h2>
              <button
                type="button"
                className="text-xs text-blue-600 hover:text-blue-700 underline"
                onClick={() => {
                  setEditingProduct(null);
                  setFormData({
                    sku: "", generic_name: "", brand_name: "", strength: "",
                    dosage_form: "", category: "", manufacturer: "",
                    unit_of_measure: "unit", reorder_level: 10
                  });
                }}
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="col-span-full md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Generic Name
                </label>
                <input
                  required
                  className="input-field"
                  value={formData.generic_name}
                  onChange={e => setFormData({ ...formData, generic_name: e.target.value })}
                />
              </div>
              <div className="col-span-full md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Brand Name
                </label>
                <input
                  className="input-field"
                  value={formData.brand_name}
                  onChange={e => setFormData({ ...formData, brand_name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  SKU
                </label>
                <input
                  required
                  className="input-field"
                  value={formData.sku}
                  onChange={e => setFormData({ ...formData, sku: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Strength
                </label>
                <input
                  className="input-field"
                  value={formData.strength}
                  onChange={e => setFormData({ ...formData, strength: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Dosage Form
                </label>
                <input
                  className="input-field"
                  value={formData.dosage_form}
                  onChange={e => setFormData({ ...formData, dosage_form: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Category
                </label>
                <input
                  className="input-field"
                  value={formData.category}
                  onChange={e => setFormData({ ...formData, category: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Manufacturer
                </label>
                <input
                  className="input-field"
                  value={formData.manufacturer}
                  onChange={e => setFormData({ ...formData, manufacturer: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Unit of Measure
                </label>
                <select
                  className="select-field"
                  value={formData.unit_of_measure}
                  onChange={e => setFormData({ ...formData, unit_of_measure: e.target.value })}
                >
                  <option value="unit">Unit</option>
                  <option value="tablet">Tablet</option>
                  <option value="capsule">Capsule</option>
                  <option value="bottle">Bottle</option>
                  <option value="pack">Pack</option>
                  <option value="vial">Vial</option>
                  <option value="ampoule">Ampoule</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Reorder Level
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  className="input-field"
                  value={formData.reorder_level}
                  onChange={e => setFormData({ ...formData, reorder_level: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setEditingProduct(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Update Product"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receive Stock Form */}
      {isManager && showBatchForm && (
        <div className="card">
          <form onSubmit={handleAddBatch} className="space-y-4">
            <h2 className="text-lg font-bold text-gray-900 mb-2">Receive New Stock</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="col-span-full md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Medicine
                </label>
                <select
                  required
                  className="select-field"
                  value={batchData.product_id}
                  onChange={e => setBatchData({ ...batchData, product_id: e.target.value })}
                >
                  <option value="">Select Medicine</option>
                  {activeProducts.map(product => (
                    <option key={product.id} value={product.id}>
                      {drugLabel(product)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Batch Number
                </label>
                <input
                  required
                  placeholder="Enter batch number"
                  className="input-field"
                  value={batchData.batch_number}
                  onChange={e => setBatchData({ ...batchData, batch_number: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Expiry Date
                </label>
                <input
                  type="date"
                  required
                  className="input-field"
                  value={batchData.expiry_date}
                  onChange={e => setBatchData({ ...batchData, expiry_date: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Manufacturing Date
                </label>
                <input
                  type="date"
                  className="input-field"
                  value={batchData.manufacturing_date}
                  onChange={e => setBatchData({ ...batchData, manufacturing_date: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Supplier
                </label>
                <input
                  placeholder="Supplier name"
                  className="input-field"
                  value={batchData.supplier}
                  onChange={e => setBatchData({ ...batchData, supplier: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Quantity Received
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  required
                  className="input-field"
                  value={batchData.quantity_on_hand}
                  onChange={e => setBatchData({ ...batchData, quantity_on_hand: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Unit Cost
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  className="input-field"
                  value={batchData.unit_cost}
                  onChange={e => setBatchData({ ...batchData, unit_cost: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Selling Price
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  className="input-field"
                  value={batchData.selling_price}
                  onChange={e => setBatchData({ ...batchData, selling_price: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setShowBatchForm(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Received Stock"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="stat-card">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Total Products</h3>
          <h2 className="text-2xl font-bold text-gray-900 mt-1">{activeProducts.length}</h2>
        </div>
        <div className="stat-card">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Low Stock</h3>
          <h2 className="text-2xl font-bold text-red-600 mt-1">{lowStock}</h2>
        </div>
        <div className="stat-card">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Out of Stock</h3>
          <h2 className="text-2xl font-bold text-red-600 mt-1">{outOfStock}</h2>
        </div>
        <div className="stat-card">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Expiring Soon</h3>
          <h2 className="text-2xl font-bold text-amber-600 mt-1">{expiringSoon}</h2>
        </div>
        <div className="stat-card">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Expired Batches</h3>
          <h2 className="text-2xl font-bold text-red-600 mt-1">{expiredBatches}</h2>
        </div>
      </div>

      {/* Low Stock Alerts */}
      {lowStockProducts.length > 0 && (
        <div className="card">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-gray-900">Low Stock Alerts</h2>
            <p className="text-sm text-gray-500">Products at or below their reorder level.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Available Stock</th>
                  <th>Reorder Level</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {lowStockProducts.map(product => {
                  const stock = getStock(product.id);
                  return (
                    <tr key={product.id}>
                      <td>{drugLabel(product)}</td>
                      <td>{stock}</td>
                      <td>{product.reorder_level}</td>
                      <td>
                        <span className={`badge ${stock === 0 ? "badge-error" : "badge-warning"}`}>
                          {stock === 0 ? "Out of Stock" : "Low Stock – Reorder"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Product Inventory */}
      <div className="card">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-6">
          <h2 className="text-lg font-bold text-gray-900">Product Inventory</h2>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 w-full md:w-auto">
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-600 whitespace-nowrap">
              <input
                type="checkbox"
                className="rounded border-gray-300"
                checked={showArchived}
                onChange={e => setShowArchived(e.target.checked)}
              />
              Show archived ({archivedProducts.length})
            </label>
            <div className="relative w-full md:w-72">
              <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Search medicines..."
                className="input-field pl-10"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="h-64 flex items-center justify-center">
            <p className="text-gray-400 text-sm font-medium">Loading inventory...</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Brand</th>
                  <th>Strength</th>
                  <th>Dosage Form</th>
                  <th>Category</th>
                  <th>Manufacturer</th>
                  <th>Available Stock</th>
                  <th>Reorder Level</th>
                  <th>Status</th>
                  {isManager && <th className="text-center">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={isManager ? 10 : 9} className="text-center py-8 text-gray-400">
                      No matching products found.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map(product => {
                    const stock = getStock(product.id);
                    const isArchived = !!product.archived_at;
                    let status = "In Stock";
                    let statusClass = "badge-success";
                    if (isArchived) {
                      status = "Archived";
                      statusClass = "badge-info";
                    } else if (stock === 0) {
                      status = "Out of Stock";
                      statusClass = "badge-error";
                    } else if (stock <= Number(product.reorder_level)) {
                      status = "Low Stock";
                      statusClass = "badge-warning";
                    }
                    return (
                      <tr key={product.id}>
                        <td>{safeText(product.generic_name, "Unknown drug")}</td>
                        <td>{safeText(product.brand_name) || "-"}</td>
                        <td>{safeText(product.strength) || "-"}</td>
                        <td>{safeText(product.dosage_form) || "-"}</td>
                        <td>{safeText(product.category) || "-"}</td>
                        <td>{safeText(product.manufacturer) || "-"}</td>
                        <td>{stock}</td>
                        <td>{product.reorder_level}</td>
                        <td>
                          <span
                            className={`badge ${statusClass}`}
                            title={isArchived ? (safeText(product.archive_reason) || "This drug has stock history") : undefined}
                          >
                            {status}
                          </span>
                        </td>
                        {isManager && (
                          <td className="text-center">
                            {isArchived ? (
                              <button
                                type="button"
                                onClick={() => handleRestoreProduct(product)}
                                className="text-xs text-[#0d7c78] hover:underline"
                                disabled={restoringProduct === product.id}
                              >
                                <ArchiveRestore size={14} className="mr-1" />
                                {restoringProduct === product.id ? "Restoring..." : "Restore"}
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFormData({
                                      sku: safeText(product.sku),
                                      generic_name: safeText(product.generic_name),
                                      brand_name: safeText(product.brand_name),
                                      strength: safeText(product.strength),
                                      dosage_form: safeText(product.dosage_form),
                                      category: safeText(product.category),
                                      manufacturer: safeText(product.manufacturer),
                                      unit_of_measure: product.unit_of_measure || "unit",
                                      reorder_level: product.reorder_level || 10
                                    });
                                    setEditingProduct(product);
                                    setShowProductForm(true);
                                    setShowBatchForm(false);
                                    setError("");
                                    setSuccess("");
                                  }}
                                  className="text-xs text-blue-600 hover:text-blue-700 underline mr-3"
                                >
                                  <Edit3 size={14} className="mr-1" /> Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeleteError("");
                                    setPendingDelete(product);
                                  }}
                                  className="text-xs text-red-600 hover:text-red-700 underline"
                                  disabled={deletingProduct === product.id}
                                >
                                  <Trash2 size={14} className="mr-1" /> Delete
                                </button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Batch & Expiry Tracking */}
      <div className="card">
        <div className="mb-6">
          <h2 className="text-lg font-bold text-gray-900">Batch &amp; Expiry Tracking</h2>
        </div>

        {loading ? (
          <div className="h-64 flex items-center justify-center">
            <p className="text-gray-400 text-sm font-medium">Loading batches...</p>
          </div>
        ) : sortedBatches.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center">
            <Package size={48} className="mx-auto mb-3 text-gray-300" />
            <p className="text-gray-400 text-sm font-medium">No batches received yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th>Batch Number</th>
                  <th>Quantity</th>
                  <th>Expiry Date</th>
                  <th>Expiry Status</th>
                  <th>Supplier</th>
                  <th>Unit Cost</th>
                  <th>Selling Price</th>
                </tr>
              </thead>
              <tbody>
                {sortedBatches.map(batch => {
                  const info = getExpiryInfo(batch.expiry_date);
                  const badgeLevel = info.level === "info" ? "badge-info" : `badge-${info.level}`;
                  return (
                    <tr key={batch.id}>
                      <td>{getProductName(batch.product_id)}</td>
                      <td>{safeText(batch.batch_number) || "-"}</td>
                      <td>{Number(batch.quantity_on_hand || 0)}</td>
                      <td>{batch.expiry_date || "-"}</td>
                      <td>
                        <span className={`badge ${badgeLevel}`}>{info.label}</span>
                      </td>
                      <td>{safeText(batch.supplier) || "-"}</td>
                      <td>{Number(batch.unit_cost || 0).toFixed(2)}</td>
                      <td>{Number(batch.selling_price || 0).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </div>

        {/* Created Drug Popup */}
        {createdProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-modal="true">
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm" onClick={() => setCreatedProduct(null)} />
            <div className="relative w-full max-w-md mx-4 bg-white rounded-2xl shadow-2xl border border-[#e2e8f0] flex flex-col overflow-hidden">
              <div className="bg-[#0ea5a0]/5 border-b border-[#0ea5a0]/20 px-6 py-4 flex items-center gap-3">
                <Pill size={24} className="text-[#0ea5a0]" />
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Drug Added</h3>
                  <p className="text-sm text-green-700 font-medium">Successfully registered in inventory</p>
                </div>
              </div>
              <div className="px-6 py-4 space-y-4">
                <div className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc]">
                  <div>
                    <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Generic Name</p>
                    <p className="text-sm font-semibold text-gray-900">{safeText(createdProduct.generic_name)}</p>
                  </div>
                  <span className="text-xs text-gray-400">#{String(createdProduct.id || "").slice(-8)}</span>
                </div>
                {safeText(createdProduct.brand_name) && (
                  <div className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc]">
                    <div>
                      <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Brand Name</p>
                      <p className="text-sm text-gray-900">{safeText(createdProduct.brand_name)}</p>
                    </div>
                  </div>
                )}
                {safeText(createdProduct.sku) && (
                  <div className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc]">
                    <div>
                      <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">SKU</p>
                      <p className="text-sm text-gray-900 font-mono">{safeText(createdProduct.sku)}</p>
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between p-3 rounded-xl border border-[#e2e8f0] bg-[#f8fafc]">
                  <div>
                    <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Reorder Level</p>
                    <p className="text-sm text-gray-900">{createdProduct.reorder_level}</p>
                  </div>
                </div>
              </div>
              <div className="px-6 py-4 border-t border-[#e2e8f0] flex justify-end gap-3">
                <button
                  type="button"
                  className="btn-ghost flex items-center gap-2 text-sm font-medium text-[#0d7c78] hover:bg-[#e6f7f7] rounded-xl"
                  onClick={() => setShowProductForm(true)}
                >
                  <PlusCircle size={16} /> Add Another
                </button>
                <button
                  type="button"
                  className="btn-primary text-sm px-6"
                  onClick={() => setCreatedProduct(null)}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
              )}

      {isManager && pendingDelete && (() => {
        const historyBatches = batches.filter(
          (batch) => batch.product_id === pendingDelete.id
        );
        const willArchive = historyBatches.length > 0;
        return (
          <ConfirmModal
            title={willArchive ? "Archive drug" : "Delete drug"}
            description={
              willArchive
                ? `This drug has ${historyBatches.length} batch record${historyBatches.length === 1 ? "" : "s"} and stock history. It will be archived, not deleted. Its batches, stock movements and history stay in the system.`
                : "This drug has no batches or stock history. It will be permanently deleted from inventory."
            }
            itemName={`${drugLabel(pendingDelete)}${
              safeText(pendingDelete.sku) ? ` · SKU: ${safeText(pendingDelete.sku)}` : ""
            }`}
            warning={
              willArchive
                ? "Archived drugs cannot be dispensed. You can restore this drug from the archived list at any time."
                : "Permanent deletion cannot be undone."
            }
            type={willArchive ? "warning" : "danger"}
            confirmLabel={willArchive ? "Archive drug" : "Delete drug"}
            cancelLabel="Cancel"
            loading={deletingProduct === pendingDelete.id}
            onCancel={() => {
              if (deletingProduct !== pendingDelete.id) {
                setPendingDelete(null);
                setDeleteError("");
              }
            }}
            onConfirm={() => handleDeleteProduct(pendingDelete.id)}
          >
            {deleteError && (
              <div className="alert-error text-sm" role="alert">
                {deleteError}
              </div>
            )}
          </ConfirmModal>
        );
      })()}
    </div>
  );
}

export default Inventory;
