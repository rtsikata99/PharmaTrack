import { supabase } from "./supabase";

export function getErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  return error.message || error.details || fallback;
}

export function makeRequestId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function callStockRpc(name, params, fallback) {
  const { data, error } = await supabase.rpc(name, params);
  if (error) throw new Error(getErrorMessage(error, fallback));
  return data;
}

export async function fetchCatalogue() {
  const [productsResult, batchesResult] = await Promise.all([
    supabase.from("products").select("*").order("generic_name"),
    supabase.from("product_batches").select("*").order("expiry_date", { ascending: true }),
  ]);

  if (productsResult.error) throw productsResult.error;
  if (batchesResult.error) throw batchesResult.error;

  return {
    products: productsResult.data || [],
    batches: batchesResult.data || [],
  };
}

export function productLabel(product) {
  if (!product) return "Unknown medicine";
  return `${product.generic_name || "Unknown"} ${product.strength || ""}`.trim();
}

export function batchLabel(batch) {
  if (!batch) return "Unknown batch";
  return `${batch.batch_number || "No batch number"} · Exp ${batch.expiry_date || "-"}`;
}

export async function fetchStaffDirectory() {
  const { data, error } = await supabase.rpc("get_staff_directory");
  if (error) {
    // A missing helper migration should not break the history page.
    console.warn("Could not load staff directory:", error.message);
    return [];
  }
  return data || [];
}

export async function fetchOverviewStats(isManager) {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const queries = [
    supabase
      .from("stock_movements")
      .select("id", { count: "exact", head: true })
      .eq("movement_type", "dispensed")
      .gte("created_at", startOfDay),
    supabase
      .from("stock_movements")
      .select("id", { count: "exact", head: true })
      .in("movement_type", ["adjustment_in", "adjustment_out", "damaged", "expired"])
      .gte("created_at", startOfMonth),
    supabase
      .from("stocktakes")
      .select("id", { count: "exact", head: true })
      .in("status", ["in_progress", "pending_review"]),
    supabase
      .from("stock_returns")
      .select("id", { count: "exact", head: true })
      .eq("return_type", "customer")
      .eq("status", "pending_inspection"),
    supabase
      .from("stock_returns")
      .select("id", { count: "exact", head: true })
      .eq("return_type", "supplier")
      .gte("created_at", startOfMonth),
    supabase
      .from("stock_movements")
      .select("id", { count: "exact", head: true }),
  ];

  if (isManager) {
    queries.push(
      supabase
        .from("purchase_orders")
        .select("id", { count: "exact", head: true })
        .in("status", ["draft", "pending", "sent", "partially_received"])
    );
  }

  const results = await Promise.all(queries);
  const firstError = results.find((result) => result.error)?.error;
  if (firstError) throw firstError;

  return {
    issuedToday: results[0].count || 0,
    adjustmentsThisMonth: results[1].count || 0,
    activeStocktakes: results[2].count || 0,
    pendingCustomerReturns: results[3].count || 0,
    supplierReturnsThisMonth: results[4].count || 0,
    totalMovements: results[5].count || 0,
    openPurchaseOrders: isManager ? results[6]?.count || 0 : null,
  };
}

// ----- Drug records -----

export function deleteDrug(productId) {
  return callStockRpc("delete_product", { p_product_id: productId }, "Could not delete this drug.");
}

export function restoreDrug(productId) {
  return callStockRpc("restore_product", { p_product_id: productId }, "Could not restore this drug.");
}

// ----- Stock operations -----

export function voidStockMovement(movementId, reason, notes) {
  return callStockRpc(
    "void_stock_movement",
    { p_movement_id: movementId, p_reason: reason, p_notes: notes || null },
    "Could not void this transaction."
  );
}

export function receiveStock({ productId, batchNumber, manufacturingDate, expiryDate, supplier, quantity, unitCost, sellingPrice }) {
  return callStockRpc(
    "receive_stock",
    {
      p_product_id: productId,
      p_batch_number: batchNumber,
      p_manufacturing_date: manufacturingDate || null,
      p_expiry_date: expiryDate,
      p_supplier: supplier || null,
      p_quantity: quantity,
      p_unit_cost: unitCost,
      p_selling_price: sellingPrice,
    },
    "Could not receive stock."
  );
}

export function issueStock({ productId, quantity, reason, reference, notes, requestId }) {
  return callStockRpc(
    "issue_stock",
    {
      p_product_id: productId,
      p_quantity: quantity,
      p_reason: reason,
      p_reference: reference || null,
      p_notes: notes || null,
      p_request_id: requestId || null,
    },
    "Could not issue stock."
  );
}

export function adjustStock({ batchId, direction, quantity, reason, notes, reference }) {
  return callStockRpc(
    "adjust_stock",
    {
      p_batch_id: batchId,
      p_direction: direction,
      p_quantity: quantity,
      p_reason: reason,
      p_notes: notes || null,
      p_reference: reference || null,
    },
    "Could not adjust stock."
  );
}

