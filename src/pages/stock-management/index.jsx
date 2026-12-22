import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  ClipboardCheck,
  History,
  PackageMinus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Warehouse,
} from "lucide-react";
import { fetchOverviewStats } from "../../services/stockManagement";
import { Alert, LoadingBlock, Spinner, StockPageHeader } from "./shared";
import IssueDispense from "./IssueDispense";
import StockAdjustment from "./StockAdjustment";
import Stocktake from "./Stocktake";
import StockReturns from "./StockReturns";
import MovementHistory from "./MovementHistory";
import PurchaseOrders from "./PurchaseOrders";

const VIEWS = {
  issue: IssueDispense,
  adjust: StockAdjustment,
  stocktake: Stocktake,
  returns: StockReturns,
  history: MovementHistory,
  purchaseOrders: PurchaseOrders,
};

function Overview({ role, stats, loading, error, onRefresh, onOpen }) {
  const isManager = role === "manager";
  const s = stats || {};

  const cards = [
    {
      key: "issue",
      title: "Issue / Dispense Stock",
      description: "Record medicines leaving the pharmacy. Batches are chosen in First Expiry, First Out order.",
      icon: PackageMinus,
      iconClass: "bg-[#e7f6f5] text-[#0d7c78]",
      stat: loading ? "Loading..." : `${s.issuedToday || 0} issue transaction${(s.issuedToday || 0) === 1 ? "" : "s"} today`,
      button: "Issue stock",
      managerOnly: false,
    },
    {
      key: "adjust",
      title: "Stock Adjustment",
      description: "Correct recorded quantities for damaged, expired, missing or discrepant stock.",
      icon: SlidersHorizontal,
      iconClass: "bg-amber-50 text-amber-600",
      stat: isManager
        ? loading ? "Loading..." : `${s.adjustmentsThisMonth || 0} adjustment${(s.adjustmentsThisMonth || 0) === 1 ? "" : "s"} this month`
        : "Manager access only",
      button: "Open adjustments",
      managerOnly: !isManager,
      staffBlocked: true,
    },
    {
      key: "stocktake",
      title: "Stocktake",
      description: "Count physical stock, review differences against system quantities, and submit for approval.",
      icon: ClipboardCheck,
      iconClass: "bg-blue-50 text-blue-600",
      stat: loading ? "Loading..." : `${s.activeStocktakes || 0} active stocktake${(s.activeStocktakes || 0) === 1 ? "" : "s"}`,
      button: "Open stocktake",
      managerOnly: false,
    },
    {
      key: "returns",
      title: "Stock Returns",
      description: "Manage customer returns in quarantine and supplier returns that leave the pharmacy.",
      icon: RotateCcw,
      iconClass: "bg-purple-50 text-purple-600",
      stat: loading
        ? "Loading..."
        : `${s.pendingCustomerReturns || 0} return${(s.pendingCustomerReturns || 0) === 1 ? "" : "s"} awaiting inspection`,
      button: "Open returns",
      managerOnly: false,
    },
    {
      key: "history",
      title: "Stock Movement History",
      description: "Search, filter and export the full stock audit trail. Records cannot be edited or deleted.",
      icon: History,
      iconClass: "bg-slate-100 text-slate-700",
      stat: loading ? "Loading..." : `${s.totalMovements || 0} movement record${(s.totalMovements || 0) === 1 ? "" : "s"}`,
      button: "View history",
      managerOnly: false,
    },
    {
      key: "purchaseOrders",
      title: "Purchase Orders",
      description: "Create orders for suppliers, track deliveries and outstanding quantities. Orders never add stock directly.",
      icon: ShoppingCart,
      iconClass: "bg-indigo-50 text-indigo-600",
      stat: isManager
        ? loading ? "Loading..." : `${s.openPurchaseOrders ?? 0} open purchase order${(s.openPurchaseOrders ?? 0) === 1 ? "" : "s"}`
        : "Manager access only",
      button: "Open purchase orders",
      managerOnly: !isManager,
    },
  ];

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 sm:py-8 max-w-7xl mx-auto space-y-6 sm:space-y-8">
      <StockPageHeader
        icon={Warehouse}
        title="Stock Management"
        description="Issue, adjust, count and track pharmacy stock from one place."
        onBack={() => {}}
        actions={
          <button
            type="button"
            className="btn-secondary text-sm"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? <Spinner size={16} className="mr-2" /> : <RefreshCw size={16} className="mr-2" />}
            Refresh
          </button>
        }
      />

      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0e2a47] via-[#16324f] to-[#0d7c78] text-white p-6 sm:p-8 shadow-lg">
        <div className="absolute -right-12 -top-16 w-56 h-56 rounded-full bg-white/5" aria-hidden="true" />
        <div className="absolute right-20 -bottom-20 w-44 h-44 rounded-full bg-[#2dd4bf]/10" aria-hidden="true" />
        <div className="relative max-w-2xl">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold uppercase tracking-wider text-[#ccfbf1]">
            <ShieldCheck size={13} />
            {isManager ? "Manager workspace" : "Pharmacy staff workspace"}
          </span>
          <h2 className="text-2xl sm:text-3xl font-bold text-white mt-4 tracking-tight">
            Control every unit that moves.
          </h2>
          <p className="text-sm text-white/75 mt-2 max-w-xl">
            Every stock change is recorded in the movement history. Drug Inventory stays separate for
            adding products and receiving new stock.
          </p>
        </div>
      </section>

      {error && (
        <Alert type="error">
          <strong className="font-semibold">Could not load Stock Management data.</strong>{" "}
          {error}
          <span className="block mt-1 text-xs">
            If the database tables are missing, run <code>supabase/008_stock_management.sql</code> in
            the Supabase SQL Editor, then select Refresh.
          </span>
        </Alert>
      )}

      {loading && !stats ? (
        <div className="card">
          <LoadingBlock label="Loading Stock Management overview..." />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <article
                key={card.key}
                className="group bg-white border border-[#e2e8f0] rounded-2xl p-5 sm:p-6 shadow-sm hover:shadow-lg hover:border-[#0ea5a0]/40 transition-all flex flex-col"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${card.iconClass}`}>
                    <Icon size={23} />
                  </div>
                  {card.managerOnly && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-gray-100 text-gray-500 border border-gray-200">
                      Manager only
                    </span>
                  )}
                </div>

                <h3 className="text-base sm:text-lg font-bold text-gray-900 mt-4">{card.title}</h3>
                <p className="text-sm text-gray-500 mt-1.5 leading-relaxed flex-1">{card.description}</p>

                <div className="mt-4 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-[#0d7c78]">{card.stat}</p>
                </div>

                <button
                  type="button"
                  disabled={card.staffBlocked && !isManager}
                  onClick={() => onOpen(card.key)}
                  className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0e2a47] text-white text-sm font-semibold px-4 py-2.5 hover:bg-[#16324f] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0ea5a0]/60 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {card.button}
                  <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function StockManagement({ role, onNavigateToInventory }) {
  const [view, setView] = useState("overview");
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchOverviewStats(role === "manager");
      setStats(data);
    } catch (err) {
      console.error("Stock Management overview error:", err);
      setError(err.message || "Could not load overview data.");
      setStats((prev) => prev || {});
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    if (view === "overview") loadStats();
  }, [view, loadStats]);

  if (view === "overview") {
    return (
      <Overview
        role={role}
        stats={stats}
        loading={loading}
        error={error}
        onRefresh={loadStats}
        onOpen={setView}
      />
    );
  }

  const ActiveView = VIEWS[view];
  return (
    <ActiveView
      role={role}
      onBack={() => setView("overview")}
      onNavigateToInventory={onNavigateToInventory}
    />
  );
}

export default StockManagement;
