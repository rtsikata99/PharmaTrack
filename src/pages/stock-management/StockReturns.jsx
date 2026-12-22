import { useCallback, useEffect, useMemo, useState } from "react";
import {
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { supabase } from "../../services/supabase";
import {
  createCustomerReturn,
  createSupplierReturn,
  fetchCatalogue,
  getErrorMessage,
  productLabel,
  reviewCustomerReturn,
} from "../../services/stockManagement";
import {
  Alert,
  Badge,
  EmptyState,
  LoadingBlock,
  Modal,
  RETURN_CONDITIONS,
  RETURN_STATUS_META,
  Spinner,
  StockPageHeader,
  toLocalDateInput,
} from "./shared";

function StockReturns({ role, onBack }) {
  const isManager = role === "manager";
  const [tab, setTab] = useState("customer");
  const [returns, setReturns] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [catalogue, setCatalogue] = useState({ products: [], batches: [] });
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [customerFormOpen, setCustomerFormOpen] = useState(false);
  const [supplierFormOpen, setSupplierFormOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [reviewDecision, setReviewDecision] = useState("release");

  const [customerForm, setCustomerForm] = useState({
    productId: "",
    batchId: "",
    quantity: "",
    returnDate: toLocalDateInput(),
    reason: "",
    reference: "",
    condition: "good",
    notes: "",
  });
  const [supplierForm, setSupplierForm] = useState({
    supplierId: "",
    productId: "",
    batchId: "",
    quantity: "",
    returnDate: toLocalDateInput(),
    reason: "",
    reference: "",
    notes: "",
  });

  const [saving, setSaving] = useState(false);

  const profileMap = useMemo(() => {
    const map = {};
    profiles.forEach((p) => {
      map[p.id] = p.full_name || p.id;
    });
    return map;
  }, [profiles]);

  const productMap = useMemo(() => {
    const map = {};
    catalogue.products.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [catalogue.products]);

  const batchesByProduct = useCallback(
    (productId) =>
      catalogue.batches.filter((b) => b.product_id === productId),
    [catalogue.batches]
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [returnsResult, profileResult, cat, suppliersResult] = await Promise.all([
        supabase.from("stock_returns").select("*").order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name, role"),
        fetchCatalogue(),
        supabase.from("suppliers").select("*").order("name"),
      ]);
      if (returnsResult.error) throw returnsResult.error;
      if (profileResult.error) throw profileResult.error;
      if (suppliersResult.error) throw suppliersResult.error;
      setReturns(returnsResult.data || []);
      setProfiles(profileResult.data || []);
      setCatalogue(cat);
      setSuppliers(suppliersResult.data || []);
    } catch (err) {
      console.error("Stock returns load error:", err);
      setLoadError(getErrorMessage(err, "Could not load stock returns."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const customerReturns = useMemo(
    () => returns.filter((r) => r.return_type === "customer"),
    [returns]
  );
  const supplierReturns = useMemo(
    () => returns.filter((r) => r.return_type === "supplier"),
    [returns]
  );

  async function handleCustomerSubmit() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await createCustomerReturn({
        batchId: customerForm.batchId,
        quantity: Number(customerForm.quantity),
        returnDate: customerForm.returnDate,
        reason: customerForm.reason,
        reference: customerForm.reference,
        condition: customerForm.condition,
        notes: customerForm.notes,
      });
      setCustomerFormOpen(false);
      setCustomerForm({
        productId: "",
        batchId: "",
        quantity: "",
        returnDate: toLocalDateInput(),
        reason: "",
        reference: "",
        condition: "good",
        notes: "",
      });
      setSuccess(`Customer return ${result.return_number} recorded and placed in quarantine.`);
      await loadAll();
    } catch (err) {
      console.error("Customer return error:", err);
      setError(getErrorMessage(err, "Could not record customer return."));
    } finally {
      setSaving(false);
    }
  }

  async function handleSupplierSubmit() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await createSupplierReturn({
        batchId: supplierForm.batchId,
        supplierId: supplierForm.supplierId,
        quantity: Number(supplierForm.quantity),
        returnDate: supplierForm.returnDate,
        reason: supplierForm.reason,
        reference: supplierForm.reference,
        notes: supplierForm.notes,
      });
      setSupplierFormOpen(false);
      setSupplierForm({
        supplierId: "",
        productId: "",
        batchId: "",
        quantity: "",
        returnDate: toLocalDateInput(),
        reason: "",
        reference: "",
        notes: "",
      });
      setSuccess(`Supplier return ${result.return_number} confirmed. Stock deducted.`);
      await loadAll();
    } catch (err) {
      console.error("Supplier return error:", err);
      setError(getErrorMessage(err, "Could not record supplier return."));
    } finally {
      setSaving(false);
    }
  }

  async function handleReview() {
    if (saving || !reviewTarget) return;
    setSaving(true);
    setError("");
    try {
      const result = await reviewCustomerReturn(reviewTarget.id, reviewDecision, reviewNotes);
      setReviewOpen(false);
      setReviewTarget(null);
      setReviewNotes("");
      if (result.status === "approved") {
        setSuccess(`Return ${result.return_number} released into usable stock.`);
      } else {
        setSuccess(`Return ${result.return_number} rejected.`);
      }
      await loadAll();
    } catch (err) {
      console.error("Review customer return error:", err);
      setError(getErrorMessage(err, "Could not review return."));
    } finally {
      setSaving(false);
    }
  }

  const customerBatch = useMemo(() => {
    if (!customerForm.batchId) return null;
    return catalogue.batches.find((b) => b.id === customerForm.batchId) || null;
  }, [customerForm.batchId, catalogue.batches]);

  const supplierBatch = useMemo(() => {
    if (!supplierForm.batchId) return null;
    return catalogue.batches.find((b) => b.id === supplierForm.batchId) || null;
  }, [supplierForm.batchId, catalogue.batches]);

  if (!isManager && tab === "supplier") {
    // staff can view but not create; still allow tab view
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
      <StockPageHeader
        icon={RotateCcw}
        title="Stock Returns"
        description="Customer returns in quarantine and supplier returns that leave the pharmacy."
        onBack={onBack}
        actions={
          <button type="button" className="btn-secondary text-sm" onClick={loadAll} disabled={loading}>
            {loading ? <Spinner size={15} className="mr-2" /> : <RefreshCw size={15} className="mr-2" />}
            Refresh
          </button>
        }
      />

      <div className="flex gap-2 border-b border-[#e2e8f0]">
        <button
          type="button"
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === "customer" ? "border-[#0ea5a0] text-[#0d7c78]" : "border-transparent text-gray-500"}`}
          onClick={() => setTab("customer")}
        >
          Customer Returns
        </button>
        <button
          type="button"
          className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === "supplier" ? "border-[#0ea5a0] text-[#0d7c78]" : "border-transparent text-gray-500"}`}
          onClick={() => setTab("supplier")}
        >
          Supplier Returns
        </button>
      </div>

      {error && <Alert type="error" onClose={() => setError("")}>{error}</Alert>}
      {success && <Alert type="success" onClose={() => setSuccess("")}>{success}</Alert>}
      {loadError && (
        <Alert type="error">
          {loadError} Check that <code>supabase/008_stock_management.sql</code> has been run.
        </Alert>
      )}

      {tab === "customer" && (
        <>
          <div className="flex justify-end">
            <button type="button" className="btn-primary text-sm" onClick={() => setCustomerFormOpen(true)}>
              New customer return
            </button>
          </div>

          {loading ? (
            <div className="card"><LoadingBlock label="Loading customer returns..." /></div>
          ) : customerReturns.length === 0 ? (
            <div className="card">
              <EmptyState icon={RotateCcw} title="No customer returns" description="Record a returned medicine to place it in quarantine for inspection." />
            </div>
          ) : (
            <section className="card">
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Number</th>
                      <th>Medicine</th>
                      <th>Batch</th>
                      <th className="text-right">Qty</th>
                      <th>Date</th>
                      <th>Condition</th>
                      <th>Status</th>
                      <th>Recorded by</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerReturns.map((r) => {
                      const product = productMap[r.product_id];
                      const batch = catalogue.batches.find((b) => b.id === r.batch_id);
                      const meta = RETURN_STATUS_META[r.status] || RETURN_STATUS_META.pending_inspection;
                      return (
                        <tr key={r.id}>
                          <td className="font-semibold">{r.return_number}</td>
                          <td>{product ? productLabel(product) : "-"}</td>
                          <td>{batch?.batch_number || "-"}</td>
                          <td className="text-right">{r.quantity}</td>
                          <td>{r.return_date}</td>
                          <td>{r.condition}</td>
                          <td><Badge className={meta.badge}>{meta.label}</Badge></td>
                          <td>{profileMap[r.created_by] || "-"}</td>
                          <td>
                            {isManager && r.status === "pending_inspection" && (
                              <button
                                type="button"
                                className="btn-secondary text-xs py-1.5 px-3"
                                onClick={() => {
                                  setReviewTarget(r);
                                  setReviewDecision("release");
                                  setReviewNotes("");
                                  setReviewOpen(true);
                                }}
                              >
                                Review
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {tab === "supplier" && (
        <>
          {isManager && (
            <div className="flex justify-end">
              <button type="button" className="btn-primary text-sm" onClick={() => setSupplierFormOpen(true)}>
                New supplier return
              </button>
            </div>
          )}

          {!isManager && (
            <Alert type="info">
              Recording supplier returns requires manager access. You can view existing returns below.
            </Alert>
          )}

          {loading ? (
            <div className="card"><LoadingBlock label="Loading supplier returns..." /></div>
          ) : supplierReturns.length === 0 ? (
            <div className="card">
              <EmptyState icon={RotateCcw} title="No supplier returns" description="Record stock returned to a supplier." />
            </div>
          ) : (
            <section className="card">
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Number</th>
                      <th>Supplier</th>
                      <th>Medicine</th>
                      <th>Batch</th>
                      <th className="text-right">Qty</th>
                      <th>Date</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplierReturns.map((r) => {
                      const product = productMap[r.product_id];
                      const batch = catalogue.batches.find((b) => b.id === r.batch_id);
                      const supplier = suppliers.find((s) => s.id === r.supplier_id);
                      const meta = RETURN_STATUS_META[r.status] || RETURN_STATUS_META.confirmed;
                      return (
                        <tr key={r.id}>
                          <td className="font-semibold">{r.return_number}</td>
                          <td>{supplier?.name || "-"}</td>
                          <td>{product ? productLabel(product) : "-"}</td>
                          <td>{batch?.batch_number || "-"}</td>
                          <td className="text-right">{r.quantity}</td>
                          <td>{r.return_date}</td>
                          <td><Badge className={meta.badge}>{meta.label}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* Customer return form modal */}
      {customerFormOpen && (
        <Modal
          title="New customer return"
          subtitle="Returned medicine is placed in quarantine, not available for dispensing."
          onClose={() => !saving && setCustomerFormOpen(false)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setCustomerFormOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleCustomerSubmit}
                disabled={
                  saving ||
                  !customerForm.batchId ||
                  !customerForm.quantity ||
                  !customerForm.reason ||
                  !customerForm.condition
                }
              >
                {saving && <Spinner size={15} className="mr-2" />}
                Record return
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Medicine</label>
              <select
                className="select-field"
                value={customerForm.productId}
                onChange={(e) =>
                  setCustomerForm({ ...customerForm, productId: e.target.value, batchId: "" })
                }
              >
                <option value="">Select medicine</option>
                {catalogue.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {productLabel(p)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Batch</label>
              <select
                className="select-field"
                value={customerForm.batchId}
                onChange={(e) => setCustomerForm({ ...customerForm, batchId: e.target.value })}
                disabled={!customerForm.productId}
              >
                <option value="">Select batch</option>
                {batchesByProduct(customerForm.productId).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch_number || "No batch"} · Exp {b.expiry_date} · {b.quantity_on_hand} on hand
                  </option>
                ))}
              </select>
            </div>
            {customerBatch && (
              <p className="text-xs text-gray-500">
                Available in batch: {customerBatch.quantity_on_hand} units
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Quantity returned</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  className="input-field"
                  value={customerForm.quantity}
                  onChange={(e) => setCustomerForm({ ...customerForm, quantity: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Return date</label>
                <input
                  type="date"
                  className="input-field"
                  value={customerForm.returnDate}
                  onChange={(e) => setCustomerForm({ ...customerForm, returnDate: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Reason</label>
              <input
                className="input-field"
                value={customerForm.reason}
                onChange={(e) => setCustomerForm({ ...customerForm, reason: e.target.value })}
                placeholder="Reason for return"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Condition</label>
              <select
                className="select-field"
                value={customerForm.condition}
                onChange={(e) => setCustomerForm({ ...customerForm, condition: e.target.value })}
              >
                {RETURN_CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Original reference (optional)</label>
              <input
                className="input-field"
                value={customerForm.reference}
                onChange={(e) => setCustomerForm({ ...customerForm, reference: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Notes (optional)</label>
              <textarea
                rows={2}
                className="input-field resize-none"
                value={customerForm.notes}
                onChange={(e) => setCustomerForm({ ...customerForm, notes: e.target.value })}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Supplier return form modal */}
      {supplierFormOpen && (
        <Modal
          title="New supplier return"
          subtitle="Confirmed returns deduct stock from the selected batch."
          onClose={() => !saving && setSupplierFormOpen(false)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setSupplierFormOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleSupplierSubmit}
                disabled={
                  saving ||
                  !supplierForm.supplierId ||
                  !supplierForm.batchId ||
                  !supplierForm.quantity ||
                  !supplierForm.reason
                }
              >
                {saving && <Spinner size={15} className="mr-2" />}
                Record return
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Supplier</label>
              <select
                className="select-field"
                value={supplierForm.supplierId}
                onChange={(e) => setSupplierForm({ ...supplierForm, supplierId: e.target.value })}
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
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Medicine</label>
              <select
                className="select-field"
                value={supplierForm.productId}
                onChange={(e) =>
                  setSupplierForm({ ...supplierForm, productId: e.target.value, batchId: "" })
                }
              >
                <option value="">Select medicine</option>
                {catalogue.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {productLabel(p)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Batch</label>
              <select
                className="select-field"
                value={supplierForm.batchId}
                onChange={(e) => setSupplierForm({ ...supplierForm, batchId: e.target.value })}
                disabled={!supplierForm.productId}
              >
                <option value="">Select batch</option>
                {batchesByProduct(supplierForm.productId).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch_number || "No batch"} · Exp {b.expiry_date} · {b.quantity_on_hand} on hand
                  </option>
                ))}
              </select>
            </div>
            {supplierBatch && (
              <p className="text-xs text-gray-500">
                Available in batch: {supplierBatch.quantity_on_hand} units
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Quantity</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  className="input-field"
                  value={supplierForm.quantity}
                  onChange={(e) => setSupplierForm({ ...supplierForm, quantity: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Return date</label>
                <input
                  type="date"
                  className="input-field"
                  value={supplierForm.returnDate}
                  onChange={(e) => setSupplierForm({ ...supplierForm, returnDate: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Reason</label>
              <input
                className="input-field"
                value={supplierForm.reason}
                onChange={(e) => setSupplierForm({ ...supplierForm, reason: e.target.value })}
                placeholder="Reason for return"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Supplier return reference (optional)</label>
              <input
                className="input-field"
                value={supplierForm.reference}
                onChange={(e) => setSupplierForm({ ...supplierForm, reference: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Notes (optional)</label>
              <textarea
                rows={2}
                className="input-field resize-none"
                value={supplierForm.notes}
                onChange={(e) => setSupplierForm({ ...supplierForm, notes: e.target.value })}
              />
            </div>
          </div>
        </Modal>
      )}

      {/* Review modal */}
      {reviewOpen && reviewTarget && (
        <Modal
          title={`Review return ${reviewTarget.return_number}`}
          subtitle="Approve to release the returned medicine into usable stock, or reject."
          onClose={() => !saving && setReviewOpen(false)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setReviewOpen(false)} disabled={saving}>
                Cancel
              </button>
              <button
                type="button"
                className={reviewDecision === "reject" ? "btn-danger" : "btn-primary"}
                onClick={handleReview}
                disabled={saving}
              >
                {saving && <Spinner size={15} className="mr-2" />}
                {reviewDecision === "reject" ? "Reject" : "Release"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 text-sm space-y-1">
              <p><span className="text-gray-500">Medicine:</span> <strong>{productMap[reviewTarget.product_id] ? productLabel(productMap[reviewTarget.product_id]) : "-"}</strong></p>
              <p><span className="text-gray-500">Quantity:</span> <strong>{reviewTarget.quantity}</strong></p>
              <p><span className="text-gray-500">Condition:</span> <strong>{reviewTarget.condition}</strong></p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Decision</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`rounded-xl border px-4 py-2 text-sm font-semibold ${reviewDecision === "release" ? "border-[#0ea5a0] bg-[#e7f6f5] text-[#0d7c78]" : "border-[#e2e8f0] bg-white text-gray-600"}`}
                  onClick={() => setReviewDecision("release")}
                >
                  Release to stock
                </button>
                <button
                  type="button"
                  className={`rounded-xl border px-4 py-2 text-sm font-semibold ${reviewDecision === "reject" ? "border-red-300 bg-red-50 text-red-700" : "border-[#e2e8f0] bg-white text-gray-600"}`}
                  onClick={() => setReviewDecision("reject")}
                >
                  Reject
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Review notes (optional)</label>
              <textarea
                rows={2}
                className="input-field resize-none"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default StockReturns;
