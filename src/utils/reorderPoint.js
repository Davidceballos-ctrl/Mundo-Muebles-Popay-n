import { LOW_STOCK_THRESHOLD } from "../data/initialData.js";

export const DEMAND_DAYS = 30;
export const DEFAULT_SAFETY_STOCK = LOW_STOCK_THRESHOLD;
const DAY_MS = 86_400_000;

export function calendarDay(value) {
  const date = String(value ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const timestamp = Date.parse(date);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().startsWith(date)
    ? timestamp / DAY_MS : NaN;
}

function nonNegative(value, fallback = null) {
  if (value == null || String(value).trim() === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}

const key = (...parts) => JSON.stringify(parts);
const legacyName = (name, measure) => key(name?.trim().toLowerCase(), measure?.trim().toLowerCase());

export function calculateReorderPoints({ products, sales, purchases, providers, date }) {
  const end = calendarDay(date);
  const inWindow = value => {
    const day = calendarDay(value);
    return day <= end && day > end - DEMAND_DAYS;
  };
  const variants = products.flatMap(product => product.variantes.map(variant => ({
    product, variant, id: key(product.id, variant.id),
  })));
  const legacyIds = new Map();
  for (const { product, variant, id } of variants) {
    const name = legacyName(product.nombre, variant.medida);
    legacyIds.set(name, legacyIds.has(name) ? null : id);
  }
  const salesByVariant = new Map();
  for (const sale of sales) {
    if (!inWindow(sale.fecha)) continue;
    for (const item of sale.items ?? []) {
      const id = item.pid && item.vid ? key(item.pid, item.vid) : legacyIds.get(legacyName(item.nombre, item.medida));
      const quantity = nonNegative(item.cant, 0);
      if (!id || !quantity) continue;
      const recorded = salesByVariant.get(id) ?? new Map();
      recorded.set(sale.id, (recorded.get(sale.id) ?? 0) + quantity);
      salesByVariant.set(id, recorded);
    }
  }
  const purchasesByVariant = new Map();
  const pendingByVariant = new Map();
  const leadTimes = new Map();
  for (const purchase of purchases) {
    if (!isPurchaseReceived(purchase)) {
      if (purchase.productoId && purchase.varianteId) {
        const id = key(purchase.productoId, purchase.varianteId);
        pendingByVariant.set(id, (pendingByVariant.get(id) ?? 0) + nonNegative(purchase.cantidad, 0));
      }
      continue;
    }
    const received = calendarDay(purchase.fecha);
    if (!(received <= end)) continue;
    if (purchase.productoId) {
      const id = key(purchase.productoId, purchase.varianteId || "");
      const previous = purchasesByVariant.get(id);
      if (!previous || purchase.fecha >= previous.fecha) purchasesByVariant.set(id, purchase);
    }
    const days = received - calendarDay(purchase.fechaPedido);
    if (!(days >= 0) || !purchase.proveedor) continue;
    const history = leadTimes.get(purchase.proveedor) ?? { days: 0, count: 0 };
    history.days += days;
    history.count++;
    leadTimes.set(purchase.proveedor, history);
  }
  const providersById = new Map(providers.map(provider => [provider.id, provider]));
  const providersByName = new Map(providers.map(provider => [provider.nombre, provider]));

  return variants.filter(({ product }) => product.activo !== false).map(({ product, variant, id }) => {
    const recordedSales = salesByVariant.get(id) ?? new Map();
    const saleReferences = new Set([...recordedSales.keys()].map(saleId => String(saleId).slice(0, 8)));
    const outgoing = (variant.kardex ?? []).reduce((total, movement) => {
      if (movement.tipo !== "Salida" || !inWindow(movement.fecha) || movement.obs?.startsWith("Anulación compra")) return total;
      const reference = movement.obs?.match(/^Venta #(\S+)$/)?.[1];
      const duplicatesSale = movement.ventaId
        ? recordedSales.has(movement.ventaId)
        : reference && saleReferences.has(reference);
      return duplicatesSale ? total : total + nonNegative(movement.cantidad, 0);
    }, 0);
    const units = [...recordedSales.values()].reduce((sum, qty) => sum + qty, outgoing);
    const dailyDemand = units / DEMAND_DAYS;
    const lastPurchase = purchasesByVariant.get(id) ?? purchasesByVariant.get(key(product.id, ""));
    const provider = providersById.get(product.proveedorId) ?? providersByName.get(lastPurchase?.proveedor);
    const supplierName = provider?.nombre ?? lastPurchase?.proveedor;
    const history = leadTimes.get(supplierName);
    const leadDays = history ? history.days / history.count : nonNegative(provider?.plazoEntregaDias);
    const safetyStock = nonNegative(variant.stockSeguridad, DEFAULT_SAFETY_STOCK);
    const stock = nonNegative(variant.stock, 0);
    const reorderPoint = leadDays === null ? null : Math.ceil(dailyDemand * leadDays + safetyStock);
    const pending = pendingByVariant.get(id) ?? 0;
    const suggested = reorderPoint !== null && stock <= reorderPoint
      ? Math.max(0, Math.max(1, reorderPoint + Math.ceil(dailyDemand * Math.max(leadDays, 1)) - stock) - pending)
      : 0;
    return {
      id, product, variant, stock, dailyDemand, leadDays, reorderPoint, suggested, pending, supplierName,
      status: stock === 0 ? "critical" : reorderPoint === null ? "missing" : stock <= reorderPoint ? "reorder" : "optimal",
    };
  });
}

export function isPurchaseReceived(purchase) {
  return purchase.estado !== "Pendiente";
}
