import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  adjustStock,
  fetchCatalogue,
  getErrorMessage,
  productLabel,
} from "../../services/stockManagement";
import {
  ADJUSTMENT_REASONS,
  Alert,
  ConfirmDialog,
  EmptyState,
  LoadingBlock,
  StockPageHeader,
} from "./shared";

function StockAdjustment({ role, onBack }) {
  const isManager = role === "manager";
  const [products, setProducts] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [productSearch, setProductSearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const [direction, setDirection] = useState("increase");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadCatalogue = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const data = await fetchCatalogue();
      setProducts(data.products);
      setBatches(data.batches);
    } catch (err) {
      console.error("Stock adjustment catalogue error:", err);
      setLoadError(getErrorMessage(err, "Could not load medicines and batches."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalogue();
  }, [loadCatalogue]);

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const productBatches = useMemo(() => {
    if (!selectedProductId) return [];
    return batches
      .filter((batch) => batch.product_id === selectedProductId)
      .sort((a, b) => (a.expiry_date || "9999-12-31").localeCompare(b.expiry_date || "9999-12-31"));
  }, [batches, selectedProductId]);

  const selectedBatch = useMemo(
    () => productBatches.find((batch) => batch.id === selectedBatchId) || null,
    [productBatches, selectedBatchId]
  );

  const quantityNumber = Number(quantity);
  const quantityValid = Number.isInteger(quantityNumber) && quantityNumber > 0;
  const currentQuantity = Number(selectedBatch?.quantity_on_hand || 0);
  const resultingQuantity = direction === "increase" ? currentQuantity + quantityNumber : currentQuantity - quantityNumber;
  const resultingValid = quantityValid && resultingQuantity >= 0;

  const canReview =
    isManager &&
    selectedBatch &&
    quantityValid &&
    resultingValid &&
    reason &&
    !saving;

  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    const list = !query
      ? products
      : products.filter((product) =>
          [product.generic_name, product.brand_name, product.sku, product.strength]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(query)
        );
    return list.slice(0, 8);
  }, [products, productSearch]);

  function resetForm() {
    setQuantity("");
    setReason("");
    setReference("");
    setNotes("");
    setDirection("increase");
  }

  async function handleConfirm() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await adjustStock({
        batchId: selectedBatchId,
        direction,
        quantity: quantityNumber,
        reason,
        notes,
        reference,
      });
      setConfirmOpen(false);
      setSuccess(
        `Stock adjusted. ${result.previous_quantity} → ${result.new_quantity} units. Movement recorded.`
      );
      resetForm();
      await loadCatalogue();
    } catch (err) {
      console.error("Stock adjustment error:", err);
      setConfirmOpen(false);
      setError(getErrorMessage(err, "Could not adjust stock."));
    } finally {
      setSaving(false);
    }
  }

  if (!isManager) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
        <StockPageHeader icon={SlidersHorizontal} title="Stock Adjustment" description="Correct recorded inventory quantities." onBack={onBack} />
        <div className="card">
          <div className="max-w-md mx-auto text-center py-8">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
              <SlidersHorizontal size={26} />
            </div>
            <h2 className="text-lg font-bold text-gray-900">Manager access required</h2>
            <p className="text-sm text-gray-500 mt-2">
              Stock adjustments change quantities and create audit records. Only managers can use this function.
            </p>
            <button type="button" className="btn-secondary mt-6" onClick={onBack}>
              Back to Stock Management
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
      <StockPageHeader
        icon={SlidersHorizontal}
        title="Stock Adjustment"
        description="Correct recorded quantities for damaged, expired, missing or discrepant stock."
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
      ) : products.length === 0 ? (
        <div className="card">
          <EmptyState icon={SlidersHorizontal} title="No medicines registered" description="Add products and receive stock in Drug Inventory first." />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          <div className="xl:col-span-2 space-y-6">
            <section className="card">
              <div className="flex items-center gap-2 mb-4">
                <span className="w-7 h-7 rounded-full bg-[#0e2a47] text-white text-xs font-bold flex items-center justify-center">1</span>
                <h2 className="text-base font-bold text-gray-900">Select medicine and batch</h2>
              </div>

              {!selectedProduct ? (
                <div className="space-y-3">
                  <div className="relative">
                    <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      className="input-field pl-10"
                      placeholder="Search by medicine name, brand or SKU..."
                      value={productSearch}
                      onChange={(event) => setProductSearch(event.target.value)}
                    />
                  </div>
                  <div className="rounded-xl border border-[#e2e8f0] divide-y divide-[#e2e8f0] max-h-72 overflow-y-auto">
                    {filteredProducts.length === 0 ? (
                      <p className="text-sm text-gray-500 text-center py-6">No medicine matches this search.</p>
                    ) : (
                      filteredProducts.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => {
                            setSelectedProductId(product.id);
                            setSelectedBatchId("");
                            setProductSearch("");
                            setError("");
                            setSuccess("");
                          }}
                          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#f8fafc] transition-colors"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-gray-900 truncate">{productLabel(product)}</span>
                            <span className="block text-xs text-gray-500 truncate">{product.sku || "No SKU"}</span>
                          </span>
                          <span className="text-xs font-semibold text-[#0d7c78]">
                            {batches.filter((batch) => batch.product_id === product.id).length} batch(es)
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[#0ea5a0]/30 bg-[#e7f6f5]/60 p-4">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900">{productLabel(selectedProduct)}</p>
                      <p className="text-xs text-gray-500 mt-0.5">SKU: {selectedProduct.sku || "-"}</p>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary text-xs py-2 px-3 self-start sm:self-auto"
                      onClick={() => {
                        setSelectedProductId("");
                        setSelectedBatchId("");
                        resetForm();
                      }}
                    >
                      Change medicine
                    </button>
                  </div>

                  <div>
                    <label htmlFor="adjust-batch" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                      Batch
                    </label>
                    <select
                      id="adjust-batch"
                      className="select-field"
                      value={selectedBatchId}
                      onChange={(event) => {
                        setSelectedBatchId(event.target.value);
                        resetForm();
                      }}
                    >
                      <option value="">Select batch</option>
                      {productBatches.map((batch) => (
                        <option key={batch.id} value={batch.id}>
                          {batch.batch_number || "No batch number"} · Exp {batch.expiry_date || "-"} · {batch.quantity_on_hand} on hand
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedBatch && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-3">
                        <p className="text-[11px] text-gray-500 uppercase tracking-wider">Batch</p>
                        <p className="text-sm font-bold text-gray-900 mt-1">{selectedBatch.batch_number || "-"}</p>
                      </div>
                      <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-3">
                        <p className="text-[11px] text-gray-500 uppercase tracking-wider">Expiry</p>
                        <p className="text-sm font-bold text-gray-900 mt-1">{selectedBatch.expiry_date || "-"}</p>
                      </div>
                      <div className="rounded-xl bg-[#e7f6f5] border border-[#0ea5a0]/30 p-3 col-span-2 sm:col-span-1">
                        <p className="text-[11px] text-[#0d7c78] uppercase tracking-wider">Current quantity</p>
                        <p className="text-2xl font-bold text-[#0d7c78] mt-1">{currentQuantity}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>

          <section className="card xl:sticky xl:top-24">
            <div className="flex items-center gap-2 mb-4">
              <span className="w-7 h-7 rounded-full bg-[#0e2a47] text-white text-xs font-bold flex items-center justify-center">2</span>
              <h2 className="text-base font-bold text-gray-900">Adjustment details</h2>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Adjustment type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { value: "increase", label: "Increase" },
                    { value: "decrease", label: "Decrease" },
                  ].map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setDirection(item.value)}
                      className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${
                        direction === item.value
                          ? "border-[#0ea5a0] bg-[#e7f6f5] text-[#0d7c78]"
                          : "border-[#e2e8f0] bg-white text-gray-600 hover:bg-[#f8fafc]"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="adjust-quantity" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Adjustment quantity
                </label>
                <input
                  id="adjust-quantity"
                  type="number"
                  min="1"
                  step="1"
                  className="input-field"
                  value={quantity}
                  disabled={!selectedBatch}
                  onChange={(event) => setQuantity(event.target.value)}
                />
                {quantity !== "" && !quantityValid && (
                  <p className="text-xs text-red-600 mt-1.5">Enter a positive whole number.</p>
                )}
                {quantityValid && direction === "decrease" && resultingQuantity < 0 && (
                  <p className="text-xs text-red-600 mt-1.5 flex items-start gap-1">
                    <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
                    This would make stock negative. Available: {currentQuantity}.
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="adjust-reason" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Adjustment reason
                </label>
                <select
                  id="adjust-reason"
                  className="select-field"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                >
                  <option value="">Select reason</option>
                  {ADJUSTMENT_REASONS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="adjust-reference" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Reference number <span className="normal-case font-normal text-gray-400">(optional)</span>
                </label>
                <input
                  id="adjust-reference"
                  type="text"
                  className="input-field"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  maxLength={120}
                />
              </div>

              <div>
                <label htmlFor="adjust-notes" className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
                  Notes <span className="normal-case font-normal text-gray-400">(optional)</span>
                </label>
                <textarea
                  id="adjust-notes"
                  rows={3}
                  className="input-field resize-none"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  maxLength={500}
                />
              </div>
            </div>

            {selectedBatch && quantityValid && (
              <div className="mt-5 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-4 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">Original quantity</span>
                  <span className="font-bold text-gray-900">{currentQuantity}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-gray-500">Adjustment</span>
                  <span className={`font-bold ${direction === "increase" ? "text-green-600" : "text-red-600"}`}>
                    {direction === "increase" ? "+" : "−"}{quantityNumber}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm border-t border-[#e2e8f0] pt-2">
                  <span className="text-gray-700 font-semibold">Resulting quantity</span>
                  <span className={`text-lg font-bold ${resultingQuantity < 0 ? "text-red-600" : "text-[#0d7c78]"}`}>
                    {resultingQuantity}
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              className="btn-primary w-full mt-5"
              disabled={!canReview}
              onClick={() => setConfirmOpen(true)}
            >
              <CheckCircle2 size={17} className="mr-2" />
              Review &amp; Confirm
            </button>
          </section>
        </div>
      )}

      {confirmOpen && selectedBatch && (
        <ConfirmDialog
          title="Confirm stock adjustment"
          confirmLabel="Apply Adjustment"
          busy={saving}
          onClose={() => !saving && setConfirmOpen(false)}
          onConfirm={handleConfirm}
        >
          <div className="space-y-3">
            <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-4 space-y-1.5">
              <p className="text-sm"><span className="text-gray-500">Medicine:</span> <strong className="text-gray-900">{productLabel(selectedProduct)}</strong></p>
              <p className="text-sm"><span className="text-gray-500">Batch:</span> <strong className="text-gray-900">{selectedBatch.batch_number}</strong></p>
              <p className="text-sm"><span className="text-gray-500">Type:</span> <strong className="text-gray-900">{direction === "increase" ? "Increase" : "Decrease"}</strong></p>
              <p className="text-sm"><span className="text-gray-500">Reason:</span> <strong className="text-gray-900">{ADJUSTMENT_REASONS.find((item) => item.value === reason)?.label || reason}</strong></p>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-gray-50 border border-gray-200 p-3">
                <p className="text-[10px] text-gray-500 uppercase tracking-wider">Original</p>
                <p className="text-lg font-bold text-gray-900 mt-1">{currentQuantity}</p>
              </div>
              <div className="rounded-xl bg-gray-50 border border-gray-200 p-3">
                <p className="text-[10px] text-gray-500 uppercase tracking-wider">Change</p>
                <p className={`text-lg font-bold mt-1 ${direction === "increase" ? "text-green-600" : "text-red-600"}`}>
                  {direction === "increase" ? "+" : "−"}{quantityNumber}
                </p>
              </div>
              <div className="rounded-xl bg-[#e7f6f5] border border-[#0ea5a0]/30 p-3">
                <p className="text-[10px] text-[#0d7c78] uppercase tracking-wider">Result</p>
                <p className="text-lg font-bold text-[#0d7c78] mt-1">{resultingQuantity}</p>
              </div>
            </div>
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
              This adjustment will be recorded in the movement history and cannot be deleted.
            </p>
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
}

export default StockAdjustment;
