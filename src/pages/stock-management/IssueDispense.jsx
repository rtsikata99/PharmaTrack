import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  PackageMinus,
  Search,
  ShieldAlert,
  X,
} from "lucide-react";
import {
  fetchCatalogue,
  getErrorMessage,
  issueStock,
  makeRequestId,
  productLabel,
} from "../../services/stockManagement";
import {
  Alert,
  Badge,
  ConfirmDialog,
  EmptyState,
  formatDate,
  ISSUE_REASONS,
  LoadingBlock,
  REASON_LABELS,
  StockPageHeader,
  toLocalDateInput,
} from "./shared";

function IssueDispense({ onBack }) {
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [productSearch, setProductSearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receipt, setReceipt] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [requestId, setRequestId] = useState(null);

  const today = toLocalDateInput();

  const loadCatalogue = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await fetchCatalogue();
      setProducts(data.products);
      setBatches(data.batches);
    } catch (err) {
      console.error("Issue stock catalogue error:", err);
      setLoadError(getErrorMessage(err, "Could not load medicines and batches."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalogue();
  }, [loadCatalogue]);

  // A fresh request id is used whenever the form data changes.
  useEffect(() => {
    setRequestId(null);
  }, [selectedProductId, quantity, reason, reference, notes]);

  // Archived drugs keep their history but cannot be dispensed.
  const activeProducts = useMemo(
    () => products.filter((product) => !product.archived_at),
    [products]
  );

  const selectedProduct = useMemo(
    () => activeProducts.find((product) => product.id === selectedProductId) || null,
    [activeProducts, selectedProductId]
  );

  const productBatches = useMemo(() => {
    if (!selectedProductId) return [];
    return batches
      .filter((batch) => batch.product_id === selectedProductId)
      .map((batch) => {
        const expired = Boolean(batch.expiry_date && batch.expiry_date < today);
        const quarantined = (batch.stock_status || "available") === "quarantined";
        const quantityOnHand = Number(batch.quantity_on_hand || 0);
        return {
          ...batch,
          quantityOnHand,
          expired,
          quarantined,
          usable: !expired && !quarantined && quantityOnHand > 0,
        };
      })
      .sort((a, b) => {
        const byExpiry = (a.expiry_date || "9999-12-31").localeCompare(b.expiry_date || "9999-12-31");
        if (byExpiry !== 0) return byExpiry;
        return (a.created_at || "").localeCompare(b.created_at || "");
      });
  }, [batches, selectedProductId, today]);

  const usableBatches = useMemo(
    () => productBatches.filter((batch) => batch.usable),
    [productBatches]
  );

  const totalUsable = usableBatches.reduce((sum, batch) => sum + batch.quantityOnHand, 0);

  function usableStockFor(productId) {
    return batches
      .filter(
        (batch) =>
          batch.product_id === productId &&
          Number(batch.quantity_on_hand || 0) > 0 &&
          (batch.stock_status || "available") !== "quarantined" &&
          batch.expiry_date &&
          batch.expiry_date >= today
      )
      .reduce((sum, batch) => sum + Number(batch.quantity_on_hand || 0), 0);
  }

  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    const list = !query
      ? activeProducts
      : activeProducts.filter((product) =>
          [
            product.generic_name,
            product.brand_name,
            product.sku,
            product.strength,
            product.dosage_form,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(query)
        );
    return list.slice(0, 8);
  }, [activeProducts, productSearch]);

  const quantityNumber = Number(quantity);
  const quantityIsValid = Number.isInteger(quantityNumber) && quantityNumber > 0;

  const allocations = useMemo(() => {
    if (!quantityIsValid) return [];
    let remaining = quantityNumber;
    const result = [];
    for (const batch of usableBatches) {
      if (remaining <= 0) break;
      const take = Math.min(batch.quantityOnHand, remaining);
      result.push({
        batch_id: batch.id,
        batch_number: batch.batch_number,
        expiry_date: batch.expiry_date,
        quantity: take,
        remaining_quantity: batch.quantityOnHand - take,
      });
      remaining -= take;
    }
    return result;
  }, [quantityIsValid, quantityNumber, usableBatches]);

  const shortfall = quantityIsValid ? Math.max(0, quantityNumber - totalUsable) : 0;
  const canReview =
    selectedProduct &&
    quantityIsValid &&
    shortfall === 0 &&
    reason &&
    !submitting;

  function resetForm() {
    setSelectedProductId("");
    setProductSearch("");
    setQuantity("");
    setReason("");
    setReference("");
    setNotes("");
    setRequestId(null);
  }

  function openConfirm() {
    setError("");
    setSuccess("");
    if (!selectedProduct) {
      setError("Select a medicine first.");
      return;
    }
    if (!quantityIsValid) {
      setError("Enter a positive whole-number quantity.");
      return;
    }
    if (shortfall > 0) {
      setError(`Not enough usable stock. Short by ${shortfall} unit(s).`);
      return;
    }
    if (!reason) {
      setError("Select a reason for issuing stock.");
      return;
    }
    if (!requestId) setRequestId(makeRequestId());
    setConfirmOpen(true);
  }

  async function handleConfirmIssue() {
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const activeRequestId = requestId || makeRequestId();
      setRequestId(activeRequestId);
      const result = await issueStock({
        productId: selectedProductId,
        quantity: quantityNumber,
        reason,
        reference,
        notes,
        requestId: activeRequestId,
      });
      setConfirmOpen(false);
      setReceipt({
        medicine: productLabel(selectedProduct),
        quantity: quantityNumber,
        reason,
        reference: reference || "-",
        date: new Date().toLocaleString(),
        allocations: result?.allocations || [],
      });
      const allocs = result?.allocations || [];
      const batchSummary = allocs
        .map((a) => `${a.batch_number || "batch"} (${a.quantity})`)
        .join(", ");
      setSuccess("Dispensing Successful! Stock has been updated.");
      resetForm();
      await loadCatalogue();
    } catch (err) {
      console.error("Issue stock error:", err);
      setConfirmOpen(false);
      setError(getErrorMessage(err, "Could not issue stock."));
    } finally {
      setSubmitting(false);
    }
  }

  const excludedCount = productBatches.filter(
    (batch) => !batch.usable && (batch.expired || batch.quarantined) && batch.quantityOnHand > 0
  ).length;

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
      <StockPageHeader
        icon={PackageMinus}
        title="Issue / Dispense Stock"
        description="Record medicines leaving the pharmacy. Usable batches are used in First Expiry, First Out order."
        onBack={onBack}
      />

      {error && <Alert type="error" onClose={() => setError("")}>{error}</Alert>}
      {success && <Alert type="success" onClose={() => setSuccess("")}>{success}</Alert>}
      {loadError && (
        <Alert type="error">
          {loadError} Check that <code>supabase/008_stock_management.sql</code> has been run.
        </Alert>
      )}

      {loading ? (
        <div className="card"><LoadingBlock label="Loading medicines and batches..." /></div>
      ) : activeProducts.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={PackageMinus}
            title="No medicines registered"
            description="Add products and receive stock in Drug Inventory before issuing stock."
            action={<button type="button" className="btn-secondary" onClick={onBack}>Back to Stock Management</button>}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          <div className="xl:col-span-2 space-y-6">
            {/* 1. Medicine */}
            <section className="card">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-7 h-7 rounded-full bg-[#0e2a47] text-white text-xs font-bold flex items-center justify-center">1</span>
                <h2 className="text-base font-bold text-gray-900">Select medicine</h2>
              </div>

              {selectedProduct ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#0ea5a0]/30 bg-[#e7f6f5]/60 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-900">{productLabel(selectedProduct)}</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      SKU: {selectedProduct.sku || "-"}
                      {selectedProduct.brand_name ? ` · ${selectedProduct.brand_name}` : ""}
                    </p>
                    <p className="text-xs font-semibold text-[#0d7c78] mt-1">
                      Usable stock: {totalUsable} unit{totalUsable === 1 ? "" : "s"}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary text-xs py-2 px-3 self-start sm:self-auto"
                    onClick={() => {
                      setSelectedProductId("");
                      setQuantity("");
                      setError("");
                    }}
                  >
                    Change medicine
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="relative">
                    <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      className="input-field pl-10"
                      placeholder="Search by medicine name, brand or SKU..."
                      value={productSearch}
                      onChange={(event) => setProductSearch(event.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  <div className="rounded-xl border border-[#e2e8f0] divide-y divide-[#e2e8f0] max-h-72 overflow-y-auto">
                    {filteredProducts.length === 0 ? (
                      <p className="text-sm text-gray-500 text-center py-6">No medicine matches this search.</p>
                    ) : (
                      filteredProducts.map((product) => {
                        const stock = usableStockFor(product.id);
                        return (
                          <button
                            key={product.id}
                            type="button"
                            onClick={() => {
                              setSelectedProductId(product.id);
                              setProductSearch("");
                              setError("");
                              setSuccess("");
                            }}
                            className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#f8fafc] transition-colors"
                          >
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-gray-900 truncate">{productLabel(product)}</span>
                              <span className="block text-xs text-gray-500 truncate">
                                {product.sku || "No SKU"}{product.dosage_form ? ` · ${product.dosage_form}` : ""}
                              </span>
                            </span>
                            <Badge className={stock > 0 ? "bg-green-50 text-green-700 border-green-200" : "bg-gray-100 text-gray-500 border-gray-200"}>
                              {stock > 0 ? `${stock} usable` : "No usable stock"}
                            </Badge>
                          </button>
                        );
                      })
                    )}
                  </div>
                  {activeProducts.length > 8 && !productSearch.trim() && (
                    <p className="text-xs text-gray-400">Showing the first 8 medicines. Type to search all {activeProducts.length}.</p>
                  )}
                </div>
              )}
            </section>

            {/* 2. Batches */}
            {selectedProduct && (
              <section className="card">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 className="text-base font-bold text-gray-900">Available batches</h2>
                    <p className="text-xs text-gray-500 mt-0.5">Earliest expiry batches are used first (FEFO).</p>
                  </div>
                  {excludedCount > 0 && (
                    <Badge className="bg-amber-50 text-amber-700 border-amber-200 self-start">
                      {excludedCount} batch{excludedCount === 1 ? "" : "es"} blocked (expired/quarantined)
                    </Badge>
                  )}
                </div>

                {productBatches.length === 0 ? (
                  <EmptyState icon={PackageMinus} title="No batches for this medicine" description="Receive stock in Drug Inventory first." />
                ) : (
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th>Batch number</th>
                          <th>Expiry date</th>
                          <th className="text-right">On hand</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {productBatches.map((batch, index) => (
                          <tr key={batch.id} className={!batch.usable ? "bg-gray-50/70" : ""}>
                            <td className="text-gray-400 font-semibold">{batch.usable ? index + 1 : "–"}</td>
                            <td className="font-semibold text-gray-900">{batch.batch_number || "-"}</td>
                            <td>{formatDate(batch.expiry_date)}</td>
                            <td className="text-right font-semibold">{batch.quantityOnHand}</td>
                            <td>
                              {batch.quarantined ? (
                                <Badge className="bg-purple-50 text-purple-700 border-purple-200">Quarantined</Badge>
                              ) : batch.expired ? (
                                <Badge className="bg-red-50 text-red-700 border-red-200">Expired</Badge>
                              ) : batch.quantityOnHand <= 0 ? (
                                <Badge className="bg-gray-100 text-gray-500 border-gray-200">Empty</Badge>
                              ) : (
                                <Badge className="bg-green-50 text-green-700 border-green-200">Usable</Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>

          {/* Form */}
          <section className="card xl:sticky xl:top-24">
            <div className="flex items-center gap-2 mb-4">
              <span className="w-7 h-7 rounded-full bg-[#0e2a47] text-white text-xs font-bold flex items-center justify-center">2</span>
              <h2 className="text-base font-bold text-gray-900">Issue details</h2>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="issue-quantity" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Quantity to issue
                </label>
                <input
                  id="issue-quantity"
                  type="number"
                  min="1"
                  step="1"
                  className="input-field"
                  placeholder="Enter quantity"
                  value={quantity}
                  disabled={!selectedProduct}
                  onChange={(event) => setQuantity(event.target.value)}
                />
                {selectedProduct && quantity !== "" && !quantityIsValid && (
                  <p className="text-xs text-red-600 mt-1.5">Enter a positive whole number.</p>
                )}
                {selectedProduct && shortfall > 0 && (
                  <p className="text-xs text-red-600 mt-1.5 flex items-start gap-1">
                    <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
                    Only {totalUsable} usable unit{totalUsable === 1 ? "" : "s"} available. Short by {shortfall}.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="issue-reason" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Reason for issuing
                </label>
                <select
                  id="issue-reason"
                  className="select-field"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                >
                  <option value="">Select reason</option>
                  {ISSUE_REASONS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="issue-reference" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Reference number <span className="normal-case font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  id="issue-reference"
                  type="text"
                  className="input-field"
                  placeholder="Sale, prescription or requisition number"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  maxLength={120}
                />
              </div>

              <div>
                <label htmlFor="issue-notes" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Notes <span className="normal-case font-normal text-gray-400">(optional)</span>
                </label>
                <textarea
                  id="issue-notes"
                  rows={3}
                  className="input-field resize-none"
                  placeholder="Any extra detail about this issue"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={500}
                />
              </div>
            </div>

            {selectedProduct && quantityIsValid && shortfall === 0 && allocations.length > 0 && (
              <div className="mt-5 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4">
                <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">FEFO preview</p>
                <div className="space-y-2">
                  {allocations.map((item) => (
                    <div key={item.batch_id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0">
                        <span className="block font-semibold text-gray-800 truncate">Batch {item.batch_number}</span>
                        <span className="block text-xs text-gray-500">Exp {formatDate(item.expiry_date)}</span>
                      </span>
                      <span className="text-right flex-shrink-0">
                        <span className="block font-bold text-gray-900">−{item.quantity}</span>
                        <span className="block text-[11px] text-gray-500">{item.remaining_quantity} left</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              className="btn-primary w-full mt-5"
              disabled={!canReview}
              onClick={openConfirm}
            >
              <CheckCircle2 size={17} className="mr-2" />
              Review &amp; Confirm
            </button>
            <p className="text-[11px] text-gray-400 mt-2 text-center">
              Stock is deducted only after you confirm.
            </p>
          </section>
        </div>
      )}

      {confirmOpen && selectedProduct && (
        <ConfirmDialog
          title="Confirm stock issue"
          confirmLabel="Confirm & Issue Stock"
          cancelLabel="Go Back"
          busy={submitting}
          onClose={() => {
            if (!submitting) setConfirmOpen(false);
          }}
          onConfirm={handleConfirmIssue}
        >
          <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 space-y-1.5">
            <p className="text-sm"><span className="text-gray-500">Medicine:</span> <strong className="text-gray-900">{productLabel(selectedProduct)}</strong></p>
            <p className="text-sm"><span className="text-gray-500">Total quantity:</span> <strong className="text-gray-900">{quantityNumber}</strong></p>
            <p className="text-sm"><span className="text-gray-500">Reason:</span> <strong className="text-gray-900">{REASON_LABELS[reason] || reason}</strong></p>
            {reference.trim() && (
              <p className="text-sm"><span className="text-gray-500">Reference:</span> <strong className="text-gray-900">{reference.trim()}</strong></p>
            )}
          </div>

          <div className="table-container mt-4">
            <table className="table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Expiry</th>
                  <th className="text-right">Issue qty</th>
                  <th className="text-right">Remaining balance</th>
                </tr>
              </thead>
              <tbody>
                {allocations.map((item) => (
                  <tr key={item.batch_id}>
                    <td className="font-semibold">{item.batch_number}</td>
                    <td>{formatDate(item.expiry_date)}</td>
                    <td className="text-right font-bold text-[#0d7c78]">{item.quantity}</td>
                    <td className="text-right font-semibold">{item.remaining_quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3 mt-4">
            <ShieldAlert size={14} className="mt-0.5 flex-shrink-0" />
            This action deducts stock and adds movement records. It cannot be undone from the interface.
          </p>
        </ConfirmDialog>
      )}

      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-gray-900">PharmaTrack - Dispensing Receipt</h3>
              <button onClick={() => setReceipt(null)} className="text-gray-400 hover:text-gray-700"><X size={18} /></button>
            </div>
            <div className="text-sm space-y-1">
              <p><strong>Medicine:</strong> {receipt.medicine}</p>
              <p><strong>Quantity:</strong> {receipt.quantity}</p>
              <p><strong>Reason:</strong> {receipt.reason}</p>
              <p><strong>Reference:</strong> {receipt.reference}</p>
              <p><strong>Date:</strong> {receipt.date}</p>
            </div>
            {receipt.allocations.length > 0 && (
              <div className="overflow-x-auto">
                <table className="table text-xs">
                  <thead>
                    <tr>
                      <th>Batch</th>
                      <th>Expiry</th>
                      <th className="text-right">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipt.allocations.map((a, idx) => (
                      <tr key={idx}>
                        <td>{a.batch_number}</td>
                        <td>{formatDate(a.expiry_date)}</td>
                        <td className="text-right">{a.quantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-gray-400 text-center">© {new Date().getFullYear()} Tsikata Raphael. All Rights Reserved.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => window.print()} className="btn-secondary text-sm">Print</button>
              <button onClick={() => setReceipt(null)} className="btn-primary text-sm">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default IssueDispense;
