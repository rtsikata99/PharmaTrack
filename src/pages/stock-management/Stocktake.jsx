import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ClipboardCheck,
  Play,
  RefreshCw,
} from "lucide-react";
import { supabase } from "../../services/supabase";
import { ConfirmModal } from "../../components/ConfirmModal";
import {
  approveStocktake,
  cancelStocktake,
  fetchCatalogue,
  getErrorMessage,
  productLabel,
  saveStocktakeCounts,
  startStocktake,
  submitStocktake,
} from "../../services/stockManagement";
import {
  Alert,
  Badge,
  EmptyState,
  LoadingBlock,
  Modal,
  Spinner,
  STOCKTAKE_STATUS_META,
  StockPageHeader,
  toLocalDateInput,
} from "./shared";

function Stocktake({ role, onBack }) {
  const isManager = role === "manager";
  const [stocktakes, setStocktakes] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [catalogue, setCatalogue] = useState({ products: [], batches: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [activeId, setActiveId] = useState(null);
  const [items, setItems] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const [startOpen, setStartOpen] = useState(false);
  const [startForm, setStartForm] = useState({ title: "", notes: "", scope: "all" });
  const [selectedBatchIds, setSelectedBatchIds] = useState([]);
  const [starting, setStarting] = useState(false);

  const [savingCounts, setSavingCounts] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveNotes, setApproveNotes] = useState("");
  const [pendingCancel, setPendingCancel] = useState(null);

  const profileMap = useMemo(() => {
    const map = {};
    profiles.forEach((p) => {
      map[p.id] = p.full_name || p.id;
    });
    return map;
  }, [profiles]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [stResult, profileResult, cat] = await Promise.all([
        supabase.from("stocktakes").select("*").order("created_at", { ascending: false }),
        supabase.from("profiles").select("id, full_name, role"),
        fetchCatalogue(),
      ]);
      if (stResult.error) throw stResult.error;
      if (profileResult.error) throw profileResult.error;
      setStocktakes(stResult.data || []);
      setProfiles(profileResult.data || []);
      setCatalogue(cat);
    } catch (err) {
      console.error("Stocktake load error:", err);
      setLoadError(getErrorMessage(err, "Could not load stocktakes."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadDetail = useCallback(async (id) => {
    setDetailLoading(true);
    try {
      const { data, error } = await supabase
        .from("stocktake_items")
        .select("*")
        .eq("stocktake_id", id)
        .order("medicine_name");
      if (error) throw error;
      setItems(
        (data || []).map((item) => ({
          ...item,
          physical_quantity: item.physical_quantity === null ? "" : item.physical_quantity,
        }))
      );
    } catch (err) {
      console.error("Stocktake detail error:", err);
      setError(getErrorMessage(err, "Could not load stocktake items."));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeId) loadDetail(activeId);
  }, [activeId, loadDetail]);

  const activeStocktake = useMemo(
    () => stocktakes.find((s) => s.id === activeId) || null,
    [stocktakes, activeId]
  );

  const productMap = useMemo(() => {
    const map = {};
    catalogue.products.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [catalogue.products]);

  const usableBatches = useMemo(
    () =>
      catalogue.batches.filter((b) => Number(b.quantity_on_hand || 0) >= 0),
    [catalogue.batches]
  );

  function updateItemCount(batchId, value) {
    setItems((prev) =>
      prev.map((item) =>
        item.batch_id === batchId ? { ...item, physical_quantity: value } : item
      )
    );
  }

  async function handleStart() {
    if (starting) return;
    setStarting(true);
    setError("");
    try {
      const batchIds =
        startForm.scope === "selected" && selectedBatchIds.length > 0
          ? selectedBatchIds
          : null;
      const result = await startStocktake({
        title: startForm.title,
        notes: startForm.notes,
        batchIds,
      });
      setStartOpen(false);
      setStartForm({ title: "", notes: "", scope: "all" });
      setSelectedBatchIds([]);
      setSuccess(`Stocktake ${result.stocktake_number} started with ${result.item_count} item(s).`);
      await loadAll();
      setActiveId(result.id);
    } catch (err) {
      console.error("Start stocktake error:", err);
      setError(getErrorMessage(err, "Could not start stocktake."));
    } finally {
      setStarting(false);
    }
  }

  async function handleSaveCounts() {
    if (savingCounts || !activeId) return;
    setSavingCounts(true);
    setError("");
    try {
      const payload = items.map((item) => ({
        batch_id: item.batch_id,
        physical_quantity:
          item.physical_quantity === "" ? null : Number(item.physical_quantity),
      }));
      const result = await saveStocktakeCounts(activeId, payload);
      setSuccess(`Saved ${result.saved_items} count(s).`);
      await loadDetail(activeId);
    } catch (err) {
      console.error("Save counts error:", err);
      setError(getErrorMessage(err, "Could not save counts."));
    } finally {
      setSavingCounts(false);
    }
  }

  async function handleSubmitStocktake() {
    if (submitting || !activeId) return;
    setSubmitting(true);
    setError("");
    try {
      const result = await submitStocktake(activeId);
      setSuccess(`Stocktake submitted for review (${result.submitted_items} items).`);
      await loadAll();
    } catch (err) {
      console.error("Submit stocktake error:", err);
      setError(getErrorMessage(err, "Could not submit stocktake."));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApprove() {
    if (approving || !activeId) return;
    setApproving(true);
    setError("");
    try {
      const result = await approveStocktake(activeId, approveNotes);
      setApproveOpen(false);
      setApproveNotes("");
      setSuccess(
        `Stocktake ${result.stocktake_number} approved. ${result.items_adjusted} item(s) adjusted, net change ${result.net_quantity_change}.`
      );
      await loadAll();
      setActiveId(null);
      setItems([]);
    } catch (err) {
      console.error("Approve stocktake error:", err);
      setError(getErrorMessage(err, "Could not approve stocktake."));
    } finally {
      setApproving(false);
    }
  }

  async function handleCancel(id) {
    if (cancelling) return;
    setCancelling(true);
    setError("");
    try {
      await cancelStocktake(id);
      setSuccess("Stocktake cancelled.");
      if (activeId === id) {
        setActiveId(null);
        setItems([]);
      }
      await loadAll();
    } catch (err) {
      console.error("Cancel stocktake error:", err);
      setError(getErrorMessage(err, "Could not cancel stocktake."));
    } finally {
      setCancelling(false);
    }
  }

  function requestCancel(id) {
    const record = stocktakes.find((item) => item.id === id);
    setPendingCancel(record || { id });
  }

  async function confirmCancel() {
    if (!pendingCancel) return;
    await handleCancel(pendingCancel.id);
    setPendingCancel(null);
  }

  const allCounted = items.length > 0 && items.every((i) => i.physical_quantity !== "");

  const computedItems = useMemo(
    () =>
      items.map((item) => {
        const recorded = Number(item.recorded_quantity || 0);
        const physical =
          item.physical_quantity === "" ? null : Number(item.physical_quantity);
        const diff = physical === null ? 0 : physical - recorded;
        const category =
          physical === null ? "-" : diff === 0 ? "Matching" : diff > 0 ? "Surplus" : "Shortage";
        return { ...item, recorded, physical, diff, category };
      }),
    [items]
  );

  // ---- Detail view ----
  if (activeId && activeStocktake) {
    const statusMeta = STOCKTAKE_STATUS_META[activeStocktake.status] || STOCKTAKE_STATUS_META.in_progress;
    const canEdit = activeStocktake.status === "in_progress";
    const canSubmit = canEdit && allCounted;
    const canApprove = isManager && activeStocktake.status === "pending_review";
    const canCancel = isManager && ["in_progress", "pending_review"].includes(activeStocktake.status);

    return (
      <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
        <StockPageHeader
          icon={ClipboardCheck}
          title={`Stocktake ${activeStocktake.stocktake_number}`}
          description={activeStocktake.title || "Physical stock count"}
          onBack={() => {
            setActiveId(null);
            setItems([]);
            setError("");
            setSuccess("");
          }}
          actions={
            <button type="button" className="btn-secondary text-sm" onClick={() => loadDetail(activeId)} disabled={detailLoading}>
              {detailLoading ? <Spinner size={15} className="mr-2" /> : <RefreshCw size={15} className="mr-2" />}
              Refresh
            </button>
          }
        />

        {error && <Alert type="error" onClose={() => setError("")}>{error}</Alert>}
        {success && <Alert type="success" onClose={() => setSuccess("")}>{success}</Alert>}

        <section className="card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm text-gray-600">
                Started by {profileMap[activeStocktake.started_by] || "Unknown"} · {toLocalDateInput(new Date(activeStocktake.started_at))}
              </p>
              {activeStocktake.notes && <p className="text-xs text-gray-500 mt-1">{activeStocktake.notes}</p>}
            </div>
            <Badge className={statusMeta.badge}>{statusMeta.label}</Badge>
          </div>
        </section>

        {detailLoading && items.length === 0 ? (
          <div className="card"><LoadingBlock label="Loading stocktake items..." /></div>
        ) : (
          <section className="card">
            <div className="table-container">
              <table className="table">
                <thead>
                  <tr>
                    <th>Medicine</th>
                    <th>Batch</th>
                    <th>Expiry</th>
                    <th className="text-right">Recorded</th>
                    <th className="text-right">Physical count</th>
                    <th className="text-right">Difference</th>
                    <th>Category</th>
                  </tr>
                </thead>
                <tbody>
                  {computedItems.map((item) => (
                    <tr key={item.id}>
                      <td>{item.medicine_name}</td>
                      <td>{item.batch_number || "-"}</td>
                      <td>{item.expiry_date || "-"}</td>
                      <td className="text-right font-semibold">{item.recorded}</td>
                      <td className="text-right">
                        {canEdit ? (
                          <input
                            type="number"
                            min="0"
                            step="1"
                            className="input-field text-right w-24 ml-auto"
                            value={item.physical_quantity}
                            onChange={(e) => updateItemCount(item.batch_id, e.target.value)}
                          />
                        ) : (
                          <span className="font-semibold">{item.physical === null ? "-" : item.physical}</span>
                        )}
                      </td>
                      <td className={`text-right font-bold ${item.diff > 0 ? "text-green-600" : item.diff < 0 ? "text-red-600" : "text-gray-700"}`}>
                        {item.physical === null ? "-" : (item.diff > 0 ? "+" : "") + item.diff}
                      </td>
                      <td>
                        {item.category !== "-" && (
                          <Badge
                            className={
                              item.category === "Matching"
                                ? "bg-green-50 text-green-700 border-green-200"
                                : item.category === "Surplus"
                                ? "bg-blue-50 text-blue-700 border-blue-200"
                                : "bg-red-50 text-red-700 border-red-200"
                            }
                          >
                            {item.category}
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canEdit && (
              <div className="flex flex-wrap gap-2 mt-5">
                <button type="button" className="btn-secondary" onClick={handleSaveCounts} disabled={savingCounts}>
                  {savingCounts && <Spinner size={15} className="mr-2" />}
                  Save counts
                </button>
                <button type="button" className="btn-primary" onClick={handleSubmitStocktake} disabled={!canSubmit || submitting}>
                  {submitting && <Spinner size={15} className="mr-2" />}
                  Submit for review
                </button>
              </div>
            )}

            {canApprove && (
              <div className="flex flex-wrap gap-2 mt-5">
                <button type="button" className="btn-primary" onClick={() => setApproveOpen(true)} disabled={approving}>
                  Approve & apply adjustments
                </button>
                <button type="button" className="btn-danger" onClick={() => requestCancel(activeId)} disabled={cancelling}>
                  {cancelling && <Spinner size={15} className="mr-2" />}
                  Cancel stocktake
                </button>
              </div>
            )}

            {canCancel && !canApprove && (
              <div className="mt-5">
                <button type="button" className="btn-danger" onClick={() => requestCancel(activeId)} disabled={cancelling}>
                  {cancelling && <Spinner size={15} className="mr-2" />}
                  Cancel stocktake
                </button>
              </div>
            )}
          </section>
        )}

        {approveOpen && (
          <Modal
            title="Approve stocktake"
            subtitle="Approved differences will update batch quantities and create movement records."
            onClose={() => !approving && setApproveOpen(false)}
            footer={
              <>
                <button type="button" className="btn-secondary" onClick={() => setApproveOpen(false)} disabled={approving}>
                  Cancel
                </button>
                <button type="button" className="btn-primary" onClick={handleApprove} disabled={approving}>
                  {approving && <Spinner size={15} className="mr-2" />}
                  {approving ? "Approving..." : "Approve"}
                </button>
              </>
            }
          >
            <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">
              Review notes (optional)
            </label>
            <textarea
              rows={3}
              className="input-field resize-none"
              value={approveNotes}
              onChange={(e) => setApproveNotes(e.target.value)}
            />
          </Modal>
        )}
      </div>
    );
  }

  // ---- List view ----
  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6">
      <StockPageHeader
        icon={ClipboardCheck}
        title="Stocktake"
        description="Count physical stock, review differences and submit for approval."
        onBack={onBack}
        actions={
          <>
            <button type="button" className="btn-secondary text-sm" onClick={loadAll} disabled={loading}>
              {loading ? <Spinner size={15} className="mr-2" /> : <RefreshCw size={15} className="mr-2" />}
              Refresh
            </button>
            <button type="button" className="btn-primary text-sm" onClick={() => setStartOpen(true)}>
              <Play size={15} className="mr-2" />
              Start stocktake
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
        <div className="card"><LoadingBlock label="Loading stocktakes..." /></div>
      ) : stocktakes.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={ClipboardCheck}
            title="No stocktakes yet"
            description="Start a physical stock count to compare system quantities with what is on the shelf."
          />
        </div>
      ) : (
        <section className="card">
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Started by</th>
                  <th>Started</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {stocktakes.map((st) => {
                  const meta = STOCKTAKE_STATUS_META[st.status] || STOCKTAKE_STATUS_META.in_progress;
                  return (
                    <tr key={st.id}>
                      <td className="font-semibold">{st.stocktake_number}</td>
                      <td>{st.title || "-"}</td>
                      <td><Badge className={meta.badge}>{meta.label}</Badge></td>
                      <td>{profileMap[st.started_by] || "-"}</td>
                      <td>{toLocalDateInput(new Date(st.started_at))}</td>
                      <td>
                        <div className="flex gap-2">
                          <button type="button" className="btn-secondary text-xs py-1.5 px-3" onClick={() => setActiveId(st.id)}>
                            Open
                          </button>
                          {isManager && ["in_progress", "pending_review"].includes(st.status) && (
                            <button
                              type="button"
                              className="btn-danger text-xs py-1.5 px-3"
                              onClick={() => requestCancel(st.id)}
                              disabled={cancelling}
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

      {startOpen && (
        <Modal
          title="Start stocktake"
          subtitle="Choose which batches to include in the physical count."
          onClose={() => !starting && setStartOpen(false)}
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setStartOpen(false)} disabled={starting}>
                Cancel
              </button>
              <button type="button" className="btn-primary" onClick={handleStart} disabled={starting}>
                {starting && <Spinner size={15} className="mr-2" />}
                {starting ? "Starting..." : "Start"}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Title</label>
              <input
                className="input-field"
                value={startForm.title}
                onChange={(e) => setStartForm({ ...startForm, title: e.target.value })}
                placeholder="Physical stock count"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Notes</label>
              <textarea
                rows={2}
                className="input-field resize-none"
                value={startForm.notes}
                onChange={(e) => setStartForm({ ...startForm, notes: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 uppercase tracking-wider mb-2">Scope</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`rounded-xl border px-4 py-2 text-sm font-semibold ${startForm.scope === "all" ? "border-[#0ea5a0] bg-[#e7f6f5] text-[#0d7c78]" : "border-[#e2e8f0] bg-white text-gray-600"}`}
                  onClick={() => setStartForm({ ...startForm, scope: "all" })}
                >
                  All batches with stock
                </button>
                <button
                  type="button"
                  className={`rounded-xl border px-4 py-2 text-sm font-semibold ${startForm.scope === "selected" ? "border-[#0ea5a0] bg-[#e7f6f5] text-[#0d7c78]" : "border-[#e2e8f0] bg-white text-gray-600"}`}
                  onClick={() => setStartForm({ ...startForm, scope: "selected" })}
                >
                  Selected batches
                </button>
              </div>
            </div>
            {startForm.scope === "selected" && (
              <div className="rounded-xl border border-[#e2e8f0] max-h-64 overflow-y-auto divide-y divide-[#e2e8f0]">
                {usableBatches.length === 0 ? (
                  <p className="text-sm text-gray-500 text-center py-6">No batches available.</p>
                ) : (
                  usableBatches.map((batch) => {
                    const product = productMap[batch.product_id];
                    const label = product ? productLabel(product) : "Unknown medicine";
                    const checked = selectedBatchIds.includes(batch.id);
                    return (
                      <label key={batch.id} className="flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-[#f8fafc]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedBatchIds((prev) =>
                              e.target.checked
                                ? [...prev, batch.id]
                                : prev.filter((id) => id !== batch.id)
                            );
                          }}
                        />
                        <span className="text-sm text-gray-800">
                          {label} · {batch.batch_number || "No batch"} · {batch.quantity_on_hand} on hand
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </Modal>
      )}

      {pendingCancel && (
        <ConfirmModal
          title="Cancel stocktake"
          description="This stocktake will be cancelled. Saved counts will not be applied to stock."
          itemName={
            [pendingCancel.stocktake_number, pendingCancel.title]
              .filter(Boolean)
              .join(" — ") || "This stocktake"
          }
          warning="This action cannot be undone."
          type="danger"
          confirmLabel="Cancel stocktake"
          cancelLabel="Keep stocktake"
          loading={cancelling}
          onCancel={() => {
            if (!cancelling) setPendingCancel(null);
          }}
          onConfirm={confirmCancel}
        />
      )}
    </div>
  );
}

export default Stocktake;
