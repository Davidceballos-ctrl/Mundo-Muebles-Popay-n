import { useNavigate } from "react-router-dom";
import { useApp } from "../context/AppContext.jsx";
import { usePermissions } from "../hooks/usePermissions.js";
import { fmtN } from "../utils/format.js";
import { DEMAND_DAYS } from "../utils/reorderPoint.js";
import Icon from "./Icons.jsx";

export default function ReorderPointCard() {
  const { reorderPoints: rows, currentUser } = useApp();
  const { can } = usePermissions(currentUser);
  const navigate = useNavigate();
  const alerts = rows.filter(row => row.status === "critical" || row.status === "reorder")
    .sort((a, b) => a.stock - b.stock || b.suggested - a.suggested);
  const missing = rows.filter(row => row.reorderPoint === null);
  const optimal = rows.filter(row => row.status === "optimal").length;

  return (
    <section className="card dashboard-analysis" aria-labelledby="reorder-title">
      <div className="card-head dashboard-analysis-head">
        <div>
          <h2 id="reorder-title" className="card-title">Punto de reorden</h2>
          <p className="sec-sub">Demanda de los últimos {DEMAND_DAYS} días y plazo de entrega del proveedor.</p>
        </div>
        {optimal > 0 && <span className="bg bg-ok">Óptimo · {optimal}</span>}
      </div>
      {alerts.length > 0 ? (
        <div className="tw">
          <table>
            <thead>
              <tr><th>Producto / SKU</th><th>Estado</th><th>Stock actual</th><th>Punto de reorden calculado</th><th>Cantidad sugerida a pedir</th>{can("compras") && <th>Acción</th>}</tr>
            </thead>
            <tbody>
              {alerts.map(row => (
                <tr key={row.id}>
                  <td><strong>{row.product.nombre}</strong><br />
                    <small>{[row.variant.medida, row.variant.sku || row.product.sku || row.variant.id].filter(Boolean).join(" · ")}</small>
                  </td>
                  <td><span className={`bg ${row.status === "critical" ? "bg-danger" : "bg-amber"}`}>
                    {row.status === "critical" ? "Crítico / Sin stock" : "En punto de reorden"}
                  </span></td>
                  <td>{fmtN(row.stock)}</td>
                  <td>{row.reorderPoint === null ? "Sin plazo" : fmtN(row.reorderPoint)}</td>
                  <td>
                    {row.reorderPoint === null ? "—" : `${fmtN(row.suggested)} uds`}
                    {row.pending > 0 && <><br /><small>{fmtN(row.pending)} en órdenes pendientes</small></>}
                  </td>
                  {can("compras") && <td>{row.suggested > 0 && (
                    <button className="btn btn-outline btn-sm" onClick={() => navigate("/compras", {
                      state: { reorder: { productoId: row.product.id, varianteId: row.variant.id, proveedor: row.supplierName, cantidad: row.suggested } },
                    })}><Icon n="cart" s={14} />Generar orden de compra</button>
                  )}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="dashboard-analysis-body">Sin alertas de reorden con los datos disponibles.</p>}
      {missing.length > 0 && (
        <details className="dashboard-analysis-body">
          <summary>{missing.length} variantes pendientes de plazo de entrega</summary>
          <p>Asigna un proveedor al producto y registra su plazo en Proveedores, o registra las fechas de pedido y recepción en Compras.</p>
          <ul>{missing.map(({ id, product, variant }) => <li key={id}>{product.nombre} · {variant.medida}</li>)}</ul>
        </details>
      )}
    </section>
  );
}
