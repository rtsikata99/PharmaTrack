import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  RefreshCw,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { supabase } from "../../services/supabase";
import {
  createPurchaseOrder,
  getErrorMessage,
  productLabel,
  recordPurchaseOrderReceipt,
  setPurchaseOrderStatus,
  updatePurchaseOrder,
} from "../../services/stockManagement";
import {
  Alert,
  Badge,
  ConfirmDialog,
  EmptyState,
  LoadingBlock,
  Modal,
  PO_STATUS_META,
  Spinner,
  StockPageHeader,
  formatMoney,
} from "./shared";

function emptyItem() {
  return { productId: "", quantity: "", unitCost: "" };
}

function PurchaseOrders({ role, onBack }) {
  const isManager = role === "manager";
  const [pos, setPos] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingPo, setEditingPo] = useState(null);
  const [form, setForm] = useState({
    supplierId: "",
    expectedDeliveryDate: "",
    notes: "",
    items: [emptyItem()],
  });
  const [saving, setSaving] = useState(false);

  const [detailPo, setDetailPo] = useState(null);
  const [detailItems, setDetailItems] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receivePo, setReceivePo] = useState(null);
  const [receiveItems, setReceiveItems] = useState([]);
  const [receiving, setReceiving] = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [statusValue, setStatusValue] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [poResult, supplierResult, productResult] = await Promise.all([
        supabase.from("purchase_orders").select("*").order("created_at", { ascending: false }),
        supabase.from("suppliers").select("*").order("name"),
        supabase.from("products").select("*").order("generic_name"),
      ]);
      if (poResult.error) throw poResult.error;
      if (supplierResult.error) throw supplierResult.error;
      if (productResult.error) throw productResult.error;
      setPos(poResult.data || []);
      setSuppliers(supplierResult.data || []);
      setProducts(productResult.data || []);
    } catch (err) {
      console.error("Purchase orders load error:", err);
      setLoadError(getErrorMessage(err, "Could not load purchase orders."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isManager) loadAll();
  }, [isManager, loadAll]);

  const loadDetail = useCallback(async (po) => {
    setDetailPo(po);
    setDetailLoading(true);
    try {
      const { data, error } = await supabase
        .from("purchase_order_items")
        .select("*")
        .eq("purchase_order_id", po.id);
      if (error) throw error;
      setDetailItems(data || []);
    } catch (err) {
      console.error("PO detail error:", err);
      setError(getErrorMessage(err, "Could not load order items."));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const openCreate = () => {
    setEditingPo(null);
    setForm({ supplierId: "", expectedDeliveryDate: "", notes: "", items: [emptyItem()] });
    setCreateOpen(true);
  };

  const openEdit = async (po) => {
    setEditingPo(po);
    // load items
    const { data } = await supabase
      .from("purchase_order_items")
      .select("*")
      .eq("purchase_order_id", po.id);
    setForm({
      supplierId: po.supplier_id || "",
      expectedDeliveryDate: po.expected_delivery_date || "",
      notes: po.notes || "",
      items: (data || []).map((it) => ({
        productId: it.product_id,
        quantity: String(it.quantity),
        unitCost: String(it.unit_cost),
      })),
    });
    if ((data || []).length === 0) {
      setForm((f) => ({ ...f, items: [emptyItem()] }));
    }
    setCreateOpen(true);
  };

  function updateItem(index, field, value) {
    setForm((prev) => {
      const items = [...prev.items];
      items[index] = { ...items[index], [field]: value };
      return { ...prev, items };
    });
  }

  function addItemRow() {
    setForm((prev) => ({ ...prev, items: [...prev.items, emptyItem()] }));
  }

  function removeItemRow(index) {
    setForm((prev) => {
      const items = prev.items.filter((_, i) => i !== index);
      return { ...prev, items: items.length ? items : [emptyItem()] };
    });
  }

  const formItemsValid = useMemo(() => {
    if (form.items.length === 0) return false;
    return form.items.every((it) => it.productId && Number(it.quantity) > 0 && Number(it.unitCost) >= 0);
  }, [form.items]);

  const formTotal = useMemo(() => {
    return form.items.reduce((sum, it) => {
      const q = Number(it.quantity || 0);
      const c = Number(it.unitCost || 0);
      return sum + (Number.isFinite(q) && Number.isFinite(c) ? q * c : 0);
    }, 0);
  }, [form.items]);

  async function handleSavePo() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const payloadItems = form.items
        .filter((it) => it.productId)
        .map((it) => ({
          product_id: it.productId,
          quantity: Number(it.quantity),
          unit_cost: Number(it.unitCost || 0),
        }));

      if (editingPo) {
        await updatePurchaseOrder({
          poId: editingPo.id,
          supplierId: form.supplierId,
          expectedDeliveryDate: form.expectedDeliveryDate || null,
          notes: form.notes,
          items: payloadItems,
        });
        setSuccess(`Purchase order ${editingPo.po_number} updated.`);
      } else {
        const result = await createPurchaseOrder({
          supplierId: form.supplierId,
          expectedDeliveryDate: form.expectedDeliveryDate || null,
          notes: form.notes,
          items: payloadItems,
        });
        setSuccess(`Purchase order ${result.po_number} created as draft.`);
      }
      setCreateOpen(false);
      setEditingPo(null);
      await loadAll();
    } catch (err) {
      console.error("Save PO error:", err);
      setError(getErrorMessage(err, "Could not save purchase order."));
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange() {
    if (statusBusy || !statusTarget) return;
    setStatusBusy(true);
    setError("");
    try {
      await setPurchaseOrderStatus(statusTarget.id, statusValue);
      setSuccess(`Purchase order ${statusTarget.po_number} marked as ${statusValue}.`);
      setStatusTarget(null);
      await loadAll();
    } catch (err) {
      console.error("Status change error:", err);
      setError(getErrorMessage(err, "Could not change status."));
    } finally {
      setStatusBusy(false);
    }
  }

  function openReceive(po) {
    setReceivePo(po);
    // load items
    supabase
      .from("purchase_order_items")
      .select("*")
      .eq("purchase_order_id", po.id)
      .then(({ data }) => {
        setReceiveItems(
          (data || []).map((it) => ({
            ...it,
            addQty: "",
          }))
        );
      });
    setReceiveOpen(true);
  }

  async function handleReceive() {
    if (receiving || !receivePo) return;
    setReceiving(true);
    setError("");
    try {
      const payload = receiveItems
        .filter((it) => Number(it.addQty) > 0)
        .map((it) => ({
          item_id: it.id,
          received_quantity: Number(it.addQty),
        }));
      if (payload.length === 0) {
        throw new Error("Enter at least one received quantity.");
      }
      const result = await recordPurchaseOrderReceipt(receivePo.id, payload);
      setReceiveOpen(false);
      setReceivePo(null);
      setReceiveItems([]);
      setSuccess(`Delivery recorded. Order is now ${result.status.replace("_", " ")}.`);
      await loadAll();
    } catch (err) {
      console.error("Receive error:", err);
      setError(getErrorMessage(err, "Could not record delivery."));
    } finally {
      setReceiving(false);
    }
  }

  const supplierMap = useMemo(() => {
    const map = {};
    suppliers.forEach((s) => {
      map[s.id] = s;
    });
    return map;
  }, [suppliers]);

  if (!isManager) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
        <StockPageHeader icon={ShoppingCart} title="Purchase Orders" description="Create and track supplier purchase orders." onBack={onBack} />
        <div className="card text-center py-12">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
            <ShoppingCart size={26} />
          </div>
          <h2 className="text-lg font-bold text-gray-900">Manager access required</h2>
          <p className="text-sm text-gray-500 mt-2">
            Purchase orders are managed by managers only.
          </p>
          <button type="button" className="btn-secondary mt-6" onClick={onBack}>
            Back to Stock Management
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
      <StockPageHeader
        icon={ShoppingCart}
        title="Purchase Orders"
        description="Create orders, track deliveries and outstanding quantities. Orders never add stock directly."
        onBack={onBack}
        actions={
          <>
            <button type="button" className="btn-secondary text-sm" onClick={loadAll} disabled={loading}>
              {loading ? <Spinner size={15} className="mr-2" /> : <RefreshCw size={15} className="mr-2" />}
              Refresh
            </button>
            <button type="button" className="btn-primary text-sm" onClick={openCreate}>
              <Plus size={15} className="mr-2" />
              New purchase order
            </button>
          </>
        }
      />

      {error && <Alert type="error" onClose={() => setError("")}>{error}</Alert>}
      {success && <Alert type="success" onClose={() => setSuccess("")}>{success}</Alert>}
      {loadError && (
        <Alert type="error">
          {loadError} Check that <code>supabase/008_stock_management.sql</code> has been run.
        </Alert>
      )}

      {loading ? (
        <div className="card"><LoadingBlock label="Loading purchase orders..." /></div>
      ) : pos.length === 0 ? (
        <div className="card">
          <EmptyState icon={ShoppingCart} title="No purchase orders" description="Create a purchase order to track supplier deliveries." />
        </div>
      ) : (
        <section className="card">
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>PO Number</th>
                  <th>Supplier</th>
                  <th>Status</th>
                  <th>Expected delivery</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pos.map((po) => {
                  const meta = PO_STATUS_META[po.status] || PO_STATUS_META.draft;
                  const supplier = supplierMap[po.supplier_id];
                  return (
                    <tr key={po.id}>
                      <td className="font-semibold">{po.po_number}</td>
                      <td>{supplier?.name || "-"}</td>
                      <td><Badge className={meta.badge}>{meta.label}</Badge></td>
                      <td>{po.expected_delivery_date || "-"}</td>
                      <td className="text-xs">{po.created_at?.slice(0, 10)}</td>
                      <td>
                        <div className="flex flex-wrap gap-1.5">
                          <button type="button" className="btn-secondary text-xs py-1 px-2.5" onClick={() => loadDetail(po)}>
                            View
                          </button>
                          {["draft", "pending"].includes(po.status) && (
                            <button type="button" className="btn-secondary text-xs py-1 px-2.5" onClick={() => openEdit(po)}>
                              Edit
                            </button>
                          )}
                          {po.status === "draft" && (
                            <button
                              type="button"
                              className="btn-secondary text-xs py-1 px-2.5"
                              onClick={() => {
                                setStatusTarget(po);
                                setStatusValue("pending");
                              }}
                            >
                              Submit
                            </button>
                          )}
                          {po.status === "pending" && (
                            <button
                              type="button"
                              className="btn-secondary text-xs py-1 px-2.5"
                              onClick={() => {
                                setStatusTarget(po);
                                setStatusValue("sent");
                              }}
                            >
                              Mark sent
                            </button>
                          )}
                          {["sent", "partially_received"].includes(po.status) && (
                            <button type="button" className="btn-primary text-xs py-1 px-2.5" onClick={() => openReceive(po)}>
                              Receive
                            </button>
                          )}
                          {["draft", "pending", "sent", "partially_received"].includes(po.status) && (
                            <button
                              type="button"
                              className="btn-danger text-xs py-1 px-2.5"
                              onClick={() => {
                                setStatusTarget(po);
                                setStatusValue("cancelled");
                              }}
                            >
                              Cancel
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
        </section>
      )}

      {/* Create/Edit modal */}
      {createOpen && (
        <Modal
          title={editingPo ? `Edit ${editingPo.po_number}` : "New purchase order"}
          subtitle="Creating or sending an order does not change inventory."
          onClose={() => !saving && setCreateOpen(false)}
          size="lg"
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setCreateOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleSavePo}
                disabled={saving || !form.supplierId || !formItemsValid}
              >
                {saving && <Spinner size={15} className="mr-2" />}
                {saving ? "Saving..." : editingPo ? "Update order" : "Create draft"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Supplier</label>
                <select
                  className="select-field"
                  value={form.supplierId}
                  onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                >
                  <option value="">Select supplier</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Expected delivery</label>
                <input
                  type="date"
                  className="input-field"
                  value={form.expectedDeliveryDate}
                  onChange={(e) => setForm({ ...form, expectedDeliveryDate: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Notes (optional)</label>
              <textarea
                rows={2}
                className="input-field resize-none"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-bold text-gray-900">Items</h3>
                <button type="button" className="btn-secondary text-xs py-1.5 px-3" onClick={addItemRow}>
                  <Plus size={13} className="mr-1" />
                  Add item
                </button>
              </div>
              <div className="space-y-2">
                {form.items.map((item, index) => (
                  <div key={index} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-gray-500 mb-1">Medicine</label>
                      <select
                        className="select-field"
                        value={item.productId}
                        onChange={(e) => updateItem(index, "productId", e.target.value)}
                      >
                        <option value="">Select medicine</option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {productLabel(p)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Qty</label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        className="input-field"
                        value={item.quantity}
                        onChange={(e) => updateItem(index, "quantity", e.target.value)}
                      />
                    </div>
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <label className="block text-xs text-gray-500 mb-1">Unit cost</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          className="input-field"
                          value={item.unitCost}
                          onChange={(e) => updateItem(index, "unitCost", e.target.value)}
                        />
                      </div>
                      <button
                        type="button"
                        className="btn-ghost text-red-500 hover:bg-red-50 px-2"
                        onClick={() => removeItemRow(index)}
                        aria-label="Remove item"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 flex items-center justify-between">
              <span className="text-sm font-semibold text-gray-700">Order total</span>
              <span className="text-lg font-bold text-[#0d7c78]">{formatMoney(formTotal)}</span>
            </div>
          </div>
        </Modal>
      )}

      {/* Detail modal */}
      {detailPo && (
        <Modal
          title={`Purchase order ${detailPo.po_number}`}
          subtitle={PO_STATUS_META[detailPo.status]?.label}
          onClose={() => setDetailPo(null)}
          size="lg"
        >
          {detailLoading ? (
            <LoadingBlock label="Loading order items..." />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <p><span className="text-gray-500">Supplier:</span> <strong>{supplierMap[detailPo.supplier_id]?.name || "-"}</strong></p>
                <p><span className="text-gray-500">Expected delivery:</span> <strong>{detailPo.expected_delivery_date || "-"}</strong></p>
                <p><span className="text-gray-500">Status:</span> <strong>{PO_STATUS_META[detailPo.status]?.label}</strong></p>
                <p><span className="text-gray-500">Created:</span> <strong>{detailPo.created_at?.slice(0, 10)}</strong></p>
              </div>
              {detailPo.notes && (
                <p className="text-sm text-gray-600">{detailPo.notes}</p>
              )}
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Medicine</th>
                      <th className="text-right">Ordered</th>
                      <th className="text-right">Received</th>
                      <th className="text-right">Outstanding</th>
                      <th className="text-right">Unit cost</th>
                      <th className="text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailItems.map((it) => (
                      <tr key={it.id}>
                        <td>{it.product_name}</td>
                        <td className="text-right">{it.quantity}</td>
                        <td className="text-right">{it.received_quantity}</td>
                        <td className="text-right">{it.quantity - it.received_quantity}</td>
                        <td className="text-right">{formatMoney(it.unit_cost)}</td>
                        <td className="text-right">{formatMoney(Number(it.quantity) * Number(it.unit_cost))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 flex items-center justify-between">
                <span className="text-sm font-semibold text-gray-700">Order total</span>
                <span className="text-lg font-bold text-[#0d7c78]">
                  {formatMoney(detailItems.reduce((s, it) => s + Number(it.quantity) * Number(it.unit_cost), 0))}
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Stock is added separately through Drug Inventory → Receive Stock.
              </p>
            </div>
          )}
        </Modal>
      )}

      {/* Receive modal */}
      {receiveOpen && receivePo && (
        <Modal
          title={`Receive delivery · ${receivePo.po_number}`}
          subtitle="Record how many units arrived. Stock is added separately in Drug Inventory."
          onClose={() => !receiving && setReceiveOpen(false)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setReceiveOpen(false)} disabled={receiving}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={handleReceive} disabled={receiving}>
                {receiving && <Spinner size={15} className="mr-2" />}
                {receiving ? "Recording..." : "Record delivery"}
              </button>
            </>
          }
        >
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Medicine</th>
                  <th className="text-right">Ordered</th>
                  <th className="text-right">Received</th>
                  <th className="text-right">Outstanding</th>
                  <th className="text-right">Receive now</th>
                </tr>
              </thead>
              <tbody>
                {receiveItems.map((it, idx) => (
                  <tr key={it.id}>
                    <td>{it.product_name}</td>
                    <td className="text-right">{it.quantity}</td>
                    <td className="text-right">{it.received_quantity}</td>
                    <td className="text-right">{it.quantity - it.received_quantity}</td>
                    <td className="text-right">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="input-field text-right w-24 ml-auto"
                        value={it.addQty}
                        onChange={(e) => {
                          const v = e.target.value;
                          setReceiveItems((prev) => {
                            const next = [...prev];
                            next[idx] = { ...next[idx], addQty: v };
                            return next;
                          });
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {/* Status confirm dialog */}
      {statusTarget && (
        <ConfirmDialog
          title="Change purchase order status"
          confirmLabel="Confirm"
          busy={statusBusy}
          onClose={() => !statusBusy && setStatusTarget(null)}
          onConfirm={handleStatusChange}
        >
          <p>
            Change {statusTarget.po_number} to <strong>{statusValue}</strong>?
          </p>
          {statusValue === "cancelled" && (
            <p className="text-xs text-red-600">This cannot be undone.</p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}

export default PurchaseOrders;