// ----- Expiry actions (atomic in the database) -----

export function disposeStock({ batchId, quantity, reason, notes, reference, requestId }) {
  return callStockRpc(
    "dispose_stock",
    {
      p_batch_id: batchId,
      p_quantity: quantity,
      p_reason: reason || null,
      p_notes: notes || null,
      p_reference: reference || null,
      p_request_id: requestId || null,
    },
    "Could not record the disposal."
  );
}

export function returnStockToSupplier({ batchId, quantity, reason, notes, reference, requestId }) {
  return callStockRpc(
    "return_stock_to_supplier",
    {
      p_batch_id: batchId,
      p_quantity: quantity,
      p_reason: reason || null,
      p_notes: notes || null,
      p_reference: reference || null,
      p_request_id: requestId || null,
    },
    "Could not record the supplier return."
  );
}

export function quarantineBatch({ batchId, notes, reference }) {
  return callStockRpc(
    "quarantine_batch",
    { p_batch_id: batchId, p_notes: notes || null, p_reference: reference || null },
    "Could not quarantine this batch."
  );
}

// ----- Stocktake -----

export function startStocktake({ title, notes, batchIds }) {
  return callStockRpc(
    "start_stocktake",
    {
      p_title: title || "Physical stock count",
      p_notes: notes || null,
      p_batch_ids: batchIds && batchIds.length > 0 ? batchIds : null,
    },
    "Could not start stocktake."
  );
}

export function saveStocktakeCounts(stocktakeId, items) {
  return callStockRpc(
    "save_stocktake_counts",
    { p_stocktake_id: stocktakeId, p_items: items },
    "Could not save counts."
  );
}

export function submitStocktake(stocktakeId) {
  return callStockRpc(
    "submit_stocktake",
    { p_stocktake_id: stocktakeId },
    "Could not submit stocktake."
  );
}

export function approveStocktake(stocktakeId, reviewNotes) {
  return callStockRpc(
    "approve_stocktake",
    { p_stocktake_id: stocktakeId, p_review_notes: reviewNotes || null },
    "Could not approve stocktake."
  );
}

export function cancelStocktake(stocktakeId) {
  return callStockRpc("cancel_stocktake", { p_stocktake_id: stocktakeId }, "Could not cancel stocktake.");
}

// ----- Returns -----

export function createCustomerReturn({
  batchId,
  quantity,
  returnDate,
  reason,
  reference,
  condition,
  notes,
}) {
  return callStockRpc(
    "create_customer_return",
    {
      p_batch_id: batchId,
      p_quantity: quantity,
      p_return_date: returnDate,
      p_reason: reason,
      p_reference: reference || null,
      p_condition: condition,
      p_notes: notes || null,
    },
    "Could not record customer return."
  );
}

export function reviewCustomerReturn(returnId, decision, notes) {
  return callStockRpc(
    "review_customer_return",
    { p_return_id: returnId, p_decision: decision, p_notes: notes || null },
    "Could not review customer return."
  );
}

export function createSupplierReturn({
  batchId,
  supplierId,
  quantity,
  returnDate,
  reason,
  reference,
  notes,
  requestId,
}) {
  return callStockRpc(
    "create_supplier_return",
    {
      p_batch_id: batchId,
      p_supplier_id: supplierId,
      p_quantity: quantity,
      p_return_date: returnDate,
      p_reason: reason,
      p_reference: reference || null,
      p_notes: notes || null,
      p_request_id: requestId || null,
    },
    "Could not record supplier return."
  );
}

// ----- Purchase orders -----

export function createPurchaseOrder({ supplierId, expectedDeliveryDate, notes, items }) {
  return callStockRpc(
    "create_purchase_order",
    {
      p_supplier_id: supplierId,
      p_expected_delivery_date: expectedDeliveryDate || null,
      p_notes: notes || null,
      p_items: items,
    },
    "Could not create purchase order."
  );
}

export function updatePurchaseOrder({ poId, supplierId, expectedDeliveryDate, notes, items }) {
  return callStockRpc(
    "update_purchase_order",
    {
      p_po_id: poId,
      p_supplier_id: supplierId,
      p_expected_delivery_date: expectedDeliveryDate || null,
      p_notes: notes || null,
      p_items: items,
    },
    "Could not update purchase order."
  );
}

export function setPurchaseOrderStatus(poId, status) {
  return callStockRpc(
    "set_purchase_order_status",
    { p_po_id: poId, p_status: status },
    "Could not update purchase order status."
  );
}

export function recordPurchaseOrderReceipt(poId, items) {
  return callStockRpc(
    "record_purchase_order_receipt",
    { p_po_id: poId, p_items: items },
    "Could not record delivery."
  );
}
